import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, EventEmitter, inject, input, Output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SafeHtml } from '@angular/platform-browser';
import { finalize } from 'rxjs';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { NuevaPlanilla, Planilla, PlanillaDetalle, Trabajador } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';

@Component({
  selector: 'app-planillas',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './planillas.html',
})
export class PlanillasComponent {
  private readonly iconos = inject(IconosService);
  private readonly fb = inject(FormBuilder);
  readonly datos = inject(DatosConstruccionService);

  readonly obraPlanillasSeleccionadaId = input<number | null>(null);
  readonly modoVistaPlanillas = input<'resumen' | 'detalle'>('resumen');
  readonly paginaActual = signal(1);

  @Output() seleccionarObra = new EventEmitter<number | null>();
  @Output() cambiarModo = new EventEmitter<'resumen' | 'detalle'>();
  @Output() exportar = new EventEmitter<void>();
  @Output() notificar = new EventEmitter<string>();
  @Output() exportarDetalle = new EventEmitter<PlanillaDetalle>();

  readonly modalFormulario = signal(false);
  readonly detalleSeleccionado = signal<PlanillaDetalle | null>(null);
  readonly planillaEliminando = signal<Planilla | null>(null);
  readonly planillaEditandoId = signal<number | null>(null);
  readonly periodosObra = signal<Planilla[]>([]);
  readonly diasTrabajados = signal<Record<number, number>>({});
  readonly horasExtras = signal<Record<number, number>>({});
  readonly enviando = signal(false);
  readonly enviado = signal(false);
  readonly errorApi = signal('');
  readonly errorEliminar = signal('');
  readonly errorPeriodo = signal('');
  readonly versionFormulario = signal(0);
  readonly limiteDias = 8;
  readonly diasBase = 6;

  readonly formulario = this.fb.nonNullable.group({
    obraId: [null as number | null, Validators.required],
    fechaInicio: ['', Validators.required],
    fechaFin: ['', Validators.required],
  });

  readonly obraPlanillasSeleccionada = computed(() => {
    const id = this.obraPlanillasSeleccionadaId();
    return id ? this.datos.obras().find((obra) => obra.id === id) ?? null : null;
  });
  readonly planillasFiltradas = computed(() => this.datos.planillasListado());
  readonly pagina = computed(() => this.datos.paginaPlanillas());
  readonly planillasResumen = computed(() => {
    const resumen = this.pagina().resumen ?? {};
    return {
      total: resumen['totalRegistros'] ?? this.pagina().total,
      pendientes: resumen['pendientes'] ?? 0,
      aprobadas: resumen['pagadas'] ?? 0,
      monto: resumen['montoTotal'] ?? 0,
    };
  });
  readonly trabajadoresDisponibles = computed(() => {
    this.versionFormulario();
    const obraId = Number(this.formulario.controls.obraId.value);
    const ids = this.datos.obras().find((obra) => obra.id === obraId)?.trabajadorIds ?? [];
    return this.datos.trabajadores().filter((trabajador) => trabajador.estado === 'activo' && ids.includes(trabajador.id));
  });
  readonly diasPeriodo = computed(() => {
    this.versionFormulario();
    const { fechaInicio, fechaFin } = this.formulario.getRawValue();
    if (!fechaInicio || !fechaFin || fechaFin < fechaInicio) return 0;
    return Math.min(this.limiteDias, Math.floor((new Date(`${fechaFin}T00:00:00`).getTime() - new Date(`${fechaInicio}T00:00:00`).getTime()) / 86400000) + 1);
  });
  readonly advertenciaPeriodo = computed(() => {
    this.versionFormulario();
    if (this.errorPeriodo()) return this.errorPeriodo();
    const { obraId, fechaInicio, fechaFin } = this.formulario.getRawValue();
    if (!obraId || !fechaInicio || !fechaFin) return '';
    if (fechaFin < fechaInicio) return 'La fecha fin debe ser posterior a la fecha de inicio.';
    const conflicto = this.periodosObra().find((planilla) => planilla.id !== this.planillaEditandoId()
      && (planilla.fechaInicio ?? '') <= fechaFin && (planilla.fechaFin ?? '') >= fechaInicio);
    return conflicto ? `La fecha seleccionada ya fue utilizada en ${conflicto.periodo}.` : '';
  });
  readonly trabajadoresIncluidos = computed(() => this.trabajadoresDisponibles().filter((trabajador) => (this.diasTrabajados()[trabajador.id] ?? 0) > 0 || (this.horasExtras()[trabajador.id] ?? 0) > 0).length);
  readonly totalEstimado = computed(() => this.trabajadoresDisponibles().reduce((total, trabajador) => total + this.subtotalTrabajador(trabajador), 0));

  constructor() {
    effect(() => this.datos.cargarPaginaPlanillas({
      pagina: this.paginaActual(),
      porPagina: 10,
      obraId: this.obraPlanillasSeleccionadaId(),
    }));
    effect(() => {
      const { pagina, ultimaPagina } = this.pagina();
      if (pagina === this.paginaActual() && pagina > ultimaPagina) {
        this.paginaActual.set(ultimaPagina);
      }
    });
  }

  cambiarObra(valor: string): void {
    this.paginaActual.set(1);
    this.seleccionarObra.emit(valor ? Number(valor) : null);
  }

  abrirGenerar(): void {
    const obra = this.obraPlanillasSeleccionada() ?? this.datos.obras()[0] ?? null;
    const inicio = new Date();
    const fin = new Date(inicio);
    fin.setDate(fin.getDate() + this.diasBase - 1);
    this.planillaEditandoId.set(null);
    this.reiniciarErrores();
    this.formulario.reset({ obraId: obra?.id ?? null, fechaInicio: this.fechaIso(inicio), fechaFin: this.fechaIso(fin) });
    this.versionFormulario.update((valor) => valor + 1);
    this.cargarPeriodosObra();
    this.inicializarTrabajadores();
    this.modalFormulario.set(true);
  }

  actualizarObraFormulario(): void {
    this.errorPeriodo.set('');
    this.versionFormulario.update((valor) => valor + 1);
    this.cargarPeriodosObra();
    this.inicializarTrabajadores();
  }

  actualizarRango(): void {
    this.errorPeriodo.set('');
    this.versionFormulario.update((valor) => valor + 1);
    const maximo = this.diasPeriodo();
    this.diasTrabajados.update((actuales) => Object.fromEntries(Object.entries(actuales).map(([id, dias]) => [id, Math.min(Number(dias), maximo)])));
  }

  actualizarDias(trabajadorId: number, valor: string): void {
    const dias = Math.min(this.diasPeriodo(), Math.max(0, Number(valor) || 0));
    this.diasTrabajados.update((actuales) => ({ ...actuales, [trabajadorId]: dias }));
  }

  actualizarExtras(trabajadorId: number, valor: string): void {
    const horas = Math.min(72, Math.max(0, Number(valor) || 0));
    this.horasExtras.update((actuales) => ({ ...actuales, [trabajadorId]: horas }));
  }

  subtotalTrabajador(trabajador: Trabajador): number {
    const dias = this.diasTrabajados()[trabajador.id] ?? 0;
    const extras = this.horasExtras()[trabajador.id] ?? 0;
    return Math.round((((trabajador.sueldo / this.diasBase) * dias) + ((trabajador.sueldo / this.diasBase / 8) * extras)) * 100) / 100;
  }

  guardar(): void {
    this.enviado.set(true);
    this.errorApi.set('');
    this.versionFormulario.update((valor) => valor + 1);
    if (this.formulario.invalid || this.advertenciaPeriodo() || this.enviando()) {
      this.formulario.markAllAsTouched();
      return;
    }
    const detalles = this.trabajadoresDisponibles().map((trabajador) => ({
      trabajadorId: trabajador.id,
      diasTrabajados: this.diasTrabajados()[trabajador.id] ?? 0,
      horasExtras: this.horasExtras()[trabajador.id] ?? 0,
    })).filter((detalle) => detalle.diasTrabajados > 0 || detalle.horasExtras > 0);
    if (!detalles.length) {
      this.errorApi.set('Registra al menos un trabajador con dias u horas extras.');
      return;
    }
    const valores = this.formulario.getRawValue();
    const datos: NuevaPlanilla = { obraId: Number(valores.obraId), fechaInicio: valores.fechaInicio, fechaFin: valores.fechaFin, detalles };
    const id = this.planillaEditandoId();
    const solicitud = id ? this.datos.actualizarPlanilla(id, datos) : this.datos.registrarPlanilla(datos);
    this.enviando.set(true);
    solicitud.pipe(finalize(() => this.enviando.set(false))).subscribe({
      next: (mensaje) => {
        this.modalFormulario.set(false);
        this.seleccionarObra.emit(datos.obraId);
        this.paginaActual.set(1);
        this.notificar.emit(mensaje || (id ? 'Planilla actualizada correctamente.' : 'Planilla registrada correctamente.'));
      },
      error: (error) => {
        const mensaje = this.mensajeError(error, 'No se pudo guardar la planilla.');
        if (/fecha|periodo|superpone|utilizada/i.test(mensaje)) this.errorPeriodo.set(mensaje);
        else this.errorApi.set(mensaje);
        this.versionFormulario.update((valor) => valor + 1);
      },
    });
  }

  verPlanilla(planilla: Planilla): void {
    this.datos.obtenerPlanilla(planilla.id).subscribe({
      next: (detalle) => this.detalleSeleccionado.set(detalle),
      error: (error) => this.notificar.emit(this.mensajeError(error, 'No se pudo cargar el detalle de la planilla.')),
    });
  }

  editarPlanilla(planilla: Planilla): void {
    if (this.estadoPlanillaPagada(planilla)) return;
    this.datos.obtenerPlanilla(planilla.id).subscribe({
      next: (detalle) => {
        if (this.estadoPlanillaPagada(detalle.planilla)) {
          this.notificar.emit('Esta planilla ya está pagada y no se puede editar.');
          return;
        }
        this.planillaEditandoId.set(planilla.id);
        this.reiniciarErrores();
        this.formulario.reset({ obraId: detalle.planilla.obraId, fechaInicio: detalle.planilla.fechaInicio ?? '', fechaFin: detalle.planilla.fechaFin ?? '' });
        this.diasTrabajados.set(Object.fromEntries(detalle.detalles.map((fila) => [fila.trabajadorId, fila.diasTrabajados])));
        this.horasExtras.set(Object.fromEntries(detalle.detalles.map((fila) => [fila.trabajadorId, fila.horasExtras])));
        this.cargarPeriodosObra();
        this.versionFormulario.update((valor) => valor + 1);
        this.modalFormulario.set(true);
      },
      error: (error) => this.notificar.emit(this.mensajeError(error, 'No se pudo cargar la planilla para editar.')),
    });
  }

  solicitarEliminar(planilla: Planilla): void {
    if (this.estadoPlanillaPagada(planilla)) return;
    this.errorEliminar.set('');
    this.planillaEliminando.set(planilla);
  }

  confirmarEliminar(): void {
    const planilla = this.planillaEliminando();
    if (!planilla || this.estadoPlanillaPagada(planilla) || this.enviando()) return;
    this.errorEliminar.set('');
    this.enviando.set(true);
    this.datos.eliminarPlanilla(planilla.id).pipe(finalize(() => this.enviando.set(false))).subscribe({
      next: (mensaje) => { this.planillaEliminando.set(null); this.notificar.emit(mensaje || 'Planilla eliminada correctamente.'); },
      error: (error) => this.errorEliminar.set(this.mensajeError(error, 'No se pudo eliminar la planilla.')),
    });
  }

  marcarPagada(planilla: Planilla): void {
    if (this.estadoPlanillaPagada(planilla)) return;
    this.datos.cambiarEstadoPlanilla(planilla.id, 'Pagada').subscribe({
      next: (mensaje) => this.notificar.emit(mensaje || 'Planilla marcada como pagada.'),
      error: (error) => this.notificar.emit(this.mensajeError(error, 'No se pudo actualizar la planilla.')),
    });
  }

  errorCampo(campo: 'obraId' | 'fechaInicio' | 'fechaFin'): string {
    const control = this.formulario.controls[campo];
    return (this.enviado() || control.touched) && control.errors?.['required'] ? 'Este campo es obligatorio.' : '';
  }

  cerrarFormulario(): void { if (!this.enviando()) this.modalFormulario.set(false); }

  detallePlanillaVista(planillaId: number): PlanillaDetalle | null {
    const planilla = this.planillasFiltradas().find((item) => item.id === planillaId);
    return planilla ? { planilla, detalles: planilla.detalles ?? [] } : null;
  }

  cambiarPagina(pagina: number): void {
    if (pagina >= 1 && pagina <= this.pagina().ultimaPagina) this.paginaActual.set(pagina);
  }

  estadoPlanillaPagada(planilla: Planilla): boolean {
    const estado = planilla.estado.toLowerCase();
    return ['pagada', 'pagado', 'aprobada', 'aprobado'].includes(estado);
  }

  estadoPlanillaEtiqueta(planilla: Planilla): 'Pagada' | 'Pendiente' {
    return this.estadoPlanillaPagada(planilla) ? 'Pagada' : 'Pendiente';
  }

  cargoTrabajadorEtiqueta(codigo: string): string {
    return this.datos.cargos().find((cargo) => cargo.codigo === codigo)?.nombre ?? codigo;
  }

  formatoMoneda(valor: number): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', maximumFractionDigits: 0 }).format(valor);
  }

  iconoSvg(nombre: string): SafeHtml {
    return this.iconos.svg(nombre);
  }

  private cargarPeriodosObra(): void {
    const obraId = Number(this.formulario.controls.obraId.value);
    if (!obraId) { this.periodosObra.set([]); return; }
    this.datos.obtenerPlanillasPorObra(obraId).subscribe({ next: (planillas) => { this.periodosObra.set(planillas); this.versionFormulario.update((valor) => valor + 1); }, error: () => this.periodosObra.set([]) });
  }

  private inicializarTrabajadores(): void {
    const dias = Math.min(this.diasBase, this.diasPeriodo());
    this.diasTrabajados.set(Object.fromEntries(this.trabajadoresDisponibles().map((trabajador) => [trabajador.id, dias])));
    this.horasExtras.set(Object.fromEntries(this.trabajadoresDisponibles().map((trabajador) => [trabajador.id, 0])));
  }

  private reiniciarErrores(): void { this.enviado.set(false); this.errorApi.set(''); this.errorPeriodo.set(''); }
  private fechaIso(fecha: Date): string { return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`; }
  private mensajeError(error: unknown, predeterminado: string): string {
    if (error instanceof HttpErrorResponse) return error.error?.mensaje ?? error.error?.message ?? predeterminado;
    return predeterminado;
  }
}

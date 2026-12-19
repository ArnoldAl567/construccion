import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, computed, effect, EventEmitter, inject, input, Output, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SafeHtml } from '@angular/platform-browser';
import { finalize } from 'rxjs';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { DatosObra, DatosTrabajoAdicional, EstadoObra, Obra, Planilla, TrabajoAdicional } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService, MovimientosObra } from '../../nucleo/servicios/datos-construccion.service';

@Component({
  selector: 'app-obras',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './obras.html',
})
export class ObrasComponent {
  private readonly iconos = inject(IconosService);
  private readonly fb = inject(FormBuilder);
  readonly datos = inject(DatosConstruccionService);

  readonly detalleId = input<number | null>(null);
  @Output() ver = new EventEmitter<Obra>();
  @Output() volver = new EventEmitter<void>();
  @Output() notificar = new EventEmitter<string>();
  @Output() registrarCobro = new EventEmitter<Obra>();
  @Output() cobrarAdicional = new EventEmitter<TrabajoAdicional>();

  readonly busqueda = signal('');
  readonly filtroEstadoObra = signal<'todos' | EstadoObra>('todos');
  readonly ordenObras = signal<'nombre' | 'avance' | 'presupuesto'>('nombre');
  readonly paginaActual = signal(1);
  readonly modoVistaObras = signal<'lista' | 'grid'>('lista');
  readonly movimientos = signal<MovimientosObra>({
    planillas: [], gastos: [], ingresos: [], adicionales: [],
    totales: { planillas: 0, gastos: 0, ingresos: 0, adicionales: 0 },
  });
  readonly cargandoDetalle = signal(false);
  readonly modalFormulario = signal(false);
  readonly obraEditandoId = signal<number | null>(null);
  readonly obraArchivando = signal<Obra | null>(null);
  readonly enviado = signal(false);
  readonly enviando = signal(false);
  readonly errorApi = signal('');
  readonly modalAdicional = signal(false);
  readonly adicionalEditandoId = signal<number | null>(null);
  readonly adicionalArchivando = signal<TrabajoAdicional | null>(null);
  readonly adicionalEnviado = signal(false);
  readonly adicionalEnviando = signal(false);
  readonly errorAdicionalApi = signal('');
  readonly formulario = this.fb.nonNullable.group({
    nombre: ['', Validators.required],
    clientePrincipalId: [null as number | null],
    ubicacion: [''],
    presupuesto: [null as number | null, Validators.min(0)],
    fechaInicio: ['', Validators.required],
    fechaFin: ['', Validators.required],
  });
  readonly formularioAdicional = this.fb.nonNullable.group({
    obraId: [null as number | null, Validators.required],
    clienteId: [null as number | null, Validators.required],
    descripcion: ['', Validators.required],
    monto: [null as number | null, [Validators.required, Validators.min(0.01)]],
    fechaSolicitud: ['', Validators.required],
    fechaAprobacion: [''],
    estado: ['pendiente' as TrabajoAdicional['estado'], Validators.required],
    observacion: [''],
  });
  readonly vistaDetalleObra = computed(() => this.detalleId() !== null);
  readonly obraDetalle = computed(() => {
    const id = this.detalleId();
    return id
      ? this.datos.obrasListado().find((obra) => obra.id === id)
        ?? this.datos.obras().find((obra) => obra.id === id)
        ?? null
      : null;
  });
  readonly obrasFiltradas = computed(() => this.datos.obrasListado());
  readonly pagina = computed(() => this.datos.paginaObras());
  readonly planillasObraDetalle = computed(() => this.movimientos().planillas);
  readonly gastosObraDetalle = computed(() => this.movimientos().gastos);
  readonly ingresosObraDetalle = computed(() => this.movimientos().ingresos);
  readonly adicionalesObraDetalle = computed(() => this.movimientos().adicionales);
  readonly clientesAdicional = computed(() => {
    const obra = this.obraDetalle();
    if (!obra) return [];
    return this.datos.clientes().filter((cliente) => obra.clienteIds.includes(cliente.id));
  });

  constructor() {
    effect((limpiar) => {
      const filtros = {
        pagina: this.paginaActual(),
        porPagina: 10,
        busqueda: this.busqueda().trim(),
        estado: this.filtroEstadoObra(),
        orden: this.ordenObras(),
      };
      const temporizador = setTimeout(() => this.datos.cargarPaginaObras(filtros), 250);
      limpiar(() => clearTimeout(temporizador));
    });
    effect(() => {
      const obraId = this.detalleId();
      if (!obraId) return;
      this.cargarMovimientos(obraId);
    });
  }

  actualizarBusqueda(valor: string): void {
    this.paginaActual.set(1);
    this.busqueda.set(valor);
  }

  actualizarEstado(valor: 'todos' | EstadoObra): void {
    this.paginaActual.set(1);
    this.filtroEstadoObra.set(valor);
  }

  actualizarOrden(valor: 'nombre' | 'avance' | 'presupuesto'): void {
    this.paginaActual.set(1);
    this.ordenObras.set(valor);
  }

  cambiarPagina(pagina: number): void {
    if (pagina >= 1 && pagina <= this.pagina().ultimaPagina) {
      this.paginaActual.set(pagina);
    }
  }

  abrirNueva(): void {
    this.obraEditandoId.set(null);
    this.reiniciarFormulario();
    this.formulario.reset();
    this.modalFormulario.set(true);
  }

  abrirEditar(obra: Obra): void {
    this.obraEditandoId.set(obra.id);
    this.reiniciarFormulario();
    this.formulario.reset({
      nombre: obra.nombre,
      clientePrincipalId: obra.clientePrincipalId,
      ubicacion: obra.ubicacion,
      presupuesto: obra.presupuesto || null,
      fechaInicio: obra.fechaInicio,
      fechaFin: obra.fechaFin,
    });
    this.modalFormulario.set(true);
  }

  guardar(): void {
    this.enviado.set(true);
    this.errorApi.set('');
    if (this.formulario.invalid || this.enviando()) { this.formulario.markAllAsTouched(); return; }
    const valor = this.formulario.getRawValue();
    if (valor.fechaFin < valor.fechaInicio) {
      this.formulario.controls.fechaFin.setErrors({ rango: true });
      return;
    }
    const datos: DatosObra = {
      ...valor,
      nombre: valor.nombre.trim(),
      ubicacion: valor.ubicacion.trim() || null,
    };
    const id = this.obraEditandoId();
    this.enviando.set(true);
    (id ? this.datos.actualizarObra(id, datos) : this.datos.crearObra(datos))
      .pipe(finalize(() => this.enviando.set(false)))
      .subscribe({
        next: (mensaje) => { this.modalFormulario.set(false); this.notificar.emit(mensaje || (id ? 'Obra actualizada correctamente.' : 'Obra creada correctamente.')); },
        error: (error) => this.aplicarErrorApi(error, id ? 'No se pudo actualizar la obra.' : 'No se pudo crear la obra.'),
      });
  }

  cambiarEstadoObra(obra: Obra): void {
    const estado: EstadoObra = obra.estado === 'finalizada' ? 'en_ejecucion' : 'finalizada';
    this.datos.cambiarEstadoObra(obra.id, estado).subscribe({
      next: (mensaje) => this.notificar.emit(mensaje || 'Estado de la obra actualizado.'),
      error: (error) => this.notificar.emit(this.mensajeError(error, 'No se pudo actualizar el estado de la obra.')),
    });
  }

  confirmarArchivo(): void {
    const obra = this.obraArchivando();
    if (!obra || this.enviando()) return;
    this.enviando.set(true);
    this.datos.archivarObra(obra.id).pipe(finalize(() => this.enviando.set(false))).subscribe({
      next: (mensaje) => { this.obraArchivando.set(null); this.notificar.emit(mensaje || 'Obra archivada correctamente.'); },
      error: (error) => this.notificar.emit(this.mensajeError(error, 'No se pudo archivar la obra.')),
    });
  }

  cerrarFormulario(): void { if (!this.enviando()) this.modalFormulario.set(false); }

  abrirNuevoAdicional(obra: Obra): void {
    this.adicionalEditandoId.set(null);
    this.reiniciarFormularioAdicional();
    this.formularioAdicional.reset({
      obraId: obra.id,
      clienteId: this.clientePredeterminado(obra),
      descripcion: '',
      monto: null,
      fechaSolicitud: '',
      fechaAprobacion: '',
      estado: 'pendiente',
      observacion: '',
    });
    this.modalAdicional.set(true);
  }

  abrirEditarAdicional(adicional: TrabajoAdicional): void {
    this.adicionalEditandoId.set(adicional.id);
    this.reiniciarFormularioAdicional();
    this.formularioAdicional.reset({
      obraId: adicional.obraId,
      clienteId: adicional.clienteId,
      descripcion: adicional.descripcion,
      monto: adicional.monto,
      fechaSolicitud: adicional.fechaSolicitud,
      fechaAprobacion: adicional.fechaAprobacion ?? '',
      estado: adicional.estado,
      observacion: adicional.observacion ?? '',
    });
    this.modalAdicional.set(true);
  }

  guardarAdicional(): void {
    this.adicionalEnviado.set(true);
    this.errorAdicionalApi.set('');
    if (this.formularioAdicional.invalid || this.adicionalEnviando()) {
      this.formularioAdicional.markAllAsTouched();
      return;
    }
    const valor = this.formularioAdicional.getRawValue();
    if (valor.estado === 'aprobado' && !valor.fechaAprobacion) {
      this.formularioAdicional.controls.fechaAprobacion.setErrors({ requeridoAprobacion: true });
      return;
    }
    if (valor.fechaAprobacion && valor.fechaAprobacion < valor.fechaSolicitud) {
      this.formularioAdicional.controls.fechaAprobacion.setErrors({ rango: true });
      return;
    }
    const datos: DatosTrabajoAdicional = {
      obraId: Number(valor.obraId),
      clienteId: Number(valor.clienteId),
      descripcion: valor.descripcion.trim(),
      monto: Number(valor.monto),
      fechaSolicitud: valor.fechaSolicitud,
      fechaAprobacion: valor.estado === 'aprobado' ? valor.fechaAprobacion : null,
      estado: valor.estado,
      observacion: valor.observacion.trim() || null,
    };
    const id = this.adicionalEditandoId();
    this.adicionalEnviando.set(true);
    (id ? this.datos.actualizarTrabajoAdicional(id, datos) : this.datos.crearTrabajoAdicional(datos))
      .pipe(finalize(() => this.adicionalEnviando.set(false)))
      .subscribe({
        next: (mensaje) => {
          this.modalAdicional.set(false);
          this.cargarMovimientos(datos.obraId);
          this.notificar.emit(mensaje || (id ? 'Trabajo adicional actualizado.' : 'Trabajo adicional registrado.'));
        },
        error: (error) => this.aplicarErrorAdicional(error, id ? 'No se pudo actualizar el trabajo adicional.' : 'No se pudo registrar el trabajo adicional.'),
      });
  }

  confirmarArchivoAdicional(): void {
    const adicional = this.adicionalArchivando();
    if (!adicional || this.adicionalEnviando()) return;
    this.adicionalEnviando.set(true);
    this.datos.archivarTrabajoAdicional(adicional.id)
      .pipe(finalize(() => this.adicionalEnviando.set(false)))
      .subscribe({
        next: (mensaje) => {
          this.adicionalArchivando.set(null);
          this.cargarMovimientos(adicional.obraId);
          this.notificar.emit(mensaje || 'Trabajo adicional archivado.');
        },
        error: (error) => this.notificar.emit(this.mensajeError(error, 'No se pudo archivar el trabajo adicional.')),
      });
  }

  cerrarAdicional(): void { if (!this.adicionalEnviando()) this.modalAdicional.set(false); }

  errorCampo(nombre: keyof typeof this.formulario.controls): string {
    const control = this.formulario.controls[nombre];
    if (!(this.enviado() || control.touched) || !control.errors) return '';
    if (control.errors['api']) return String(control.errors['api']);
    if (control.errors['required']) return 'Este campo es obligatorio.';
    if (control.errors['min']) return 'El valor no puede ser negativo.';
    if (control.errors['rango']) return 'La fecha fin debe ser igual o posterior a la fecha de inicio.';
    return 'Revisa este valor.';
  }

  errorCampoAdicional(nombre: keyof typeof this.formularioAdicional.controls): string {
    const control = this.formularioAdicional.controls[nombre];
    if (!(this.adicionalEnviado() || control.touched) || !control.errors) return '';
    if (control.errors['api']) return String(control.errors['api']);
    if (control.errors['required']) return 'Este campo es obligatorio.';
    if (control.errors['min']) return 'El monto debe ser mayor que cero.';
    if (control.errors['requeridoAprobacion']) return 'Indica la fecha en que se aprobo el adicional.';
    if (control.errors['rango']) return 'La aprobacion no puede ser anterior a la solicitud.';
    return 'Revisa este valor.';
  }

  estadoAdicionalEtiqueta(estado: TrabajoAdicional['estado']): string {
    return ({ pendiente: 'Pendiente', aprobado: 'Aprobado', rechazado: 'Rechazado' })[estado];
  }

  formatoMoneda(valor: number): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', maximumFractionDigits: 0 }).format(valor);
  }

  gananciaObra(_ingresos: number, gastos: number, presupuesto = 0): number {
    return presupuesto - gastos;
  }

  estadoPlanillaEtiqueta(planilla: Planilla): 'Pagada' | 'Pendiente' {
    const estado = planilla.estado.toLowerCase();
    return estado === 'pagada' || estado === 'pagado' ? 'Pagada' : 'Pendiente';
  }

  estadoObraEtiqueta(estado: string): string {
    return ({ en_ejecucion: 'Activa', finalizada: 'Finalizada', pendiente: 'Pendiente', pagado: 'Pagado' } as Record<string, string>)[estado] ?? estado;
  }

  iconoSvg(nombre: string): SafeHtml {
    return this.iconos.svg(nombre);
  }

  private reiniciarFormulario(): void {
    this.enviado.set(false);
    this.errorApi.set('');
    Object.values(this.formulario.controls).forEach((control) => control.setErrors(null));
  }

  private reiniciarFormularioAdicional(): void {
    this.adicionalEnviado.set(false);
    this.errorAdicionalApi.set('');
    Object.values(this.formularioAdicional.controls).forEach((control) => control.setErrors(null));
  }

  private clientePredeterminado(obra: Obra): number | null {
    return obra.clientePrincipalId ?? obra.clienteIds[0] ?? null;
  }

  private cargarMovimientos(obraId: number): void {
    this.cargandoDetalle.set(true);
    this.datos.obtenerMovimientosObra(obraId).subscribe({
      next: (movimientos) => { this.movimientos.set(movimientos); this.cargandoDetalle.set(false); },
      error: () => {
        this.movimientos.set({ planillas: [], gastos: [], ingresos: [], adicionales: [], totales: { planillas: 0, gastos: 0, ingresos: 0, adicionales: 0 } });
        this.cargandoDetalle.set(false);
        this.notificar.emit('No se pudo cargar el detalle de movimientos de la obra.');
      },
    });
  }

  private aplicarErrorApi(error: unknown, predeterminado: string): void {
    if (error instanceof HttpErrorResponse) {
      const errores = error.error?.errores ?? {};
      Object.entries(errores).forEach(([campo, mensajes]) => {
        const control = this.formulario.controls[campo as keyof typeof this.formulario.controls];
        if (control) control.setErrors({ api: Array.isArray(mensajes) ? mensajes[0] : mensajes });
      });
      this.errorApi.set(error.error?.mensaje ?? error.error?.message ?? predeterminado);
      return;
    }
    this.errorApi.set(predeterminado);
  }

  private aplicarErrorAdicional(error: unknown, predeterminado: string): void {
    if (error instanceof HttpErrorResponse) {
      const errores = error.error?.errores ?? {};
      Object.entries(errores).forEach(([campo, mensajes]) => {
        const control = this.formularioAdicional.controls[campo as keyof typeof this.formularioAdicional.controls];
        if (control) control.setErrors({ api: Array.isArray(mensajes) ? mensajes[0] : mensajes });
      });
      this.errorAdicionalApi.set(error.error?.mensaje ?? error.error?.message ?? predeterminado);
      return;
    }
    this.errorAdicionalApi.set(predeterminado);
  }

  private mensajeError(error: unknown, predeterminado: string): string {
    return error instanceof HttpErrorResponse ? error.error?.mensaje ?? error.error?.message ?? predeterminado : predeterminado;
  }
}

import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SafeHtml } from '@angular/platform-browser';
import { finalize } from 'rxjs';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { Cliente, DatosIngreso, Ingreso, Obra } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';
import { SolicitudesFormularioService } from '../../nucleo/servicios/solicitudes-formulario.service';

@Component({
  selector: 'app-ingresos',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './ingresos.html',
})
export class IngresosComponent {
  private readonly iconos = inject(IconosService);
  private readonly fb = inject(FormBuilder);
  private readonly solicitudes = inject(SolicitudesFormularioService);
  readonly datos = inject(DatosConstruccionService);

  @Output() notificar = new EventEmitter<string>();

  readonly obraSeleccionadaId = signal<number | null>(null);
  readonly busqueda = signal('');
  readonly estado = signal<'todos' | Ingreso['estado']>('todos');
  readonly paginaActual = signal(1);
  readonly modalAbierto = signal(false);
  readonly ingresoEditandoId = signal<number | null>(null);
  readonly ingresoEliminando = signal<Ingreso | null>(null);
  readonly enviando = signal(false);
  readonly errorFormulario = signal('');

  readonly formulario = this.fb.nonNullable.group({
    obraId: [null as number | null, Validators.required],
    clienteId: [null as number | null, Validators.required],
    tipoIngresoId: [null as number | null, Validators.required],
    monto: [null as number | null, [Validators.required, Validators.min(0.01)]],
    fecha: ['', Validators.required],
    estado: ['pendiente' as Ingreso['estado'], Validators.required],
    observacion: ['', Validators.maxLength(500)],
    trabajoAdicionalId: [null as number | null],
  });
  readonly obraSeleccionada = computed(() => {
    const id = this.obraSeleccionadaId();
    return id ? this.datos.obras().find((obra) => obra.id === id) ?? null : null;
  });
  readonly clientesDisponibles = computed(() => {
    const obraId = this.formulario.controls.obraId.value;
    const actualId = this.formulario.controls.clienteId.value;
    const obra = this.datos.obras().find((item) => item.id === obraId);
    const ids = new Set(obra?.clienteIds ?? []);
    return this.datos.clientes().filter((cliente) => ids.has(cliente.id) || cliente.id === actualId);
  });
  readonly adicionalesDisponibles = computed(() => {
    const obraId = Number(this.formulario.controls.obraId.value);
    const clienteId = Number(this.formulario.controls.clienteId.value);
    const actualId = this.formulario.controls.trabajoAdicionalId.value;
    return this.datos.trabajosAdicionales().filter((item) =>
      item.obraId === obraId && item.clienteId === clienteId
      && (item.estado === 'aprobado' || item.id === actualId),
    );
  });
  readonly ingresos = computed(() => this.datos.ingresosListado());
  readonly pagina = computed(() => this.datos.paginaIngresos());
  readonly resumen = computed(() => {
    const obra = this.obraSeleccionada();
    const paginaResumen = this.pagina().resumen ?? {};
    const contratado = obra?.presupuesto ?? this.datos.obras().reduce((total, item) => total + item.presupuesto, 0);
    const recibidos = paginaResumen['montoPagado'] ?? 0;
    const saldoPorCobrar = obra
      ? obra.saldoPorCobrar
      : this.datos.obras().reduce((total, item) => total + item.saldoPorCobrar, 0);
    return {
      contratado,
      recibidos,
      saldoPorCobrar,
      registros: paginaResumen['totalRegistros'] ?? this.pagina().total,
      porcentaje: contratado ? Math.round((recibidos / contratado) * 100) : 0,
    };
  });

  constructor() {
    effect((limpiar) => {
      const filtros = {
        pagina: this.paginaActual(),
        porPagina: 10,
        busqueda: this.busqueda().trim(),
        obraId: this.obraSeleccionadaId(),
        estado: this.estado(),
      };
      const temporizador = setTimeout(() => this.datos.cargarPaginaIngresos(filtros), 250);
      limpiar(() => clearTimeout(temporizador));
    });
    effect(() => {
      const solicitud = this.solicitudes.nuevoIngreso();
      if (!solicitud) return;
      this.obraSeleccionadaId.set(solicitud.obraId);
      this.abrirNuevo();
      this.formulario.patchValue({
        obraId: solicitud.obraId,
        clienteId: solicitud.clienteId,
        monto: solicitud.monto,
        estado: solicitud.estado ?? 'pendiente',
        trabajoAdicionalId: solicitud.trabajoAdicionalId,
        observacion: solicitud.observacion ?? '',
      });
      this.solicitudes.consumirIngreso();
    });
  }

  cambiarObra(valor: string): void {
    this.paginaActual.set(1);
    this.obraSeleccionadaId.set(valor ? Number(valor) : null);
  }

  actualizarBusqueda(valor: string): void {
    this.paginaActual.set(1);
    this.busqueda.set(valor);
  }

  actualizarEstado(valor: 'todos' | Ingreso['estado']): void {
    this.paginaActual.set(1);
    this.estado.set(valor);
  }

  cambiarPagina(pagina: number): void {
    if (pagina >= 1 && pagina <= this.pagina().ultimaPagina) this.paginaActual.set(pagina);
  }

  abrirNuevo(): void {
    const obra = this.datos.obras().find((item) => item.id === this.obraSeleccionadaId()) ?? null;
    const tipoSemanal = this.datos.tiposIngreso().find((tipo) =>
      tipo.estado === 'activo' && tipo.nombre.trim().toLowerCase() === 'pago semanal',
    );
    this.ingresoEditandoId.set(null);
    this.errorFormulario.set('');
    this.formulario.reset({
      obraId: obra?.id ?? null,
      clienteId: obra ? this.clientePredeterminado(obra) : null,
      tipoIngresoId: tipoSemanal?.id ?? null,
      monto: null,
      fecha: '',
      estado: 'pendiente',
      observacion: '',
      trabajoAdicionalId: null,
    });
    this.modalAbierto.set(true);
  }

  editarIngreso(ingreso: Ingreso): void {
    if (ingreso.estado === 'pagado') {
      this.notificar.emit('El ingreso pagado forma parte del historial y no puede modificarse.');
      return;
    }
    this.ingresoEditandoId.set(ingreso.id);
    this.errorFormulario.set('');
    this.formulario.reset({
      obraId: ingreso.obraId,
      clienteId: ingreso.clienteId,
      tipoIngresoId: ingreso.tipoIngresoId,
      monto: ingreso.monto,
      fecha: ingreso.fecha,
      estado: ingreso.estado,
      observacion: ingreso.observacion ?? '',
      trabajoAdicionalId: ingreso.trabajoAdicionalId,
    });
    this.modalAbierto.set(true);
  }

  cerrarModal(): void {
    if (!this.enviando()) this.modalAbierto.set(false);
  }

  guardar(): void {
    this.errorFormulario.set('');
    this.limpiarErroresApi();
    if (this.formulario.invalid) {
      this.formulario.markAllAsTouched();
      return;
    }
    const valor = this.formulario.getRawValue();
    const datos: DatosIngreso = {
      obraId: Number(valor.obraId),
      clienteId: Number(valor.clienteId),
      tipoIngresoId: Number(valor.tipoIngresoId),
      monto: Number(valor.monto),
      fecha: valor.fecha,
      estado: valor.estado,
      observacion: valor.observacion.trim() || null,
      trabajoAdicionalId: valor.trabajoAdicionalId === null ? null : Number(valor.trabajoAdicionalId),
    };
    const id = this.ingresoEditandoId();
    const solicitud = id ? this.datos.actualizarIngreso(id, datos) : this.datos.registrarIngreso(datos);
    this.enviando.set(true);
    solicitud.pipe(finalize(() => this.enviando.set(false))).subscribe({
      next: (mensaje) => {
        this.obraSeleccionadaId.set(datos.obraId);
        this.modalAbierto.set(false);
        this.notificar.emit(mensaje);
      },
      error: (error) => this.aplicarErrorApi(error, 'No se pudo guardar el ingreso.'),
    });
  }

  seleccionarObraFormulario(): void {
    const obra = this.datos.obras().find((item) => item.id === Number(this.formulario.controls.obraId.value));
    this.formulario.controls.clienteId.setValue(obra ? this.clientePredeterminado(obra) : null);
    this.formulario.controls.trabajoAdicionalId.setValue(null);
  }

  seleccionarClienteFormulario(): void {
    const adicionalId = this.formulario.controls.trabajoAdicionalId.value;
    if (adicionalId && !this.adicionalesDisponibles().some((item) => item.id === adicionalId)) {
      this.formulario.controls.trabajoAdicionalId.setValue(null);
    }
  }

  solicitarEliminar(ingreso: Ingreso): void {
    this.ingresoEliminando.set(ingreso);
  }

  confirmarEliminar(): void {
    const ingreso = this.ingresoEliminando();
    if (!ingreso || ingreso.estado === 'pagado') {
      this.ingresoEliminando.set(null);
      return;
    }
    this.enviando.set(true);
    this.datos.eliminarIngreso(ingreso.id).pipe(finalize(() => this.enviando.set(false))).subscribe({
      next: (mensaje) => {
        this.ingresoEliminando.set(null);
        this.notificar.emit(mensaje);
      },
      error: (error) => this.notificar.emit(this.mensajeApi(error, 'No se pudo eliminar el ingreso.')),
    });
  }

  alternarEstado(ingreso: Ingreso): void {
    if (ingreso.estado === 'pagado') {
      this.notificar.emit('El ingreso pagado forma parte del historial y no puede volver a Pendiente.');
      return;
    }
    this.datos.cambiarEstadoIngreso(ingreso.id, 'pagado').subscribe({
      next: (mensaje) => this.notificar.emit(mensaje),
      error: (error) => this.notificar.emit(this.mensajeApi(error, 'No se pudo actualizar el ingreso.')),
    });
  }

  alternarEstadoFormulario(): void {
    const control = this.formulario.controls.estado;
    control.setValue(control.value === 'pagado' ? 'pendiente' : 'pagado');
  }

  nombreCliente(cliente: Cliente): string {
    return `${cliente.nombres} ${cliente.apellidos}`.trim();
  }

  advertenciaCampo(nombre: keyof typeof this.formulario.controls, tipo: 'campo' | 'select' = 'campo'): string {
    const control = this.formulario.controls[nombre];
    if (!control.touched || !control.errors) return '';
    if (control.errors['api']) return String(control.errors['api']);
    if (control.errors['min']) return 'Debe ser mayor que cero.';
    if (control.errors['maxlength']) return `Máximo ${control.errors['maxlength'].requiredLength} caracteres.`;
    return tipo === 'select' ? 'Selecciona una opción.' : 'Este campo es obligatorio.';
  }

  private clientePredeterminado(obra: Obra): number | null {
    if (obra.clientePrincipalId && obra.clienteIds.includes(obra.clientePrincipalId)) return obra.clientePrincipalId;
    const activos = new Set(this.datos.clientes().filter((cliente) => cliente.estado === 'activo').map((cliente) => cliente.id));
    return obra.clienteIds.find((id) => activos.has(id)) ?? null;
  }

  private limpiarErroresApi(): void {
    Object.values(this.formulario.controls).forEach((control) => {
      if (!control.errors?.['api']) return;
      const { api: _api, ...resto } = control.errors;
      control.setErrors(Object.keys(resto).length ? resto : null);
    });
  }

  private aplicarErrorApi(error: HttpErrorResponse, predeterminado: string): void {
    const errores = error.error?.errores;
    if (errores && typeof errores === 'object' && !Array.isArray(errores)) {
      Object.entries(errores).forEach(([campo, mensajes]) => {
        const control = this.formulario.get(campo);
        if (control) control.setErrors({ ...(control.errors ?? {}), api: Array.isArray(mensajes) ? mensajes[0] : mensajes });
      });
    }
    this.errorFormulario.set(this.mensajeApi(error, predeterminado));
  }

  private mensajeApi(error: unknown, predeterminado: string): string {
    return error instanceof HttpErrorResponse && error.error?.mensaje ? error.error.mensaje : predeterminado;
  }

  formatoMoneda(valor: number): string {
    return `S/ ${Math.round(valor).toLocaleString('en-US')}`;
  }

  iconoSvg(nombre: string): SafeHtml {
    return this.iconos.svg(nombre);
  }
}

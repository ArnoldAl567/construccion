import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, effect, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SafeHtml } from '@angular/platform-browser';
import { finalize } from 'rxjs';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { DatosGasto, Gasto } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';

@Component({
  selector: 'app-gastos',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './gastos.html',
})
export class GastosComponent {
  private readonly iconos = inject(IconosService);
  private readonly fb = inject(FormBuilder);
  readonly datos = inject(DatosConstruccionService);

  @Output() notificar = new EventEmitter<string>();

  readonly obraSeleccionadaId = signal<number | null>(null);
  readonly busqueda = signal('');
  readonly categoriaId = signal<number | null>(null);
  readonly estado = signal<'todos' | Gasto['estado']>('todos');
  readonly fechaInicio = signal('');
  readonly fechaFin = signal('');
  readonly paginaActual = signal(1);
  readonly modalAbierto = signal(false);
  readonly gastoEditandoId = signal<number | null>(null);
  readonly gastoEliminando = signal<Gasto | null>(null);
  readonly enviando = signal(false);
  readonly errorFormulario = signal('');

  readonly formulario = this.fb.nonNullable.group({
    obraId: [null as number | null, Validators.required],
    categoriaGastoId: [null as number | null, Validators.required],
    descripcion: ['', Validators.required],
    monto: [null as number | null, [Validators.required, Validators.min(0.01)]],
    fecha: ['', Validators.required],
    estado: ['pendiente' as Gasto['estado'], Validators.required],
    trabajoAdicionalId: [null as number | null],
  });

  readonly obraSeleccionada = computed(() => {
    const id = this.obraSeleccionadaId();
    return id ? this.datos.obras().find((obra) => obra.id === id) ?? null : null;
  });
  readonly categorias = computed(() => this.datos.categoriasGasto().filter((item) => item.estado === 'activo'));
  readonly adicionalesDisponibles = computed(() => {
    const obraId = Number(this.formulario.controls.obraId.value);
    const actualId = this.formulario.controls.trabajoAdicionalId.value;
    return this.datos.trabajosAdicionales().filter((item) =>
      item.obraId === obraId && (item.estado === 'aprobado' || item.id === actualId),
    );
  });
  readonly gastos = computed(() => this.datos.gastosListado());
  readonly pagina = computed(() => this.datos.paginaGastos());
  readonly resumen = computed(() => {
    const resumen = this.pagina().resumen ?? {};
    return {
      total: resumen['montoTotal'] ?? 0,
      registros: resumen['totalRegistros'] ?? this.pagina().total,
      pendientes: resumen['montoPendiente'] ?? 0,
      pagados: resumen['montoPagado'] ?? 0,
      cantidadPendientes: resumen['cantidadPendientes'] ?? 0,
      cantidadPagados: resumen['cantidadPagados'] ?? 0,
    };
  });

  constructor() {
    effect((limpiar) => {
      const filtros = {
        pagina: this.paginaActual(),
        porPagina: 10,
        busqueda: this.busqueda().trim(),
        obraId: this.obraSeleccionadaId(),
        categoriaId: this.categoriaId(),
        estado: this.estado(),
        desde: this.fechaInicio(),
        hasta: this.fechaFin(),
      };
      const temporizador = setTimeout(() => this.datos.cargarPaginaGastos(filtros), 250);
      limpiar(() => clearTimeout(temporizador));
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

  actualizarCategoria(valor: string): void {
    this.paginaActual.set(1);
    this.categoriaId.set(valor ? Number(valor) : null);
  }

  actualizarEstado(valor: 'todos' | Gasto['estado']): void {
    this.paginaActual.set(1);
    this.estado.set(valor);
  }

  actualizarFecha(tipo: 'desde' | 'hasta', valor: string): void {
    this.paginaActual.set(1);
    (tipo === 'desde' ? this.fechaInicio : this.fechaFin).set(valor);
  }

  cambiarPagina(pagina: number): void {
    if (pagina >= 1 && pagina <= this.pagina().ultimaPagina) this.paginaActual.set(pagina);
  }

  abrirNuevo(): void {
    this.gastoEditandoId.set(null);
    this.errorFormulario.set('');
    this.formulario.reset({
      obraId: this.obraSeleccionadaId(),
      categoriaGastoId: null,
      descripcion: '',
      monto: null,
      fecha: '',
      estado: 'pendiente',
      trabajoAdicionalId: null,
    });
    this.modalAbierto.set(true);
  }

  editarGasto(gasto: Gasto): void {
    if (gasto.estado === 'pagado') {
      this.notificar.emit('El gasto pagado forma parte del historial y no puede modificarse.');
      return;
    }
    this.gastoEditandoId.set(gasto.id);
    this.errorFormulario.set('');
    this.formulario.reset({
      obraId: gasto.obraId,
      categoriaGastoId: gasto.categoriaGastoId,
      descripcion: gasto.descripcion,
      monto: gasto.monto,
      fecha: gasto.fecha,
      estado: gasto.estado,
      trabajoAdicionalId: gasto.trabajoAdicionalId,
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
    const datos: DatosGasto = {
      obraId: Number(valor.obraId),
      categoriaGastoId: Number(valor.categoriaGastoId),
      descripcion: valor.descripcion.trim(),
      monto: Number(valor.monto),
      fecha: valor.fecha,
      estado: valor.estado,
      trabajoAdicionalId: valor.trabajoAdicionalId === null ? null : Number(valor.trabajoAdicionalId),
    };
    const id = this.gastoEditandoId();
    const solicitud = id ? this.datos.actualizarGasto(id, datos) : this.datos.registrarGasto(datos);
    this.enviando.set(true);
    solicitud.pipe(finalize(() => this.enviando.set(false))).subscribe({
      next: (mensaje) => {
        this.obraSeleccionadaId.set(datos.obraId);
        this.modalAbierto.set(false);
        this.notificar.emit(mensaje);
      },
      error: (error) => this.aplicarErrorApi(error, 'No se pudo guardar el gasto.'),
    });
  }

  solicitarEliminar(gasto: Gasto): void {
    this.gastoEliminando.set(gasto);
  }

  confirmarEliminar(): void {
    const gasto = this.gastoEliminando();
    if (!gasto || gasto.estado === 'pagado') {
      this.gastoEliminando.set(null);
      return;
    }
    this.enviando.set(true);
    this.datos.eliminarGasto(gasto.id).pipe(finalize(() => this.enviando.set(false))).subscribe({
      next: (mensaje) => {
        this.gastoEliminando.set(null);
        this.notificar.emit(mensaje);
      },
      error: (error) => this.notificar.emit(this.mensajeApi(error, 'No se pudo eliminar el gasto.')),
    });
  }

  alternarEstado(gasto: Gasto): void {
    if (gasto.estado === 'pagado') {
      this.notificar.emit('El gasto pagado forma parte del historial y no puede volver a Pendiente.');
      return;
    }
    this.datos.cambiarEstadoGasto(gasto.id, 'pagado').subscribe({
      next: (mensaje) => this.notificar.emit(mensaje),
      error: (error) => this.notificar.emit(this.mensajeApi(error, 'No se pudo actualizar el gasto.')),
    });
  }

  alternarEstadoFormulario(): void {
    const control = this.formulario.controls.estado;
    control.setValue(control.value === 'pagado' ? 'pendiente' : 'pagado');
  }

  seleccionarObraFormulario(): void {
    this.formulario.controls.trabajoAdicionalId.setValue(null);
  }

  advertenciaCampo(nombre: keyof typeof this.formulario.controls, tipo: 'campo' | 'select' = 'campo'): string {
    const control = this.formulario.controls[nombre];
    if (!control.touched || !control.errors) return '';
    if (control.errors['api']) return String(control.errors['api']);
    if (control.errors['min']) return 'Debe ser mayor que cero.';
    return tipo === 'select' ? 'Selecciona una opción.' : 'Este campo es obligatorio.';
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

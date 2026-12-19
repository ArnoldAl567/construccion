import { HttpErrorResponse } from '@angular/common/http';
import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Output, computed, effect, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { SafeHtml } from '@angular/platform-browser';
import { finalize } from 'rxjs';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { DatosTrabajador, Trabajador } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';

type OrdenTrabajadores = 'apariciones' | 'nombres' | 'apellidos';

@Component({
  selector: 'app-trabajadores',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './trabajadores.html',
})
export class TrabajadoresComponent {
  private readonly iconos = inject(IconosService);
  private readonly fb = inject(FormBuilder);
  readonly datos = inject(DatosConstruccionService);

  @Output() notificar = new EventEmitter<string>();

  readonly busqueda = signal('');
  readonly filtroCargoId = signal<number | null>(null);
  readonly filtroEstado = signal<'todos' | Trabajador['estado']>('todos');
  readonly orden = signal<OrdenTrabajadores>('apariciones');
  readonly paginaActual = signal(1);
  readonly modalFormulario = signal(false);
  readonly trabajadorEditandoId = signal<number | null>(null);
  readonly trabajadorArchivando = signal<Trabajador | null>(null);
  readonly enviando = signal(false);
  readonly enviado = signal(false);
  readonly errorApi = signal('');
  readonly erroresApi = signal<Record<string, string>>({});

  readonly porPagina = 10;
  readonly cargos = computed(() => this.datos.cargos());
  readonly trabajadores = computed(() => this.datos.trabajadoresListado());
  readonly pagina = computed(() => this.datos.paginaTrabajadores());
  readonly paginas = computed(() => Array.from({ length: this.pagina().ultimaPagina }, (_, indice) => indice + 1));
  readonly inicioRango = computed(() => this.pagina().total ? (this.pagina().pagina - 1) * this.pagina().porPagina + 1 : 0);
  readonly finRango = computed(() => Math.min(this.pagina().pagina * this.pagina().porPagina, this.pagina().total));

  readonly formulario = this.fb.nonNullable.group({
    nombres: ['', Validators.required],
    apellidos: ['', Validators.required],
    dni: ['', [Validators.required, Validators.pattern(/^\d{8}$/)]],
    cargoId: [null as number | null, Validators.required],
    estado: ['activo' as Trabajador['estado'], Validators.required],
  });

  constructor() {
    effect((limpiar) => {
      const filtros = {
        pagina: this.paginaActual(),
        porPagina: this.porPagina,
        busqueda: this.busqueda().trim(),
        cargoId: this.filtroCargoId(),
        estado: this.filtroEstado(),
        orden: this.orden(),
      };
      const temporizador = setTimeout(() => this.datos.cargarPaginaTrabajadores(filtros), 250);
      limpiar(() => clearTimeout(temporizador));
    });
  }

  abrirNuevo(): void {
    this.trabajadorEditandoId.set(null);
    this.reiniciarErrores();
    this.formulario.reset({ nombres: '', apellidos: '', dni: '', cargoId: null, estado: 'activo' });
    this.modalFormulario.set(true);
  }

  editarTrabajador(trabajador: Trabajador): void {
    this.trabajadorEditandoId.set(trabajador.id);
    this.reiniciarErrores();
    this.formulario.reset({ nombres: trabajador.nombres, apellidos: trabajador.apellidos, dni: trabajador.dni, cargoId: trabajador.cargoId, estado: trabajador.estado });
    this.modalFormulario.set(true);
  }

  guardar(): void {
    this.enviado.set(true);
    this.errorApi.set('');
    this.erroresApi.set({});
    if (this.formulario.invalid || this.enviando()) {
      this.formulario.markAllAsTouched();
      return;
    }

    const valores = this.formulario.getRawValue();
    const datos: DatosTrabajador = {
      nombres: valores.nombres.trim(),
      apellidos: valores.apellidos.trim(),
      dni: valores.dni.trim(),
      cargoId: Number(valores.cargoId),
      estado: valores.estado,
    };
    const id = this.trabajadorEditandoId();
    const solicitud = id ? this.datos.actualizarTrabajador(id, datos) : this.datos.crearTrabajador(datos);

    this.enviando.set(true);
    solicitud.pipe(finalize(() => this.enviando.set(false))).subscribe({
      next: (mensaje) => {
        this.modalFormulario.set(false);
        this.reiniciarErrores();
        this.notificar.emit(mensaje || (id ? 'Trabajador actualizado correctamente.' : 'Trabajador registrado correctamente.'));
      },
      error: (error) => this.aplicarErrorApi(error, id ? 'No se pudo actualizar el trabajador.' : 'No se pudo registrar el trabajador.'),
    });
  }

  solicitarArchivo(trabajador: Trabajador): void {
    this.trabajadorArchivando.set(trabajador);
  }

  confirmarArchivo(): void {
    const trabajador = this.trabajadorArchivando();
    if (!trabajador || this.enviando()) return;
    this.enviando.set(true);
    this.datos.archivarTrabajador(trabajador.id).pipe(finalize(() => this.enviando.set(false))).subscribe({
      next: (mensaje) => {
        this.trabajadorArchivando.set(null);
        this.notificar.emit(mensaje || 'Trabajador archivado correctamente.');
      },
      error: (error) => this.notificar.emit(this.mensajeError(error, 'No se pudo archivar al trabajador.')),
    });
  }

  alternarEstado(trabajador: Trabajador): void {
    const estado: Trabajador['estado'] = trabajador.estado === 'activo' ? 'inactivo' : 'activo';
    this.datos.cambiarEstadoTrabajador(trabajador.id, estado).subscribe({
      next: (mensaje) => this.notificar.emit(mensaje || `Estado de ${trabajador.nombres} actualizado.`),
      error: (error) => this.notificar.emit(this.mensajeError(error, 'No se pudo actualizar el estado del trabajador.')),
    });
  }

  alternarEstadoFormulario(): void {
    const control = this.formulario.controls.estado;
    control.setValue(control.value === 'activo' ? 'inactivo' : 'activo');
  }

  cerrarFormulario(): void {
    if (this.enviando()) return;
    this.modalFormulario.set(false);
    this.reiniciarErrores();
  }

  actualizarBusqueda(valor: string): void { this.paginaActual.set(1); this.busqueda.set(valor); }
  actualizarCargo(valor: string): void { this.paginaActual.set(1); this.filtroCargoId.set(valor ? Number(valor) : null); }
  actualizarEstado(valor: 'todos' | Trabajador['estado']): void { this.paginaActual.set(1); this.filtroEstado.set(valor); }
  actualizarOrden(valor: OrdenTrabajadores): void { this.paginaActual.set(1); this.orden.set(valor); }
  irPagina(pagina: number): void { if (pagina >= 1 && pagina <= this.pagina().ultimaPagina) this.paginaActual.set(pagina); }

  errorCampo(campo: 'nombres' | 'apellidos' | 'dni' | 'cargoId'): string {
    const errorServidor = this.erroresApi()[campo];
    if (errorServidor) return errorServidor;
    const control = this.formulario.controls[campo];
    if (!(this.enviado() || control.touched) || !control.errors) return '';
    if (control.errors['required']) return campo === 'cargoId' ? 'Selecciona un cargo.' : 'Este campo es obligatorio.';
    if (campo === 'dni' && control.errors['pattern']) return 'Ingresa un DNI de 8 digitos.';
    return 'Revisa este campo.';
  }

  etiquetaCargo(trabajador: Trabajador): string {
    return trabajador.cargoNombre ?? this.datos.cargos().find((cargo) => cargo.id === trabajador.cargoId)?.nombre ?? trabajador.cargo;
  }

  formatoMoneda(valor: number): string { return `S/ ${Math.round(valor).toLocaleString('en-US')}`; }
  iconoSvg(nombre: string): SafeHtml { return this.iconos.svg(nombre); }

  private reiniciarErrores(): void {
    this.enviado.set(false);
    this.errorApi.set('');
    this.erroresApi.set({});
  }

  private aplicarErrorApi(error: unknown, predeterminado: string): void {
    if (error instanceof HttpErrorResponse) {
      const errores = error.error?.errores ?? error.error?.errors;
      if (errores && typeof errores === 'object') {
        const normalizados: Record<string, string> = {};
        Object.entries(errores).forEach(([campo, mensajes]) => {
          normalizados[campo] = Array.isArray(mensajes) ? String(mensajes[0]) : String(mensajes);
        });
        this.erroresApi.set(normalizados);
      }
      this.errorApi.set(this.mensajeError(error, predeterminado));
      return;
    }
    this.errorApi.set(predeterminado);
  }

  private mensajeError(error: unknown, predeterminado: string): string {
    if (error instanceof HttpErrorResponse) return error.error?.mensaje ?? error.error?.message ?? predeterminado;
    return predeterminado;
  }
}

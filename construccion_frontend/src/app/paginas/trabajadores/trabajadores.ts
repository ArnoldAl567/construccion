import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { SafeHtml } from '@angular/platform-browser';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { Trabajador } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';

type OrdenTrabajadores = 'apariciones' | 'nombres' | 'apellidos';

@Component({
  selector: 'app-trabajadores',
  imports: [CommonModule],
  templateUrl: './trabajadores.html',
})
export class TrabajadoresComponent {
  private readonly iconos = inject(IconosService);
  readonly datos = inject(DatosConstruccionService);

  @Output() editar = new EventEmitter<Trabajador>();
  @Output() eliminar = new EventEmitter<Trabajador>();
  @Output() cambiarEstado = new EventEmitter<Trabajador>();

  readonly busqueda = signal('');
  readonly filtroCargo = signal<'todos' | Trabajador['cargo']>('todos');
  readonly filtroEstado = signal<'todos' | Trabajador['estado']>('todos');
  readonly orden = signal<OrdenTrabajadores>('apariciones');
  readonly pagina = signal(1);
  readonly porPagina = 10;

  readonly cargos = computed(() => this.datos.cargos().filter((cargo) => cargo.estado === 'activo'));
  readonly trabajadoresFiltrados = computed(() => {
    const termino = this.busqueda().toLowerCase().trim();
    const cargo = this.filtroCargo();
    const estado = this.filtroEstado();
    const orden = this.orden();

    return this.datos.trabajadores()
      .filter((trabajador) => [trabajador.nombres, trabajador.apellidos, trabajador.dni, this.etiquetaCargo(trabajador.cargo)]
        .join(' ')
        .toLowerCase()
        .includes(termino))
      .filter((trabajador) => cargo === 'todos' || trabajador.cargo === cargo)
      .filter((trabajador) => estado === 'todos' || trabajador.estado === estado)
      .sort((a, b) => {
        if (orden === 'nombres') {
          return a.nombres.localeCompare(b.nombres, 'es', { sensitivity: 'base' })
            || a.apellidos.localeCompare(b.apellidos, 'es', { sensitivity: 'base' });
        }
        if (orden === 'apellidos') {
          return a.apellidos.localeCompare(b.apellidos, 'es', { sensitivity: 'base' })
            || a.nombres.localeCompare(b.nombres, 'es', { sensitivity: 'base' });
        }
        return (b.aparicionesPlanillas ?? 0) - (a.aparicionesPlanillas ?? 0)
          || a.nombres.localeCompare(b.nombres, 'es', { sensitivity: 'base' })
          || a.apellidos.localeCompare(b.apellidos, 'es', { sensitivity: 'base' });
      });
  });
  readonly totalPaginas = computed(() => Math.max(1, Math.ceil(this.trabajadoresFiltrados().length / this.porPagina)));
  readonly paginaActual = computed(() => Math.min(this.pagina(), this.totalPaginas()));
  readonly paginas = computed(() => Array.from({ length: this.totalPaginas() }, (_, indice) => indice + 1));
  readonly trabajadores = computed(() => {
    const inicio = (this.paginaActual() - 1) * this.porPagina;
    return this.trabajadoresFiltrados().slice(inicio, inicio + this.porPagina);
  });
  readonly inicioRango = computed(() => this.trabajadoresFiltrados().length
    ? (this.paginaActual() - 1) * this.porPagina + 1
    : 0);
  readonly finRango = computed(() => Math.min(this.paginaActual() * this.porPagina, this.trabajadoresFiltrados().length));

  actualizarBusqueda(valor: string): void {
    this.busqueda.set(valor);
    this.pagina.set(1);
  }

  actualizarCargo(valor: 'todos' | Trabajador['cargo']): void {
    this.filtroCargo.set(valor);
    this.pagina.set(1);
  }

  actualizarEstado(valor: 'todos' | Trabajador['estado']): void {
    this.filtroEstado.set(valor);
    this.pagina.set(1);
  }

  actualizarOrden(valor: OrdenTrabajadores): void {
    this.orden.set(valor);
    this.pagina.set(1);
  }

  irPagina(pagina: number): void {
    this.pagina.set(Math.min(Math.max(1, pagina), this.totalPaginas()));
  }

  etiquetaCargo(codigo: string): string {
    return this.datos.cargos().find((cargo) => cargo.codigo === codigo)?.nombre ?? codigo;
  }

  etiquetaEstado(estado: Trabajador['estado']): string {
    return estado === 'activo' ? 'Activo' : 'Inactivo';
  }

  formatoMoneda(valor: number): string {
    return `S/ ${Math.round(valor).toLocaleString('en-US')}`;
  }

  iconoSvg(nombre: string): SafeHtml {
    return this.iconos.svg(nombre);
  }
}

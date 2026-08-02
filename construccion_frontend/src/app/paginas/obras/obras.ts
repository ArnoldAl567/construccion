import { CommonModule } from '@angular/common';
import { Component, computed, EventEmitter, inject, input, Output, signal } from '@angular/core';
import { SafeHtml } from '@angular/platform-browser';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { EstadoObra, Obra, Planilla } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';

@Component({
  selector: 'app-obras',
  imports: [CommonModule],
  templateUrl: './obras.html',
})
export class ObrasComponent {
  private readonly iconos = inject(IconosService);
  readonly datos = inject(DatosConstruccionService);

  readonly detalleId = input<number | null>(null);
  @Output() crear = new EventEmitter<void>();
  @Output() ver = new EventEmitter<Obra>();
  @Output() volver = new EventEmitter<void>();
  @Output() editar = new EventEmitter<Obra>();
  @Output() eliminar = new EventEmitter<Obra>();
  @Output() cambiarEstado = new EventEmitter<Obra>();

  readonly busqueda = signal('');
  readonly filtroEstadoObra = signal<'todos' | EstadoObra>('todos');
  readonly ordenObras = signal<'nombre' | 'avance' | 'presupuesto'>('nombre');
  readonly modoVistaObras = signal<'lista' | 'grid'>('lista');
  readonly vistaDetalleObra = computed(() => this.detalleId() !== null);
  readonly obraDetalle = computed(() => {
    const id = this.detalleId();
    return id ? this.datos.obras().find((obra) => obra.id === id) ?? null : null;
  });
  readonly obrasFiltradas = computed(() => {
    const termino = this.busqueda().toLowerCase().trim();
    const estado = this.filtroEstadoObra();
    const orden = this.ordenObras();
    return this.datos.obras()
      .filter((obra) => [obra.codigo, obra.nombre, obra.cliente, obra.ubicacion].join(' ').toLowerCase().includes(termino))
      .filter((obra) => estado === 'todos' || obra.estado === estado)
      .sort((a, b) => {
        if (orden === 'avance') return b.avance - a.avance;
        if (orden === 'presupuesto') return b.presupuesto - a.presupuesto;
        return a.nombre.localeCompare(b.nombre);
      });
  });
  readonly planillasObraDetalle = computed(() => {
    const obra = this.obraDetalle();
    return obra ? this.datos.planillas().filter((planilla) => planilla.obraId === obra.id) : [];
  });
  readonly gastosObraDetalle = computed(() => {
    const obra = this.obraDetalle();
    return obra ? this.datos.gastos().filter((gasto) => gasto.obraId === obra.id) : [];
  });
  readonly ingresosObraDetalle = computed(() => {
    const obra = this.obraDetalle();
    return obra ? this.datos.ingresos().filter((ingreso) => ingreso.obraId === obra.id) : [];
  });

  formatoMoneda(valor: number): string {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: 'PEN', maximumFractionDigits: 0 }).format(valor);
  }

  gananciaObra(ingresos: number, gastos: number, presupuesto = 0): number {
    return presupuesto + ingresos - gastos;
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
}

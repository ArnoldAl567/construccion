import { CommonModule } from '@angular/common';
import { Component, computed, EventEmitter, inject, input, Output } from '@angular/core';
import { SafeHtml } from '@angular/platform-browser';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { Planilla, PlanillaDetalle } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';

@Component({
  selector: 'app-planillas',
  imports: [CommonModule],
  templateUrl: './planillas.html',
})
export class PlanillasComponent {
  private readonly iconos = inject(IconosService);
  readonly datos = inject(DatosConstruccionService);

  readonly obraPlanillasSeleccionadaId = input<number | null>(null);
  readonly modoVistaPlanillas = input<'resumen' | 'detalle'>('resumen');
  readonly detallesPlanillasVista = input<Record<number, PlanillaDetalle>>({});
  readonly cargandoDetallesPlanillas = input(false);
  readonly errorDetallesPlanillas = input(false);

  @Output() seleccionarObra = new EventEmitter<number | null>();
  @Output() cambiarModo = new EventEmitter<'resumen' | 'detalle'>();
  @Output() exportar = new EventEmitter<void>();
  @Output() generar = new EventEmitter<void>();
  @Output() ver = new EventEmitter<Planilla>();
  @Output() editar = new EventEmitter<Planilla>();
  @Output() eliminar = new EventEmitter<Planilla>();
  @Output() cambiarEstado = new EventEmitter<Planilla>();

  readonly obraPlanillasSeleccionada = computed(() => {
    const id = this.obraPlanillasSeleccionadaId();
    return id ? this.datos.obras().find((obra) => obra.id === id) ?? null : null;
  });
  readonly planillasFiltradas = computed(() => {
    const obra = this.obraPlanillasSeleccionada();
    return obra ? this.datos.planillas().filter((planilla) => planilla.obraId === obra.id) : this.datos.planillas();
  });
  readonly planillasResumen = computed(() => {
    const planillas = this.planillasFiltradas();
    return {
      total: planillas.length,
      pendientes: planillas.filter((planilla) => !this.estadoPlanillaPagada(planilla)).length,
      aprobadas: planillas.filter((planilla) => this.estadoPlanillaPagada(planilla)).length,
      monto: planillas.reduce((total, planilla) => total + planilla.total, 0),
    };
  });

  cambiarObra(valor: string): void {
    this.seleccionarObra.emit(valor ? Number(valor) : null);
  }

  detallePlanillaVista(planillaId: number): PlanillaDetalle | null {
    return this.detallesPlanillasVista()[planillaId] ?? null;
  }

  estadoPlanillaPagada(planilla: Planilla): boolean {
    const estado = planilla.estado.toLowerCase();
    return estado === 'pagada' || estado === 'pagado';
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
}

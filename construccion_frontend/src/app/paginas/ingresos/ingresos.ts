import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Output, computed, inject, input, signal } from '@angular/core';
import { SafeHtml } from '@angular/platform-browser';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { Ingreso } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';

@Component({
  selector: 'app-ingresos',
  imports: [CommonModule],
  templateUrl: './ingresos.html',
})
export class IngresosComponent {
  private readonly iconos = inject(IconosService);
  readonly datos = inject(DatosConstruccionService);

  readonly obraSeleccionadaId = input<number | null>(null);
  @Output() seleccionarObra = new EventEmitter<number | null>();
  @Output() crear = new EventEmitter<void>();
  @Output() editar = new EventEmitter<Ingreso>();
  @Output() eliminar = new EventEmitter<Ingreso>();
  @Output() cambiarEstado = new EventEmitter<Ingreso>();

  readonly busqueda = signal('');
  readonly estado = signal<'todos' | Ingreso['estado']>('todos');
  readonly obraSeleccionada = computed(() => {
    const id = this.obraSeleccionadaId();
    return id ? this.datos.obras().find((obra) => obra.id === id) ?? null : null;
  });
  readonly ingresos = computed(() => {
    const obra = this.obraSeleccionada();
    const termino = this.busqueda().trim().toLowerCase();
    const estado = this.estado();
    return this.datos.ingresos()
      .filter((ingreso) => !obra || ingreso.obraId === obra.id)
      .filter((ingreso) => !termino || [ingreso.cliente, ingreso.tipo, this.datos.nombreObra(ingreso.obraId)].join(' ').toLowerCase().includes(termino))
      .filter((ingreso) => estado === 'todos' || ingreso.estado === estado);
  });
  readonly resumen = computed(() => {
    const obra = this.obraSeleccionada();
    const ingresos = this.ingresos();
    const contratado = obra?.presupuesto ?? this.datos.obras().reduce((total, item) => total + item.presupuesto, 0);
    const sumar = (estado?: Ingreso['estado']) => ingresos
      .filter((ingreso) => !estado || ingreso.estado === estado)
      .reduce((total, ingreso) => total + ingreso.monto, 0);
    return {
      contratado,
      recibidos: sumar('pagado'),
      porCobrar: sumar('pendiente'),
      registros: ingresos.length,
      porcentaje: contratado ? Math.round((sumar('pagado') / contratado) * 100) : 0,
    };
  });

  cambiarObra(valor: string): void {
    this.seleccionarObra.emit(valor ? Number(valor) : null);
  }

  formatoMoneda(valor: number): string {
    return `S/ ${Math.round(valor).toLocaleString('en-US')}`;
  }

  iconoSvg(nombre: string): SafeHtml {
    return this.iconos.svg(nombre);
  }
}

import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Output, computed, inject, input, signal } from '@angular/core';
import { SafeHtml } from '@angular/platform-browser';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { Gasto } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';

@Component({
  selector: 'app-gastos',
  imports: [CommonModule],
  templateUrl: './gastos.html',
})
export class GastosComponent {
  private readonly iconos = inject(IconosService);
  readonly datos = inject(DatosConstruccionService);

  readonly obraSeleccionadaId = input<number | null>(null);
  @Output() seleccionarObra = new EventEmitter<number | null>();
  @Output() crear = new EventEmitter<void>();
  @Output() editar = new EventEmitter<Gasto>();
  @Output() eliminar = new EventEmitter<Gasto>();
  @Output() cambiarEstado = new EventEmitter<Gasto>();

  readonly busqueda = signal('');
  readonly categoria = signal('todas');
  readonly estado = signal<'todos' | Gasto['estado']>('todos');
  readonly fechaInicio = signal('');
  readonly fechaFin = signal('');

  readonly obraSeleccionada = computed(() => {
    const id = this.obraSeleccionadaId();
    return id ? this.datos.obras().find((obra) => obra.id === id) ?? null : null;
  });
  readonly categorias = computed(() => this.datos.categoriasGasto().filter((item) => item.estado === 'activo'));
  readonly gastos = computed(() => {
    const obra = this.obraSeleccionada();
    const termino = this.busqueda().trim().toLowerCase();
    const categoria = this.categoria();
    const estado = this.estado();
    const inicio = this.fechaInicio();
    const fin = this.fechaFin();

    return this.datos.gastos()
      .filter((gasto) => !obra || gasto.obraId === obra.id)
      .filter((gasto) => !termino || [gasto.categoria, gasto.descripcion].join(' ').toLowerCase().includes(termino))
      .filter((gasto) => categoria === 'todas' || gasto.categoria === categoria)
      .filter((gasto) => estado === 'todos' || gasto.estado === estado)
      .filter((gasto) => !inicio || gasto.fecha >= inicio)
      .filter((gasto) => !fin || gasto.fecha <= fin);
  });
  readonly resumen = computed(() => {
    const gastos = this.gastos();
    const sumar = (estado?: Gasto['estado']) => gastos
      .filter((gasto) => !estado || gasto.estado === estado)
      .reduce((total, gasto) => total + gasto.monto, 0);
    return {
      total: sumar(),
      registros: gastos.length,
      pendientes: sumar('pendiente'),
      pagados: sumar('pagado'),
      cantidadPendientes: gastos.filter((gasto) => gasto.estado === 'pendiente').length,
      cantidadPagados: gastos.filter((gasto) => gasto.estado === 'pagado').length,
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

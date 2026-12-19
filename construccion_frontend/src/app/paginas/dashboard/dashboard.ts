import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Output, computed, inject } from '@angular/core';
import { SafeHtml } from '@angular/platform-browser';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { Obra } from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';

type TonoMetrica = 'blue' | 'green' | 'orange' | 'red' | 'violet' | 'cyan' | 'mint' | 'purple';

interface AlertaDashboard {
  tipo: 'danger' | 'warning' | 'info' | 'success';
  texto: string;
  tiempo: string;
}

interface MetricaDashboard {
  etiqueta: string;
  valor: string;
  detalle: string;
  icono: string;
  tono: TonoMetrica;
  tendencia?: string;
  negativa?: boolean;
}

@Component({
  selector: 'app-dashboard',
  imports: [CommonModule],
  templateUrl: './dashboard.html',
})
export class DashboardComponent {
  private readonly iconos = inject(IconosService);
  readonly datos = inject(DatosConstruccionService);

  @Output() navegar = new EventEmitter<'obras' | 'reportes'>();
  @Output() abrirObra = new EventEmitter<Obra>();

  readonly alertas = computed<AlertaDashboard[]>(() => {
    const alertasApi = this.datos.alertas().map((alerta) => ({
      tipo: alerta.tipo,
      texto: alerta.texto,
      tiempo: alerta.tiempo,
    }));

    if (alertasApi.length) {
      return alertasApi.slice(0, 5);
    }

    return [{ tipo: 'success', texto: 'No hay alertas operativas pendientes.', tiempo: 'actual' }];
  });

  readonly metricas = computed<MetricaDashboard[]>(() => {
    const resumen = this.datos.resumen();

    return [
      { etiqueta: 'Obras activas', valor: `${resumen.obrasActivas}`, detalle: `${resumen.obrasFinalizadas} finalizadas`, icono: 'helmet', tono: 'blue' },
      { etiqueta: 'Obras registradas', valor: `${resumen.obrasRegistradas}`, detalle: `${resumen.obrasConPerdida} con perdida`, icono: 'grid', tono: resumen.obrasConPerdida ? 'red' : 'green', negativa: resumen.obrasConPerdida > 0 },
      { etiqueta: 'Contrato actualizado', valor: this.formatoMillones(resumen.presupuesto), detalle: `${resumen.obrasRegistradas} obras`, icono: 'calc', tono: 'violet' },
      { etiqueta: 'Total recibido', valor: this.formatoMillones(resumen.ingresos), detalle: `${resumen.presupuesto ? Math.round((resumen.ingresos / resumen.presupuesto) * 100) : 0}% cobrado`, icono: 'up', tono: 'green' },
      { etiqueta: 'Gastos acumulados', valor: this.formatoMillones(resumen.gastos), detalle: `${resumen.presupuesto ? Math.round((resumen.gastos / resumen.presupuesto) * 100) : 0}% del presupuesto`, icono: 'down', tono: 'orange' },
      { etiqueta: 'Resultado contractual', valor: this.formatoMillones(resumen.ganancia), detalle: `Margen ${this.porcentaje(resumen.margen)}`, icono: 'chart', tono: resumen.ganancia < 0 ? 'red' : 'mint', negativa: resumen.ganancia < 0 },
      { etiqueta: 'Trabajadores activos', valor: `${resumen.trabajadoresActivos}`, detalle: 'Disponibles para planillas', icono: 'user', tono: 'purple' },
      { etiqueta: 'Avance promedio', valor: this.porcentaje(resumen.avance), detalle: 'Progreso general', icono: 'chart', tono: 'cyan' },
    ];
  });

  readonly obrasRecientes = computed(() => this.datos.resumen().obrasRecientes);

  readonly resumenOperativo = computed(() => {
    const resumen = this.datos.resumen();

    return [
      {
        etiqueta: 'Cuentas por cobrar',
        valor: this.formatoMillones(resumen.saldoPorCobrar),
        detalle: `${resumen.obrasPorCobrar} obras con saldo contractual`,
        tono: 'orange',
      },
      {
        etiqueta: 'Cuentas por pagar',
        valor: this.formatoMillones(resumen.cuentasPorPagar),
        detalle: `${resumen.compromisosPendientes} compromisos pendientes`,
        tono: resumen.compromisosPendientes ? 'red' : 'green',
      },
      {
        etiqueta: 'Proxima planilla',
        valor: this.formatoMoneda(resumen.proximaPlanilla?.total ?? 0),
        detalle: resumen.proximaPlanilla?.periodo ?? 'Sin planillas pendientes',
        tono: resumen.proximaPlanilla ? 'blue' : 'green',
      },
    ];
  });

  readonly progresoFinanciero = computed(() => {
    const resumen = this.datos.resumen();

    return {
      cobranza: resumen.presupuesto ? Math.min(100, Math.round((resumen.ingresos / resumen.presupuesto) * 100)) : 0,
      ejecucion: resumen.presupuesto ? Math.min(100, Math.round((resumen.gastos / resumen.presupuesto) * 100)) : 0,
      margen: Math.round(resumen.margen),
      ganancia: resumen.ganancia,
    };
  });

  readonly rentabilidadObras = computed(() => this.datos.resumen().rentabilidadObras
    .map((obra) => ({
      nombre: obra.nombre.length > 24 ? `${obra.nombre.slice(0, 24)}...` : obra.nombre,
      margen: obra.margen,
      ancho: Math.min(100, Math.max(8, Math.abs(obra.margen) * 3)),
      negativa: obra.margen < 0,
    }))
    .sort((a, b) => b.margen - a.margen));

  periodoActualizacion(): string {
    return `Actualizado al ${new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}`;
  }

  iconoSvg(nombre: string): SafeHtml {
    return this.iconos.svg(nombre);
  }

  gananciaObra(obra: Obra): number {
    return obra.resultadoContractual;
  }

  estadoObra(estado: string): string {
    if (estado === 'finalizada') return 'Finalizada';
    if (estado === 'retrasada') return 'Retrasada';
    return 'Activa';
  }

  formatoMoneda(valor: number): string {
    return `S/ ${Math.round(valor).toLocaleString('en-US')}`;
  }

  formatoMillones(valor: number): string {
    const absoluto = Math.abs(valor);
    const signo = valor < 0 ? '-' : '';
    if (absoluto >= 1_000_000) return `${signo}S/ ${(absoluto / 1_000_000).toFixed(absoluto >= 10_000_000 ? 1 : 2)}M`;
    if (absoluto >= 1_000) return `${signo}S/ ${Math.round(absoluto / 1_000)}K`;
    return `${signo}S/ ${Math.round(absoluto)}`;
  }

  porcentaje(valor: number): string {
    return `${Number.isInteger(valor) ? valor : valor.toFixed(1)}%`;
  }
}

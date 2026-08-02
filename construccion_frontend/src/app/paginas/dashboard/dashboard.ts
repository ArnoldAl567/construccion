import { CommonModule } from '@angular/common';
import { Component, EventEmitter, Output, computed, inject } from '@angular/core';
import { SafeHtml } from '@angular/platform-browser';
import { IconosService } from '../../compartido/servicios/iconos.service';
import { Obra, Planilla } from '../../nucleo/modelos/construccion.model';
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

    const ingresosPendientes = this.datos.ingresos().filter((ingreso) => ingreso.estado === 'pendiente');
    const gastosPendientes = this.datos.gastos().filter((gasto) => gasto.estado === 'pendiente');
    const planillasPendientes = this.datos.planillas().filter((planilla) => !this.esPlanillaPagada(planilla));
    const obrasConPerdida = this.datos.obras().filter((obra) => this.gananciaObra(obra) < 0);
    const alertas: AlertaDashboard[] = [];

    obrasConPerdida.slice(0, 2).forEach((obra) => alertas.push({
      tipo: 'danger',
      texto: `${obra.nombre}: gastos superan presupuesto e ingresos en ${this.formatoMoneda(Math.abs(this.gananciaObra(obra)))}`,
      tiempo: 'actual',
    }));

    if (ingresosPendientes.length) {
      alertas.push({
        tipo: 'warning',
        texto: `${ingresosPendientes.length} ingresos pendientes por cobrar - ${this.formatoMoneda(ingresosPendientes.reduce((total, ingreso) => total + ingreso.monto, 0))}`,
        tiempo: 'actual',
      });
    }

    if (gastosPendientes.length) {
      alertas.push({
        tipo: 'warning',
        texto: `${gastosPendientes.length} gastos pendientes de pago - ${this.formatoMoneda(gastosPendientes.reduce((total, gasto) => total + gasto.monto, 0))}`,
        tiempo: 'actual',
      });
    }

    if (planillasPendientes.length) {
      alertas.push({
        tipo: 'info',
        texto: `${planillasPendientes.length} planillas pendientes - ${this.formatoMoneda(planillasPendientes.reduce((total, planilla) => total + planilla.total, 0))}`,
        tiempo: 'actual',
      });
    }

    return alertas.length
      ? alertas.slice(0, 5)
      : [{ tipo: 'success', texto: 'No hay alertas operativas pendientes.', tiempo: 'actual' }];
  });

  readonly metricas = computed<MetricaDashboard[]>(() => {
    const resumen = this.datos.resumen();
    const obras = this.datos.obras();
    const ingresos = this.datos.ingresos().reduce((total, ingreso) => total + ingreso.monto, 0);
    const gastos = this.datos.gastos().reduce((total, gasto) => total + gasto.monto, 0)
      + this.datos.planillas().reduce((total, planilla) => total + planilla.total, 0);
    const ganancia = resumen.presupuesto + ingresos - gastos;
    const baseMargen = resumen.presupuesto + ingresos;
    const obrasConPerdida = obras.filter((obra) => this.gananciaObra(obra) < 0).length;

    return [
      { etiqueta: 'Obras activas', valor: `${resumen.obrasActivas}`, detalle: `${resumen.obrasFinalizadas} finalizadas`, icono: 'helmet', tono: 'blue' },
      { etiqueta: 'Obras registradas', valor: `${obras.length}`, detalle: `${obrasConPerdida} con perdida`, icono: 'grid', tono: obrasConPerdida ? 'red' : 'green', negativa: obrasConPerdida > 0 },
      { etiqueta: 'Presupuesto total', valor: this.formatoMillones(resumen.presupuesto), detalle: `${obras.length} obras`, icono: 'calc', tono: 'violet' },
      { etiqueta: 'Ingresos registrados', valor: this.formatoMillones(ingresos), detalle: `${resumen.presupuesto ? Math.round((ingresos / resumen.presupuesto) * 100) : 0}% del presupuesto`, icono: 'up', tono: 'green' },
      { etiqueta: 'Gastos acumulados', valor: this.formatoMillones(gastos), detalle: `${resumen.presupuesto ? Math.round((gastos / resumen.presupuesto) * 100) : 0}% del presupuesto`, icono: 'down', tono: 'orange' },
      { etiqueta: 'Ganancia actual', valor: this.formatoMillones(ganancia), detalle: `Margen ${this.porcentaje(baseMargen ? (ganancia / baseMargen) * 100 : 0)}`, icono: 'chart', tono: ganancia < 0 ? 'red' : 'mint', negativa: ganancia < 0 },
      { etiqueta: 'Trabajadores activos', valor: `${resumen.trabajadoresActivos}`, detalle: `${this.datos.trabajadores().length} registrados`, icono: 'user', tono: 'purple' },
      { etiqueta: 'Avance promedio', valor: this.porcentaje(resumen.avance), detalle: 'Progreso general', icono: 'chart', tono: 'cyan' },
    ];
  });

  readonly obrasRecientes = computed(() => [...this.datos.obras()].sort((a, b) => b.id - a.id).slice(0, 5));

  readonly resumenOperativo = computed(() => {
    const ingresosPendientes = this.datos.ingresos().filter((ingreso) => ingreso.estado === 'pendiente');
    const gastosPendientes = this.datos.gastos().filter((gasto) => gasto.estado === 'pendiente');
    const planillasPendientes = this.datos.planillas().filter((planilla) => !this.esPlanillaPagada(planilla));
    const proximaPlanilla = [...planillasPendientes]
      .sort((a, b) => (a.fechaInicio ?? '').localeCompare(b.fechaInicio ?? '') || a.id - b.id)[0];

    return [
      {
        etiqueta: 'Cuentas por cobrar',
        valor: this.formatoMillones(ingresosPendientes.reduce((total, ingreso) => total + ingreso.monto, 0)),
        detalle: `${ingresosPendientes.length} ingresos pendientes`,
        tono: 'orange',
      },
      {
        etiqueta: 'Cuentas por pagar',
        valor: this.formatoMillones(
          gastosPendientes.reduce((total, gasto) => total + gasto.monto, 0)
          + planillasPendientes.reduce((total, planilla) => total + planilla.total, 0),
        ),
        detalle: `${gastosPendientes.length + planillasPendientes.length} compromisos pendientes`,
        tono: gastosPendientes.length || planillasPendientes.length ? 'red' : 'green',
      },
      {
        etiqueta: 'Proxima planilla',
        valor: this.formatoMoneda(proximaPlanilla?.total ?? 0),
        detalle: proximaPlanilla ? `${proximaPlanilla.periodo} - ${proximaPlanilla.obra}` : 'Sin planillas pendientes',
        tono: proximaPlanilla ? 'blue' : 'green',
      },
    ];
  });

  readonly progresoFinanciero = computed(() => {
    const presupuesto = this.datos.resumen().presupuesto;
    const ingresos = this.datos.ingresos().reduce((total, ingreso) => total + ingreso.monto, 0);
    const gastos = this.datos.gastos().reduce((total, gasto) => total + gasto.monto, 0)
      + this.datos.planillas().reduce((total, planilla) => total + planilla.total, 0);
    const ganancia = presupuesto + ingresos - gastos;
    const baseMargen = presupuesto + ingresos;

    return {
      cobranza: presupuesto ? Math.min(100, Math.round((ingresos / presupuesto) * 100)) : 0,
      ejecucion: presupuesto ? Math.min(100, Math.round((gastos / presupuesto) * 100)) : 0,
      margen: baseMargen ? Math.round((ganancia / baseMargen) * 100) : 0,
      ganancia,
    };
  });

  readonly rentabilidadObras = computed(() => this.datos.obras()
    .map((obra) => {
      const ganancia = this.gananciaObra(obra);
      const base = obra.presupuesto + obra.ingresos;
      const margen = base ? Math.round((ganancia / base) * 100) : 0;
      return {
        nombre: obra.nombre.length > 24 ? `${obra.nombre.slice(0, 24)}...` : obra.nombre,
        margen,
        ancho: Math.min(100, Math.max(8, Math.abs(margen) * 3)),
        negativa: margen < 0,
      };
    })
    .sort((a, b) => b.margen - a.margen));

  periodoActualizacion(): string {
    return `Actualizado al ${new Intl.DateTimeFormat('es-PE', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date())}`;
  }

  iconoSvg(nombre: string): SafeHtml {
    return this.iconos.svg(nombre);
  }

  gananciaObra(obra: Obra): number {
    return obra.presupuesto + obra.ingresos - obra.gastos;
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

  private esPlanillaPagada(planilla: Planilla): boolean {
    return ['pagada', 'pagado'].includes(planilla.estado.toLowerCase());
  }
}

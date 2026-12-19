import { CommonModule } from '@angular/common';
import { Component, computed, EventEmitter, inject, Output, signal } from '@angular/core';
import { Planilla } from '../../nucleo/modelos/construccion.model';
import { ReporteExportData } from '../../nucleo/modelos/reporte-export.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';
import { ReportesExportService } from '../../nucleo/servicios/reportes-export.service';

@Component({
  selector: 'app-reportes',
  imports: [CommonModule],
  templateUrl: './reportes.html',
})
export class ReportesComponent {
  private readonly reportesExport = inject(ReportesExportService);
  readonly datos = inject(DatosConstruccionService);
  @Output() notificar = new EventEmitter<string>();

  readonly obraReportesSeleccionadaId = signal<number | null>(null);
  readonly fechaInicioReporte = signal('');
  readonly fechaFinReporte = signal('');
  readonly diasBasePlanilla = 6;

  readonly obraReportesSeleccionada = computed(() => {
    const obras = this.datos.obras();
    const seleccionadaId = this.obraReportesSeleccionadaId();
    return seleccionadaId ? obras.find((obra) => obra.id === seleccionadaId) ?? null : null;
  });
  readonly obrasReporte = computed(() => {
    const obra = this.obraReportesSeleccionada();
    return obra ? [obra] : this.datos.obras();
  });
  readonly ingresosReporte = computed(() => {
    const obra = this.obraReportesSeleccionada();
    return this.datos.ingresos().filter(
      (ingreso) => (!obra || ingreso.obraId === obra.id) && this.fechaDentroReporte(ingreso.fecha),
    );
  });
  readonly gastosReporte = computed(() => {
    const obra = this.obraReportesSeleccionada();
    return this.datos.gastos().filter(
      (gasto) => (!obra || gasto.obraId === obra.id) && this.fechaDentroReporte(gasto.fecha),
    );
  });
  readonly planillasReporte = computed(() => {
    const obra = this.obraReportesSeleccionada();
    return this.datos.planillas().filter(
      (planilla) => (!obra || planilla.obraId === obra.id)
        && this.fechaDentroReporte(planilla.fechaFin ?? planilla.fechaInicio ?? ''),
    );
  });
  readonly progresoFinancieroReporte = computed(() => {
    const presupuesto = this.obrasReporte().reduce((total, obra) => total + obra.contratoActualizado, 0);
    const ingresosRegistrados = this.ingresosReporte()
      .filter((ingreso) => ingreso.estado === 'pagado')
      .reduce((total, ingreso) => total + ingreso.monto, 0);
    const gastosTotales = this.gastosReporte().reduce((total, gasto) => total + gasto.monto, 0)
      + this.planillasReporte().reduce((total, planilla) => total + planilla.total, 0);
    const ganancia = presupuesto - gastosTotales;

    return {
      presupuesto,
      ingresosRegistrados,
      gastosTotales,
      ganancia,
      cobranza: presupuesto ? Math.min(100, Math.round((ingresosRegistrados / presupuesto) * 100)) : 0,
      ejecucion: presupuesto ? Math.min(100, Math.round((gastosTotales / presupuesto) * 100)) : 0,
      margen: presupuesto ? Math.round((ganancia / presupuesto) * 100) : 0,
    };
  });
  readonly rentabilidadObrasReporte = computed(() =>
    this.obrasReporte()
      .map((obra) => {
        const ingresos = this.datos.ingresos()
          .filter((ingreso) => ingreso.obraId === obra.id && ingreso.estado === 'pagado')
          .reduce((total, ingreso) => total + ingreso.monto, 0);
        const gastos = this.datos.gastos()
          .filter((gasto) => gasto.obraId === obra.id)
          .reduce((total, gasto) => total + gasto.monto, 0)
          + this.datos.planillas()
            .filter((planilla) => planilla.obraId === obra.id)
            .reduce((total, planilla) => total + planilla.total, 0);
        const ganancia = this.gananciaObra(ingresos, gastos, obra.contratoActualizado);
        const margen = obra.contratoActualizado ? Math.round((ganancia / obra.contratoActualizado) * 100) : 0;
        return {
          nombre: obra.nombre.length > 24 ? `${obra.nombre.slice(0, 24)}...` : obra.nombre,
          margen,
          ancho: Math.min(100, Math.max(8, Math.abs(margen) * 3)),
          negativa: margen < 0,
        };
      })
      .sort((a, b) => b.margen - a.margen)
      .slice(0, 6),
  );
  readonly categoriasGastoReporte = computed(() => {
    const grupos = new Map<string, number>();
    this.gastosReporte().forEach((gasto) => grupos.set(gasto.categoria, (grupos.get(gasto.categoria) ?? 0) + gasto.monto));
    const totalPlanillas = this.planillasReporte().reduce((total, planilla) => total + planilla.total, 0);
    if (totalPlanillas > 0) {
      grupos.set('Planillas', (grupos.get('Planillas') ?? 0) + totalPlanillas);
    }
    const total = [...grupos.values()].reduce((suma, monto) => suma + monto, 0);

    return [...grupos.entries()]
      .map(([categoria, monto]) => ({
        categoria,
        monto,
        porcentaje: total ? Math.round((monto / total) * 100) : 0,
      }))
      .sort((a, b) => b.monto - a.monto)
      .slice(0, 6);
  });
  readonly flujoCajaMensualReporte = computed(() => {
    const ingresosPorMes = new Map<string, number>();
    const gastosPorMes = new Map<string, number>();
    const fechasMovimiento: Date[] = [];
    const registrarMovimiento = (mapa: Map<string, number>, fechaTexto: string | undefined, monto: number) => {
      if (!fechaTexto) {
        return;
      }
      const fecha = new Date(`${fechaTexto}T00:00:00`);
      if (Number.isNaN(fecha.getTime())) {
        return;
      }
      const clave = this.claveMes(fecha);
      mapa.set(clave, (mapa.get(clave) ?? 0) + monto);
      fechasMovimiento.push(fecha);
    };

    this.ingresosReporte()
      .filter((ingreso) => ingreso.estado === 'pagado')
      .forEach((ingreso) => registrarMovimiento(ingresosPorMes, ingreso.fecha, ingreso.monto));
    this.gastosReporte()
      .filter((gasto) => gasto.estado === 'pagado')
      .forEach((gasto) => registrarMovimiento(gastosPorMes, gasto.fecha, gasto.monto));
    this.planillasReporte()
      .filter((planilla) => this.estadoPlanillaPagada(planilla))
      .forEach((planilla) => registrarMovimiento(gastosPorMes, planilla.fechaFin ?? planilla.fechaInicio, planilla.total));

    const fechaFinal = fechasMovimiento.length
      ? new Date(Math.max(...fechasMovimiento.map((fecha) => fecha.getTime())))
      : new Date();
    const meses = Array.from({ length: 6 }, (_, indice) => new Date(fechaFinal.getFullYear(), fechaFinal.getMonth() - (5 - indice), 1));
    return meses.map((fecha) => {
      const clave = this.claveMes(fecha);
      const ingresos = ingresosPorMes.get(clave) ?? 0;
      const gastos = gastosPorMes.get(clave) ?? 0;
      return {
        etiqueta: this.etiquetaMes(fecha),
        ingresos,
        gastos,
        flujo: ingresos - gastos,
      };
    });
  });
  readonly graficoIngresosGastosReporte = computed(() => {
    const puntos = this.flujoCajaMensualReporte();
    const maximoReal = Math.max(0, ...puntos.flatMap((punto) => [punto.ingresos, punto.gastos]));
    const maximo = Math.max(1, maximoReal);
    const baseX = 58;
    const baseY = 216;
    const ancho = 800;
    const alto = 192;
    const paso = puntos.length > 1 ? ancho / (puntos.length - 1) : ancho;
    const puntoSvg = (valor: number, indice: number) => {
      const x = baseX + paso * indice;
      const y = baseY - (valor / maximo) * alto;
      return `${Math.round(x)},${Math.round(y)}`;
    };

    return {
      ingresos: puntos.map((punto, indice) => puntoSvg(punto.ingresos, indice)).join(' '),
      gastos: puntos.map((punto, indice) => puntoSvg(punto.gastos, indice)).join(' '),
      etiquetas: puntos.map((punto, indice) => ({
        etiqueta: punto.etiqueta,
        x: Math.round(baseX + paso * indice - 6),
      })),
      maximo: maximoReal ? this.formatoMillones(maximoReal) : 'S/ 0',
    };
  });
  readonly cuentasPendientesReporte = computed(() => {
    const ingresosPendientes = this.ingresosReporte().filter((ingreso) => ingreso.estado === 'pendiente');
    const gastosPendientes = this.gastosReporte().filter((gasto) => gasto.estado === 'pendiente');
    const planillasPendientes = this.planillasReporte().filter((planilla) => !this.estadoPlanillaPagada(planilla));
    const totalIngresos = ingresosPendientes.reduce((total, ingreso) => total + ingreso.monto, 0);
    const totalGastos = gastosPendientes.reduce((total, gasto) => total + gasto.monto, 0);
    const totalPlanillas = planillasPendientes.reduce((total, planilla) => total + planilla.total, 0);

    return [
      {
        titulo: 'Por cobrar',
        monto: totalIngresos,
        detalle: `${ingresosPendientes.length} ingresos pendientes`,
        tono: 'orange',
      },
      {
        titulo: 'Gastos por pagar',
        monto: totalGastos,
        detalle: `${gastosPendientes.length} gastos pendientes`,
        tono: 'red',
      },
      {
        titulo: 'Planillas por pagar',
        monto: totalPlanillas,
        detalle: `${planillasPendientes.length} planillas pendientes`,
        tono: 'blue',
      },
    ];
  });
  readonly participacionTrabajadoresReporte = computed(() => {
    const grupos = new Map<number, {
      trabajador: string;
      cargo: string;
      planillas: number;
      dias: number;
      horasExtras: number;
      total: number;
      obras: Set<string>;
    }>();

    this.planillasReporte().forEach((planilla) => {
      (planilla.detalles ?? []).forEach((detalle) => {
        const actual = grupos.get(detalle.trabajadorId) ?? {
          trabajador: detalle.trabajador,
          cargo: detalle.cargo,
          planillas: 0,
          dias: 0,
          horasExtras: 0,
          total: 0,
          obras: new Set<string>(),
        };
        actual.planillas += 1;
        actual.dias += detalle.diasTrabajados;
        actual.horasExtras += detalle.horasExtras;
        actual.total += detalle.subtotal;
        actual.obras.add(planilla.obra);
        grupos.set(detalle.trabajadorId, actual);
      });
    });

    return [...grupos.entries()]
      .map(([id, dato]) => ({
        id,
        trabajador: dato.trabajador,
        cargo: dato.cargo,
        planillas: dato.planillas,
        dias: dato.dias,
        horasExtras: dato.horasExtras,
        total: dato.total,
        obras: [...dato.obras].join(', '),
      }))
      .sort((a, b) => b.planillas - a.planillas || b.dias - a.dias || a.trabajador.localeCompare(b.trabajador))
      .slice(0, 10);
  });
  readonly antiguedadPendientesReporte = computed(() => {
    const hoy = new Date();
    const crear = (
      tipo: 'Ingreso' | 'Gasto' | 'Planilla',
      obraId: number,
      concepto: string,
      fechaTexto: string,
      monto: number,
    ) => {
      const fecha = this.fechaLocal(fechaTexto);
      const dias = fecha ? Math.max(0, this.diferenciaDias(fecha, hoy)) : 0;
      const tramo = dias > 60 ? 'Más de 60 días' : dias > 30 ? '31 a 60 días' : dias > 7 ? '8 a 30 días' : '0 a 7 días';
      return {
        tipo,
        obra: this.datos.nombreObra(obraId),
        concepto,
        fecha: fechaTexto,
        dias,
        tramo,
        monto,
      };
    };

    return [
      ...this.ingresosReporte()
        .filter((ingreso) => ingreso.estado === 'pendiente')
        .map((ingreso) => crear('Ingreso', ingreso.obraId, ingreso.tipo, ingreso.fecha, ingreso.monto)),
      ...this.gastosReporte()
        .filter((gasto) => gasto.estado === 'pendiente')
        .map((gasto) => crear('Gasto', gasto.obraId, gasto.descripcion, gasto.fecha, gasto.monto)),
      ...this.planillasReporte()
        .filter((planilla) => !this.estadoPlanillaPagada(planilla))
        .map((planilla) => crear('Planilla', planilla.obraId, planilla.periodo, planilla.fechaFin ?? planilla.fechaInicio ?? '', planilla.total)),
    ].sort((a, b) => b.dias - a.dias || b.monto - a.monto);
  });
  readonly alertasReportes = computed(() => {
    const alertas: Array<{ tipo: 'danger' | 'warning' | 'info' | 'success'; texto: string; tiempo: string }> = [];

    this.comparativoObrasReporte().forEach((obra) => {
      const disponible = obra.presupuesto;
      if (obra.costosTotales > disponible) {
        alertas.push({
          tipo: 'danger',
          texto: `${obra.obra} supera su presupuesto contractual en ${this.formatoMoneda(obra.costosTotales - disponible)}.`,
          tiempo: 'calculada ahora',
        });
      }
    });

    this.antiguedadPendientesReporte()
      .filter((pendiente) => pendiente.dias > (pendiente.tipo === 'Planilla' ? 7 : 30))
      .slice(0, 8)
      .forEach((pendiente) => alertas.push({
        tipo: pendiente.dias > 60 ? 'danger' : 'warning',
        texto: `${pendiente.tipo} pendiente en ${pendiente.obra} desde hace ${pendiente.dias} días.`,
        tiempo: pendiente.tramo,
      }));

    return alertas.length ? alertas : [{
      tipo: 'success' as const,
      texto: 'No hay alertas financieras u operativas para los filtros seleccionados.',
      tiempo: 'calculada ahora',
    }];
  });
  readonly planillasTablaReporte = computed(() => {
    const planillas = [...this.planillasReporte()].sort((a, b) => this.compararPlanillasPorFecha(a, b));
    const obra = this.obraReportesSeleccionada();

    const filaPlanilla = (planilla: Planilla, numero?: number) => ({
      periodo: numero ? this.periodoSemana(
        numero,
        this.fechaLocal(planilla.fechaInicio ?? ''),
        this.fechaLocal(planilla.fechaFin ?? ''),
      ) : planilla.periodo,
      obra: planilla.obra,
      trabajadores: planilla.trabajadores,
      total: planilla.total,
      estado: this.estadoPlanillaEtiqueta(planilla),
      vacia: false,
    });

    if (!obra || !planillas.length) {
      return planillas.map((planilla) => filaPlanilla(planilla)).reverse();
    }

    const primeraFecha = planillas
      .map((planilla) => this.fechaLocal(planilla.fechaInicio ?? ''))
      .find((fecha): fecha is Date => fecha !== null);

    if (!primeraFecha) {
      return planillas.map((planilla, indice) => filaPlanilla(planilla, indice + 1)).reverse();
    }

    const porSemana = new Map<number, Planilla[]>();
    let semanaMaxima = 1;
    planillas.forEach((planilla, indice) => {
      const fecha = this.fechaLocal(planilla.fechaInicio ?? '');
      const numeroSemana = fecha
        ? Math.max(1, Math.floor(this.diferenciaDias(primeraFecha, fecha) / 7) + 1)
        : indice + 1;
      semanaMaxima = Math.max(semanaMaxima, numeroSemana);
      porSemana.set(numeroSemana, [...(porSemana.get(numeroSemana) ?? []), planilla]);
    });

    const filas: Array<{ periodo: string; obra: string; trabajadores: number; total: number; estado: string; vacia: boolean }> = [];
    for (let numero = 1; numero <= semanaMaxima; numero += 1) {
      const planillasSemana = porSemana.get(numero) ?? [];
      if (!planillasSemana.length) {
        const inicio = this.sumarDias(primeraFecha, (numero - 1) * 7);
        const fin = this.sumarDias(inicio, this.diasBasePlanilla - 1);
        filas.push({
          periodo: this.periodoSemana(numero, inicio, fin),
          obra: obra.nombre,
          trabajadores: 0,
          total: 0,
          estado: 'Sin trabajo',
          vacia: true,
        });
        continue;
      }
      planillasSemana.forEach((planilla) => filas.push(filaPlanilla(planilla, numero)));
    }

    return filas.reverse();
  });
  readonly comparativoObrasReporte = computed(() =>
    this.obrasReporte()
      .map((obra) => {
        const ingresos = this.datos.ingresos()
          .filter((ingreso) => ingreso.obraId === obra.id && ingreso.estado === 'pagado')
          .reduce((total, ingreso) => total + ingreso.monto, 0);
        const gastosDirectos = this.datos.gastos()
          .filter((gasto) => gasto.obraId === obra.id)
          .reduce((total, gasto) => total + gasto.monto, 0);
        const planillas = this.datos.planillas()
          .filter((planilla) => planilla.obraId === obra.id)
          .reduce((total, planilla) => total + planilla.total, 0);
        const gastos = gastosDirectos + planillas;
        const ganancia = this.gananciaObra(ingresos, gastos, obra.contratoActualizado);

        return {
          obra: obra.nombre,
          cliente: obra.cliente,
          presupuesto: obra.contratoActualizado,
          ingresos,
          gastos: gastosDirectos,
          planillas,
          costosTotales: gastos,
          ganancia,
          margen: obra.contratoActualizado ? Math.round((ganancia / obra.contratoActualizado) * 100) : 0,
          estado: this.estadoObraEtiqueta(obra.estado),
        };
      })
      .sort((a, b) => b.ganancia - a.ganancia),
  );
  seleccionarObraReportes(valor: string): void {
    this.obraReportesSeleccionadaId.set(valor && Number.isFinite(Number(valor)) ? Number(valor) : null);
  }

  actualizarFechaInicioReporte(valor: string): void {
    this.fechaInicioReporte.set(valor);
    if (this.fechaFinReporte() && valor && this.fechaFinReporte() < valor) {
      this.fechaFinReporte.set(valor);
    }
  }

  actualizarFechaFinReporte(valor: string): void {
    this.fechaFinReporte.set(valor);
  }

  limpiarFiltrosReporte(): void {
    this.obraReportesSeleccionadaId.set(null);
    this.fechaInicioReporte.set('');
    this.fechaFinReporte.set('');
  }

  exportarReportePdf(): void {
    this.reportesExport.descargarPdf(this.datosExportacionReporte());
    this.notificar.emit('Reporte PDF descargado.');
  }

  exportarReporteExcel(): void {
    this.reportesExport.descargarExcel(this.datosExportacionReporte());
    this.notificar.emit('Reporte Excel descargado.');
  }

  formatoMoneda(valor: number): string {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: 'PEN',
      maximumFractionDigits: 0,
    }).format(valor);
  }

  formatoMillones(valor: number): string {
    if (valor >= 1_000_000) {
      return `S/ ${(valor / 1_000_000).toFixed(valor >= 10_000_000 ? 1 : 2)}M`;
    }
    if (valor >= 1_000) {
      return `S/ ${Math.round(valor / 1_000)}K`;
    }
    return this.formatoMoneda(valor);
  }

  private datosExportacionReporte(): ReporteExportData {
    const alcance = this.obraReportesSeleccionada()?.nombre ?? 'Todas las obras';
    const resumen = this.progresoFinancieroReporte();

    return {
      titulo: 'Reporte financiero y operativo',
      alcance,
      fechaInicio: this.fechaInicioReporte(),
      fechaFin: this.fechaFinReporte(),
      generado: new Date().toLocaleString('es-PE'),
      resumen: [
        { etiqueta: 'Contrato actualizado', valor: this.formatoMoneda(resumen.presupuesto) },
        { etiqueta: 'Total recibido', valor: this.formatoMoneda(resumen.ingresosRegistrados) },
        { etiqueta: 'Costos', valor: this.formatoMoneda(resumen.gastosTotales) },
        { etiqueta: 'Resultado contractual', valor: this.formatoMoneda(resumen.ganancia) },
      ],
      tablas: [
        {
          titulo: 'Presupuesto frente a costos y rentabilidad',
          encabezados: ['Obra', 'Contrato', 'Recibido', 'Gastos', 'Planillas', 'Costos', 'Resultado', 'Margen'],
          filas: this.comparativoObrasReporte().map((obra) => [
            obra.obra,
            this.formatoMoneda(obra.presupuesto),
            this.formatoMoneda(obra.ingresos),
            this.formatoMoneda(obra.gastos),
            this.formatoMoneda(obra.planillas),
            this.formatoMoneda(obra.costosTotales),
            this.formatoMoneda(obra.ganancia),
            `${obra.margen}%`,
          ]),
        },
        {
          titulo: 'Flujo de caja mensual real',
          encabezados: ['Mes', 'Ingresos pagados', 'Gastos pagados', 'Flujo neto'],
          filas: this.flujoCajaMensualReporte().map((mes) => [
            mes.etiqueta,
            this.formatoMoneda(mes.ingresos),
            this.formatoMoneda(mes.gastos),
            this.formatoMoneda(mes.flujo),
          ]),
        },
        {
          titulo: 'Gastos por categoria',
          encabezados: ['Categoria', 'Monto', 'Participacion'],
          filas: this.categoriasGastoReporte().map((categoria) => [
            categoria.categoria,
            this.formatoMoneda(categoria.monto),
            `${categoria.porcentaje}%`,
          ]),
        },
        {
          titulo: 'Planillas por obra',
          encabezados: ['Periodo', 'Obra', 'Trabajadores', 'Total', 'Estado'],
          filas: this.planillasTablaReporte().map((planilla) => [
            planilla.periodo,
            planilla.obra,
            planilla.trabajadores,
            this.formatoMoneda(planilla.total),
            planilla.estado,
          ]),
        },
        {
          titulo: 'Trabajadores con mayor participacion',
          encabezados: ['Trabajador', 'Cargo', 'Planillas', 'Dias', 'H. extras', 'Total', 'Obras'],
          filas: this.participacionTrabajadoresReporte().map((trabajador) => [
            trabajador.trabajador,
            trabajador.cargo,
            trabajador.planillas,
            trabajador.dias,
            trabajador.horasExtras,
            this.formatoMoneda(trabajador.total),
            trabajador.obras,
          ]),
        },
        {
          titulo: 'Pendientes por antiguedad',
          encabezados: ['Tipo', 'Obra', 'Concepto', 'Fecha', 'Antiguedad', 'Monto'],
          filas: this.antiguedadPendientesReporte().map((pendiente) => [
            pendiente.tipo,
            pendiente.obra,
            pendiente.concepto,
            pendiente.fecha,
            `${pendiente.dias} dias`,
            this.formatoMoneda(pendiente.monto),
          ]),
        },
        {
          titulo: 'Alertas calculadas',
          encabezados: ['Nivel', 'Alerta', 'Actualizacion'],
          filas: this.alertasReportes().map((alerta) => [alerta.tipo, alerta.texto, alerta.tiempo]),
        },
      ],
    };
  }

  private fechaDentroReporte(fecha: string): boolean {
    const fechaNormalizada = String(fecha ?? '').slice(0, 10);
    if (!fechaNormalizada) {
      return false;
    }
    const inicio = this.fechaInicioReporte();
    const fin = this.fechaFinReporte();
    return (!inicio || fechaNormalizada >= inicio) && (!fin || fechaNormalizada <= fin);
  }

  private claveMes(fecha: Date): string {
    return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}`;
  }

  private etiquetaMes(fecha: Date): string {
    return ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'][fecha.getMonth()];
  }

  private gananciaObra(_ingresos: number, gastos: number, presupuesto = 0): number {
    return presupuesto - gastos;
  }

  private estadoPlanillaPagada(planilla: Planilla): boolean {
    return planilla.estado.toLowerCase() === 'pagada' || planilla.estado.toLowerCase() === 'pagado';
  }

  private estadoPlanillaEtiqueta(planilla: Planilla): 'Pagada' | 'Pendiente' {
    return this.estadoPlanillaPagada(planilla) ? 'Pagada' : 'Pendiente';
  }

  private estadoObraEtiqueta(estado: string): string {
    const etiquetas: Record<string, string> = {
      en_ejecucion: 'Activa',
      retrasada: 'Retrasada',
      finalizada: 'Finalizada',
      planificada: 'Planificada',
      paralizada: 'Paralizada',
    };
    return etiquetas[estado] ?? estado;
  }

  private compararPlanillasPorFecha(a: Planilla, b: Planilla): number {
    return (a.fechaInicio ?? '').localeCompare(b.fechaInicio ?? '') || a.id - b.id;
  }

  private periodoSemana(numeroSemana: number, inicio: Date | null, fin: Date | null): string {
    if (!inicio || !fin) {
      return `Semana ${numeroSemana}`;
    }
    return `Semana ${numeroSemana} - ${this.rangoPeriodo(inicio, fin)}`;
  }

  private rangoPeriodo(inicio: Date, fin: Date): string {
    const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    const dia = (fecha: Date) => String(fecha.getDate()).padStart(2, '0');
    const mismoMes = inicio.getMonth() === fin.getMonth() && inicio.getFullYear() === fin.getFullYear();
    return mismoMes
      ? `${dia(inicio)}-${dia(fin)} ${meses[fin.getMonth()]} ${fin.getFullYear()}`
      : `${dia(inicio)} ${meses[inicio.getMonth()]} - ${dia(fin)} ${meses[fin.getMonth()]} ${fin.getFullYear()}`;
  }

  private fechaLocal(fecha: string): Date | null {
    const [anio, mes, dia] = fecha.split('-').map(Number);
    return anio && mes && dia ? new Date(anio, mes - 1, dia) : null;
  }

  private sumarDias(fecha: Date, dias: number): Date {
    const copia = new Date(fecha);
    copia.setDate(copia.getDate() + dias);
    return copia;
  }

  private diferenciaDias(inicio: Date, fin: Date): number {
    const inicioUtc = Date.UTC(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
    const finUtc = Date.UTC(fin.getFullYear(), fin.getMonth(), fin.getDate());
    return Math.floor((finUtc - inicioUtc) / 86_400_000);
  }
}

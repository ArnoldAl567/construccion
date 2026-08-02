import { Injectable, inject } from '@angular/core';
import { ReporteExportData } from '../modelos/reporte-export.model';
import { PlanillasPdfService } from './planillas-pdf.service';

@Injectable({ providedIn: 'root' })
export class ReportesExportService {
  private readonly planillasPdf = inject(PlanillasPdfService);

  descargarPdf(datos: ReporteExportData): void {
    this.planillasPdf.descargarReporte(datos);
  }

  descargarExcel(datos: ReporteExportData): void {
    const secciones = [
      `<tr><th colspan="${Math.max(2, datos.resumen.length)}" class="title">${this.escapar(datos.titulo)}</th></tr>`,
      `<tr><td colspan="${Math.max(2, datos.resumen.length)}">Alcance: ${this.escapar(datos.alcance)}</td></tr>`,
      `<tr><td colspan="${Math.max(2, datos.resumen.length)}">Periodo: ${this.escapar(this.etiquetaPeriodo(datos.fechaInicio, datos.fechaFin))}</td></tr>`,
      `<tr><td colspan="${Math.max(2, datos.resumen.length)}">Generado: ${this.escapar(datos.generado)}</td></tr>`,
      '<tr></tr>',
      '<tr>' + datos.resumen.map((dato) => `<th>${this.escapar(dato.etiqueta)}</th>`).join('') + '</tr>',
      '<tr>' + datos.resumen.map((dato) => `<td class="money">${this.escapar(dato.valor)}</td>`).join('') + '</tr>',
      ...datos.tablas.flatMap((tabla) => [
        '<tr></tr>',
        `<tr><th colspan="${Math.max(1, tabla.encabezados.length)}" class="section">${this.escapar(tabla.titulo)}</th></tr>`,
        '<tr>' + tabla.encabezados.map((encabezado) => `<th>${this.escapar(encabezado)}</th>`).join('') + '</tr>',
        ...tabla.filas.map((fila) => '<tr>' + fila.map((celda) => `<td>${this.escapar(String(celda ?? ''))}</td>`).join('') + '</tr>'),
      ]),
    ].join('');
    const contenido = `<!doctype html><html><head><meta charset="utf-8"><style>
      body { font-family: Arial, sans-serif; color: #10233f; } table { border-collapse: collapse; width: 100%; }
      th, td { border: 1px solid #cbd5e1; padding: 7px 9px; text-align: left; font-size: 11px; }
      th { background: #15365e; color: #fff; } .title { background: #0d213d; font-size: 16px; padding: 12px; }
      .section { background: #e8f0fb; color: #10233f; font-size: 13px; } .money { color: #008a48; font-weight: 700; }
    </style></head><body><table>${secciones}</table></body></html>`;
    this.descargar(
      `reporte-${this.nombreArchivo(datos.alcance)}.xls`,
      new Blob(['\ufeff', contenido], { type: 'application/vnd.ms-excel;charset=utf-8' }),
    );
  }

  private descargar(nombre: string, blob: Blob): void {
    const url = URL.createObjectURL(blob);
    const enlace = document.createElement('a');
    enlace.href = url;
    enlace.download = nombre;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1200);
  }

  private etiquetaPeriodo(inicio: string, fin: string): string {
    if (!inicio && !fin) return 'Todas las fechas';
    if (!inicio) return `Hasta ${fin}`;
    if (!fin) return `Desde ${inicio}`;
    return `${inicio} a ${fin}`;
  }

  private nombreArchivo(valor: string): string {
    return String(valor ?? '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'general';
  }

  private escapar(valor: string): string {
    return valor.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
}

export interface ReporteExportTabla {
  titulo: string;
  encabezados: string[];
  filas: Array<Array<string | number>>;
}

export interface ReporteExportData {
  titulo: string;
  alcance: string;
  fechaInicio: string;
  fechaFin: string;
  generado: string;
  resumen: Array<{ etiqueta: string; valor: string }>;
  tablas: ReporteExportTabla[];
}

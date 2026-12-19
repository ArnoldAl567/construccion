export type EstadoObra = 'en_ejecucion' | 'finalizada';

export interface ClienteObra {
  id: number;
  nombre: string;
  estado: Cliente['estado'];
  esPrincipal: boolean;
}

export interface TrabajadorObra {
  id: number;
  nombre: string;
  cargo: string;
  estado: Trabajador['estado'];
}

export interface Obra {
  id: number;
  codigo: string;
  nombre: string;
  clientePrincipalId: number | null;
  clienteIds: number[];
  clientes: ClienteObra[];
  trabajadorIds: number[];
  trabajadores: TrabajadorObra[];
  cliente: string;
  responsable: string;
  ubicacion: string;
  presupuesto: number;
  adicionalesAprobados: number;
  contratoActualizado: number;
  ingresos: number;
  ingresosPendientes: number;
  saldoPorCobrar: number;
  excedenteCobrado: number;
  porcentajeCobrado: number;
  gastos: number;
  costosPagados: number;
  resultadoContractual: number;
  flujoDisponible: number;
  avance: number;
  estado: EstadoObra;
  fechaInicio: string;
  fechaFin: string;
  imagen: string;
}

export interface DatosObra {
  nombre: string;
  clientePrincipalId: number | null;
  ubicacion: string | null;
  presupuesto: number | null;
  fechaInicio: string;
  fechaFin: string;
}

export interface DatosClientesObra {
  clienteIds: number[];
  clientePrincipalId: number | null;
}

export interface DatosTrabajadoresObra {
  trabajadorIds: number[];
}

export interface Trabajador {
  id: number;
  nombres: string;
  apellidos: string;
  dni: string;
  cargoId: number;
  cargo: string;
  cargoNombre?: string;
  sueldo: number;
  estado: 'activo' | 'inactivo';
  aparicionesPlanillas?: number;
  registrosAsistencia?: number;
  tieneHistorial?: boolean;
}

export interface DatosTrabajador {
  nombres: string;
  apellidos: string;
  dni: string;
  cargoId: number;
  estado: Trabajador['estado'];
}

export interface Cargo {
  id: number;
  codigo: string;
  nombre: string;
  sueldo: number;
  estado: 'activo' | 'inactivo';
}

export interface Cliente {
  id: number;
  nombres: string;
  apellidos: string;
  telefono: string;
  direccion: string;
  estado: 'activo' | 'inactivo';
}

export interface CategoriaGasto {
  id: number;
  nombre: string;
  estado: 'activo' | 'inactivo';
}

export interface TipoIngreso {
  id: number;
  nombre: string;
  estado: 'activo' | 'inactivo';
}

export type TipoRegistroArchivado =
  | 'obras'
  | 'trabajadores'
  | 'clientes'
  | 'cargos'
  | 'categorias-gasto'
  | 'tipos-ingreso'
  | 'trabajos-adicionales'
  | 'calculos-obra'
  | 'analisis-planos';

export interface RegistroArchivado {
  id: number;
  tipo: TipoRegistroArchivado;
  tipoEtiqueta: string;
  nombre: string;
  archivadoEn: string;
  referencias: number;
}

export interface Gasto {
  id: number;
  obraId: number;
  categoriaGastoId: number;
  categoria: string;
  descripcion: string;
  monto: number;
  fecha: string;
  estado: 'pendiente' | 'pagado';
  trabajoAdicionalId: number | null;
  trabajoAdicional: string | null;
}

export interface DatosGasto {
  obraId: number;
  categoriaGastoId: number;
  descripcion: string;
  monto: number;
  fecha: string;
  estado: Gasto['estado'];
  trabajoAdicionalId: number | null;
}

export interface Ingreso {
  id: number;
  obraId: number;
  clienteId: number;
  cliente: string;
  tipoIngresoId: number;
  tipo: string;
  monto: number;
  fecha: string;
  estado: 'pendiente' | 'pagado';
  observacion: string | null;
  trabajoAdicionalId: number | null;
  trabajoAdicional: string | null;
}

export interface DatosIngreso {
  obraId: number;
  clienteId: number;
  tipoIngresoId: number;
  monto: number;
  fecha: string;
  estado: Ingreso['estado'];
  observacion: string | null;
  trabajoAdicionalId: number | null;
}

export type EstadoTrabajoAdicional = 'pendiente' | 'aprobado' | 'rechazado';

export interface TrabajoAdicional {
  id: number;
  obraId: number;
  clienteId: number;
  cliente: string;
  descripcion: string;
  monto: number;
  cobrado: number;
  saldo: number;
  costos: number;
  resultado: number;
  fechaSolicitud: string;
  fechaAprobacion: string | null;
  estado: EstadoTrabajoAdicional;
  observacion: string | null;
}

export interface DatosTrabajoAdicional {
  obraId: number;
  clienteId: number;
  descripcion: string;
  monto: number;
  fechaSolicitud: string;
  fechaAprobacion: string | null;
  estado: EstadoTrabajoAdicional;
  observacion: string | null;
}

export type TipoCalculoObra = 'asentado_ladrillo' | 'tarrajeo';

export interface ParametrosCalculoObra {
  largoM: number;
  altoM: number;
  areaVanosM2: number;
  desperdicioPct: number;
  proporcionArena: number;
  precioArena: number | null;
  precioCemento: number | null;
  tipoLadrillo?: string;
  largoLadrilloCm?: number;
  altoLadrilloCm?: number;
  anchoLadrilloCm?: number;
  juntaCm?: number;
  precioLadrillo?: number | null;
  caras?: number;
  espesorCm?: number;
}

export interface MaterialCalculoObra {
  material: string;
  unidad: string;
  cantidad: number;
  precioUnitario: number | null;
  costoEstimado: number;
}

export interface ResultadoCalculoObra {
  tipo: TipoCalculoObra;
  tipoEtiqueta: string;
  versionFormula: string;
  areaBruta: number;
  areaNeta: number;
  areaTrabajo: number;
  volumenMortero: number;
  rendimientoLadrillosM2: number | null;
  descripcionFormula: string;
  materiales: MaterialCalculoObra[];
  costoEstimado: number;
}

export interface DatosCalculoObra {
  obraId: number | null;
  trabajoAdicionalId: number | null;
  tipo: TipoCalculoObra;
  nombre: string;
  parametros: ParametrosCalculoObra;
  observacion: string | null;
}

export interface CalculoObra extends DatosCalculoObra {
  id: number;
  obra: string | null;
  trabajoAdicional: string | null;
  tipoEtiqueta: string;
  resultado: ResultadoCalculoObra;
  costoEstimado: number;
  creadoEn: string;
  actualizadoEn: string;
}

export type TipoMetradoPlano = 'ambiente' | 'muro' | 'piso' | 'techo' | 'puerta' | 'ventana' | 'otro';
export type EstadoAnalisisPlano = 'procesando' | 'revision' | 'confirmado' | 'presupuesto_generado' | 'error';

export interface MetradoPlano {
  id: number;
  tipo: TipoMetradoPlano;
  nombre: string;
  largoM: number | null;
  anchoM: number | null;
  altoM: number | null;
  cantidad: number;
  perimetroM: number | null;
  areaM2: number | null;
  volumenM3: number | null;
  confianza: number | null;
  fuente: 'ia' | 'manual' | 'editado';
  incluido: boolean;
  observacion: string | null;
  geometria: number[] | null;
}

export interface PartidaPresupuestoPlano {
  id: number;
  metradoId: number | null;
  codigo: string;
  categoria: string;
  descripcion: string;
  unidad: string;
  metrado: number;
  precioUnitario: number;
  subtotal: number;
  observacion: string | null;
}

export interface PresupuestoPlano {
  id: number;
  version: number;
  estado: 'borrador' | 'confirmado';
  costoDirecto: number;
  gastosGeneralesPct: number;
  gastosGenerales: number;
  utilidadPct: number;
  utilidad: number;
  igvPct: number;
  igv: number;
  total: number;
  confirmadoEn: string | null;
  partidas: PartidaPresupuestoPlano[];
}

export interface AnalisisPlano {
  id: number;
  obraId: number;
  obra: string;
  nombre: string;
  archivoNombre: string;
  mimeType: string;
  archivoTamano: number;
  escala: string | null;
  medidaReferenciaM: number | null;
  descripcionReferencia: string | null;
  estado: EstadoAnalisisPlano;
  modeloIa: string | null;
  resumenIa: string | null;
  requiereRevision: boolean;
  advertencias: string[];
  errorIa: string | null;
  version: number;
  confirmadoEn: string | null;
  creadoEn: string;
  actualizadoEn: string;
  metrados: MetradoPlano[];
  presupuesto: PresupuestoPlano | null;
}

export interface DatosMetradoPlano {
  tipo: TipoMetradoPlano;
  nombre: string;
  largoM: number | null;
  anchoM: number | null;
  altoM: number | null;
  cantidad: number;
  perimetroM: number | null;
  areaM2: number | null;
  volumenM3: number | null;
  confianza: number | null;
  incluido: boolean;
  observacion: string | null;
  geometria: number[] | null;
}

export interface DatosPartidaPresupuestoPlano {
  metradoId: number | null;
  codigo: string;
  categoria: string;
  descripcion: string;
  unidad: string;
  metrado: number;
  precioUnitario: number;
  observacion: string | null;
}

export interface DatosPresupuestoPlano {
  estado: PresupuestoPlano['estado'];
  gastosGeneralesPct: number;
  utilidadPct: number;
  igvPct: number;
  partidas: DatosPartidaPresupuestoPlano[];
}

export interface UsuarioSistema {
  id: number;
  nombre: string;
  usuario: string;
  email: string | null;
  cargo: string;
  foto: string | null;
  rol: string;
  estado: 'activo' | 'inactivo';
}

export interface AlertaSistema {
  tipo: 'danger' | 'warning' | 'info' | 'success';
  texto: string;
  tiempo: string;
}

export interface Asistencia {
  id: number;
  trabajadorId: number;
  trabajador: string;
  cargo: string;
  foto: string;
  obraId: number;
  fecha: string;
  entrada: string | null;
  salida: string | null;
  estado: 'presente' | 'tardanza' | 'falta' | 'permiso' | 'descanso';
  horasNormales: number;
  horasExtras: number;
  observacion: string | null;
}

export interface Planilla {
  id: number;
  periodo: string;
  obraId: number;
  obra: string;
  trabajadores: number;
  total: number;
  estado: string;
  fechaInicio?: string;
  fechaFin?: string;
  detalles?: DetallePlanillaVista[];
}

export interface DetallePlanilla {
  trabajadorId: number;
  diasTrabajados: number;
  horasExtras: number;
}

export interface DetallePlanillaVista {
  trabajadorId: number;
  trabajador: string;
  cargo: string;
  diasTrabajados: number;
  horasExtras: number;
  sueldoBase: number;
  pagoHorasExtras: number;
  subtotal: number;
}

export interface PlanillaDetalle {
  planilla: Planilla;
  detalles: DetallePlanillaVista[];
}

export interface NuevaPlanilla {
  obraId: number;
  fechaInicio: string;
  fechaFin: string;
  detalles: DetallePlanilla[];
}

export interface PuntoGrafico {
  etiqueta: string;
  valorA: number;
  valorB?: number;
}

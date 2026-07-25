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
  ingresos: number;
  gastos: number;
  avance: number;
  estado: EstadoObra;
  fechaInicio: string;
  fechaFin: string;
  imagen: string;
}

export interface DatosObra {
  codigo: string;
  nombre: string;
  clientePrincipalId: number | null;
  ubicacion: string;
  presupuesto: number;
  avance: number;
  estado: EstadoObra;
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

export interface Material {
  id: number;
  codigo: string;
  nombre: string;
  categoria: string;
  unidad: string;
  stock: number;
  stockMin: number;
  precioPromedio: number;
  almacen: string;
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
}

export interface DatosGasto {
  obraId: number;
  categoriaGastoId: number;
  descripcion: string;
  monto: number;
  fecha: string;
  estado: Gasto['estado'];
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
}

export interface DatosIngreso {
  obraId: number;
  clienteId: number;
  tipoIngresoId: number;
  monto: number;
  fecha: string;
  estado: Ingreso['estado'];
}

export interface Maquinaria {
  id: number;
  codigo: string;
  nombre: string;
  tipo: string;
  propiedad: string;
  obraId: number;
  responsable: string;
  estado: 'disponible' | 'en_uso' | 'mantenimiento' | 'averiada';
  horasUso: number;
  mantenimiento: string;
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

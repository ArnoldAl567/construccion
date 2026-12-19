import { HttpClient, HttpErrorResponse, HttpParams } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, forkJoin, map, of, tap } from 'rxjs';
import { API_URL } from '../configuracion/api.config';
import {
  AlertaSistema,
  AnalisisPlano,
  Cargo,
  CalculoObra,
  CategoriaGasto,
  Cliente,
  DatosClientesObra,
  DatosCalculoObra,
  DatosTrabajadoresObra,
  DatosGasto,
  DatosIngreso,
  DatosObra,
  DatosMetradoPlano,
  DatosPresupuestoPlano,
  DatosTrabajador,
  DatosTrabajoAdicional,
  Gasto,
  Ingreso,
  NuevaPlanilla,
  Obra,
  Planilla,
  PlanillaDetalle,
  PuntoGrafico,
  ResultadoCalculoObra,
  RegistroArchivado,
  Trabajador,
  TipoIngreso,
  TrabajoAdicional,
  UsuarioSistema,
} from '../modelos/construccion.model';

interface RespuestaApi<T> {
  exito: boolean;
  mensaje: string;
  datos: T;
  errores: string[] | null;
}

interface ResumenDashboard {
  obrasActivas: number;
  obrasFinalizadas: number;
  obrasRetrasadas: number;
  presupuesto: number;
  ingresos: number;
  gastos: number;
  ganancia: number;
  margen: number;
  trabajadoresActivos: number;
  avance: number;
  obrasRegistradas: number;
  obrasConPerdida: number;
  saldoPorCobrar: number;
  obrasPorCobrar: number;
  cuentasPorPagar: number;
  compromisosPendientes: number;
  proximaPlanilla: { periodo: string; total: number } | null;
  obrasRecientes: Obra[];
  rentabilidadObras: { nombre: string; margen: number }[];
}

export type VistaDatos =
  | 'dashboard'
  | 'obras'
  | 'trabajadores'
  | 'cargos'
  | 'clientes'
  | 'obras-clientes'
  | 'obras-trabajadores'
  | 'categorias-gasto'
  | 'tipos-ingreso'
  | 'archivo'
  | 'calculadora'
  | 'presupuestos'
  | 'planillas'
  | 'gastos'
  | 'ingresos'
  | 'reportes'
  | 'usuarios'
  | 'configuracion';

type RecursoDatos =
  | 'resumen'
  | 'obras'
  | 'trabajadores'
  | 'cargos'
  | 'clientes'
  | 'categorias-gasto'
  | 'tipos-ingreso'
  | 'gastos'
  | 'ingresos'
  | 'alertas'
  | 'planillas'
  | 'graficos'
  | 'usuarios'
  | 'archivo'
  | 'trabajos-adicionales'
  | 'calculos-obra'
  | 'analisis-planos';

interface ResultadoCarga {
  recurso: string;
  correcto: boolean;
  noAutorizado: boolean;
}

export interface PaginaDatos<T> {
  items: T[];
  pagina: number;
  porPagina: number;
  total: number;
  ultimaPagina: number;
  resumen?: Record<string, number>;
}

export interface FiltrosListado {
  pagina?: number;
  porPagina?: number;
  busqueda?: string;
  obraId?: number | null;
  clienteId?: number | null;
  categoriaId?: number | null;
  tipoIngresoId?: number | null;
  cargoId?: number | null;
  estado?: string;
  desde?: string;
  hasta?: string;
  orden?: string;
}

export interface MovimientosObra {
  planillas: Planilla[];
  gastos: Gasto[];
  ingresos: Ingreso[];
  adicionales: TrabajoAdicional[];
  totales: {
    planillas: number;
    gastos: number;
    ingresos: number;
    adicionales: number;
  };
}

const paginaVacia = <T>(): PaginaDatos<T> => ({
  items: [],
  pagina: 1,
  porPagina: 10,
  total: 0,
  ultimaPagina: 1,
});

@Injectable({ providedIn: 'root' })
export class DatosConstruccionService {
  private readonly http = inject(HttpClient);
  private readonly apiUrl = API_URL;

  readonly obras = signal<Obra[]>([]);
  readonly trabajadores = signal<Trabajador[]>([]);
  readonly cargos = signal<Cargo[]>([]);
  readonly clientes = signal<Cliente[]>([]);
  readonly categoriasGasto = signal<CategoriaGasto[]>([]);
  readonly tiposIngreso = signal<TipoIngreso[]>([]);
  readonly gastos = signal<Gasto[]>([]);
  readonly ingresos = signal<Ingreso[]>([]);
  readonly alertas = signal<AlertaSistema[]>([]);
  readonly planillas = signal<Planilla[]>([]);
  readonly ingresosGastos = signal<PuntoGrafico[]>([]);
  readonly usuarios = signal<UsuarioSistema[]>([]);
  readonly archivo = signal<RegistroArchivado[]>([]);
  readonly trabajosAdicionales = signal<TrabajoAdicional[]>([]);
  readonly calculosObra = signal<CalculoObra[]>([]);
  readonly analisisPlanos = signal<AnalisisPlano[]>([]);
  readonly obrasListado = signal<Obra[]>([]);
  readonly gastosListado = signal<Gasto[]>([]);
  readonly ingresosListado = signal<Ingreso[]>([]);
  readonly planillasListado = signal<Planilla[]>([]);
  readonly analisisPlanosListado = signal<AnalisisPlano[]>([]);
  readonly trabajadoresListado = signal<Trabajador[]>([]);
  readonly paginaObras = signal<PaginaDatos<Obra>>(paginaVacia());
  readonly paginaGastos = signal<PaginaDatos<Gasto>>(paginaVacia());
  readonly paginaIngresos = signal<PaginaDatos<Ingreso>>(paginaVacia());
  readonly paginaPlanillas = signal<PaginaDatos<Planilla>>(paginaVacia());
  readonly paginaAnalisisPlanos = signal<PaginaDatos<AnalisisPlano>>(paginaVacia());
  readonly paginaTrabajadores = signal<PaginaDatos<Trabajador>>(paginaVacia());
  readonly cargandoListado = signal(false);
  readonly cargando = signal(false);
  readonly error = signal('');

  private readonly resumenApi = signal<ResumenDashboard | null>(null);
  private ultimaVista: VistaDatos = 'dashboard';
  private readonly filtrosListados = new Map<string, FiltrosListado>();

  readonly resumen = computed(() => {
    const api = this.resumenApi();
    if (api) {
      return api;
    }

    const obras = this.obras();
    const presupuesto = obras.reduce((total, obra) => total + obra.contratoActualizado, 0);
    const ingresos = obras.reduce((total, obra) => total + obra.ingresos, 0);
    const gastos = obras.reduce((total, obra) => total + obra.gastos, 0);
    const ganancia = presupuesto - gastos;
    const obrasConPresupuesto = obras.filter((obra) => obra.presupuesto > 0);
    const avance = obrasConPresupuesto.length
      ? obrasConPresupuesto.reduce((total, obra) => total + obra.avance, 0) / obrasConPresupuesto.length
      : 0;

    return {
      obrasActivas: obras.filter((obra) => obra.estado === 'en_ejecucion').length,
      obrasFinalizadas: obras.filter((obra) => obra.estado === 'finalizada').length,
      obrasRetrasadas: 0,
      presupuesto,
      ingresos,
      gastos,
      ganancia,
      margen: presupuesto ? (ganancia / presupuesto) * 100 : 0,
      trabajadoresActivos: this.trabajadores().filter((trabajador) => trabajador.estado === 'activo').length,
      avance,
      obrasRegistradas: obras.length,
      obrasConPerdida: obras.filter((obra) => obra.resultadoContractual < 0).length,
      saldoPorCobrar: obras.reduce((total, obra) => total + obra.saldoPorCobrar, 0),
      obrasPorCobrar: obras.filter((obra) => obra.saldoPorCobrar > 0).length,
      cuentasPorPagar: 0,
      compromisosPendientes: 0,
      proximaPlanilla: null,
      obrasRecientes: [...obras].sort((a, b) => b.id - a.id).slice(0, 5),
      rentabilidadObras: obras.map((obra) => ({
        nombre: obra.nombre,
        margen: obra.contratoActualizado
          ? Math.round((obra.resultadoContractual / obra.contratoActualizado) * 100)
          : 0,
      })),
    };
  });

  cargarDatos(): void {
    this.cargarVista(this.ultimaVista);
    this.recargarListadoActual();
  }

  cargarVista(vista: VistaDatos): void {
    this.ultimaVista = vista;
    this.cargarRecursos(this.recursosPorVista(vista));
  }

  private cargarRecursos(recursos: RecursoDatos[]): void {
    if (!recursos.length) {
      this.cargando.set(false);
      this.error.set('');
      return;
    }

    this.cargando.set(true);

    forkJoin(recursos.map((recurso) => this.solicitudRecurso(recurso)))
      .pipe(finalize(() => this.cargando.set(false)))
      .subscribe((resultados) => {
        const recursosConError = resultados
          .filter((resultado) => !resultado.correcto && !resultado.noAutorizado)
          .map((resultado) => resultado.recurso);

        if (!recursosConError.length) {
          this.error.set('');
          return;
        }

        this.error.set(
          `No se pudo actualizar: ${recursosConError.join(', ')}. `
          + 'Se conservan los últimos datos válidos disponibles.',
        );
      });
  }

  private recursosPorVista(vista: VistaDatos): RecursoDatos[] {
    const recursos: Record<VistaDatos, RecursoDatos[]> = {
      dashboard: ['resumen', 'alertas', 'graficos'],
      obras: ['clientes'],
      trabajadores: ['cargos'],
      cargos: ['cargos'],
      clientes: ['clientes'],
      'obras-clientes': ['obras', 'clientes'],
      'obras-trabajadores': ['obras', 'trabajadores', 'cargos'],
      'categorias-gasto': ['categorias-gasto'],
      'tipos-ingreso': ['tipos-ingreso'],
      archivo: ['archivo'],
      calculadora: ['obras', 'trabajos-adicionales', 'calculos-obra'],
      presupuestos: ['obras'],
      planillas: ['obras', 'trabajadores', 'cargos', 'archivo'],
      gastos: ['obras', 'categorias-gasto', 'trabajos-adicionales', 'archivo'],
      ingresos: ['obras', 'clientes', 'tipos-ingreso', 'trabajos-adicionales', 'archivo'],
      reportes: ['obras', 'gastos', 'ingresos', 'planillas', 'categorias-gasto', 'trabajos-adicionales', 'archivo'],
      usuarios: ['usuarios'],
      configuracion: [],
    };

    return recursos[vista];
  }

  private solicitudRecurso(recurso: RecursoDatos): Observable<ResultadoCarga> {
    switch (recurso) {
      case 'resumen':
        return this.cargarRecurso('resumen', 'dashboard/resumen', (datos: ResumenDashboard) => this.resumenApi.set(datos));
      case 'obras':
        return this.cargarRecurso('obras', 'obras', (datos: Obra[]) => this.obras.set(datos));
      case 'trabajadores':
        return this.cargarRecurso('trabajadores', 'trabajadores', (datos: Trabajador[]) => this.trabajadores.set(datos));
      case 'cargos':
        return this.cargarRecurso('cargos', 'cargos', (datos: Cargo[]) => this.cargos.set(datos));
      case 'clientes':
        return this.cargarRecurso('clientes', 'clientes', (datos: Cliente[]) => this.clientes.set(datos));
      case 'categorias-gasto':
        return this.cargarRecurso('categorias de gasto', 'categorias-gasto', (datos: CategoriaGasto[]) => this.categoriasGasto.set(datos));
      case 'tipos-ingreso':
        return this.cargarRecurso('tipos de ingreso', 'tipos-ingreso', (datos: TipoIngreso[]) => this.tiposIngreso.set(datos));
      case 'gastos':
        return this.cargarRecurso('gastos', 'gastos', (datos: Gasto[]) => this.gastos.set(datos));
      case 'ingresos':
        return this.cargarRecurso('ingresos', 'ingresos', (datos: Ingreso[]) => this.ingresos.set(datos));
      case 'alertas':
        return this.cargarRecurso('alertas', 'alertas', (datos: AlertaSistema[]) => this.alertas.set(datos));
      case 'planillas':
        return this.cargarRecurso('planillas', 'planillas', (datos: Planilla[]) => this.planillas.set(datos));
      case 'graficos':
        return this.cargarRecurso('graficos', 'graficos/ingresos-gastos', (datos: PuntoGrafico[]) => this.ingresosGastos.set(datos));
      case 'usuarios':
        return this.cargarRecurso('usuarios', 'usuarios', (datos: UsuarioSistema[]) => this.usuarios.set(datos));
      case 'archivo':
        return this.cargarRecurso('archivo', 'archivo', (datos: RegistroArchivado[]) => this.archivo.set(datos));
      case 'trabajos-adicionales':
        return this.cargarRecurso('trabajos adicionales', 'trabajos-adicionales', (datos: TrabajoAdicional[]) => this.trabajosAdicionales.set(datos));
      case 'calculos-obra':
        return this.cargarRecurso('calculos de obra', 'calculos-obra', (datos: CalculoObra[]) => this.calculosObra.set(datos));
      case 'analisis-planos':
        return this.cargarRecurso('analisis de planos', 'analisis-planos', (datos: AnalisisPlano[]) => this.analisisPlanos.set(datos));
    }
  }

  cargarPaginaObras(filtros: FiltrosListado = {}): void {
    this.cargarPagina('obras', filtros, this.obrasListado, this.paginaObras);
  }

  cargarPaginaGastos(filtros: FiltrosListado = {}): void {
    this.cargarPagina('gastos', filtros, this.gastosListado, this.paginaGastos);
  }

  cargarPaginaIngresos(filtros: FiltrosListado = {}): void {
    this.cargarPagina('ingresos', filtros, this.ingresosListado, this.paginaIngresos);
  }

  cargarPaginaPlanillas(filtros: FiltrosListado = {}): void {
    this.cargarPagina('planillas', filtros, this.planillasListado, this.paginaPlanillas);
  }

  cargarPaginaAnalisisPlanos(filtros: FiltrosListado = {}): void {
    this.cargarPagina('analisis-planos', filtros, this.analisisPlanosListado, this.paginaAnalisisPlanos);
  }

  cargarPaginaTrabajadores(filtros: FiltrosListado = {}): void {
    this.cargarPagina('trabajadores', filtros, this.trabajadoresListado, this.paginaTrabajadores);
  }

  obtenerMovimientosObra(obraId: number): Observable<MovimientosObra> {
    const params = new HttpParams()
      .set('paginar', '1')
      .set('obraId', String(obraId));
    return forkJoin({
      planillas: this.obtener<PaginaDatos<Planilla>>('planillas', params.set('porPagina', '5')),
      gastos: this.obtener<PaginaDatos<Gasto>>('gastos', params.set('porPagina', '6')),
      ingresos: this.obtener<PaginaDatos<Ingreso>>('ingresos', params.set('porPagina', '6')),
      adicionales: this.obtener<TrabajoAdicional[]>('trabajos-adicionales', new HttpParams().set('obraId', String(obraId))),
    }).pipe(map((resultado) => ({
      planillas: resultado.planillas.items,
      gastos: resultado.gastos.items,
      ingresos: resultado.ingresos.items,
      adicionales: resultado.adicionales,
      totales: {
        planillas: resultado.planillas.total,
        gastos: resultado.gastos.total,
        ingresos: resultado.ingresos.total,
        adicionales: resultado.adicionales.length,
      },
    })));
  }

  crearObra(datos: DatosObra): Observable<string> {
    return this.http.post<RespuestaApi<null>>(`${this.apiUrl}/obras`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarObra(id: number, datos: DatosObra): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/obras/${id}`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarClientesObra(id: number, datos: DatosClientesObra): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/obras/${id}/clientes`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarTrabajadoresObra(id: number, datos: DatosTrabajadoresObra): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/obras/${id}/trabajadores`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  cambiarEstadoObra(id: number, estado: Obra['estado']): Observable<string> {
    return this.http.patch<RespuestaApi<null>>(`${this.apiUrl}/obras/${id}/estado`, { estado }).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  crearTrabajoAdicional(datos: DatosTrabajoAdicional): Observable<string> {
    return this.http.post<RespuestaApi<null>>(`${this.apiUrl}/trabajos-adicionales`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarTrabajoAdicional(id: number, datos: DatosTrabajoAdicional): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/trabajos-adicionales/${id}`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  archivarTrabajoAdicional(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/trabajos-adicionales/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  simularCalculoObra(datos: Pick<DatosCalculoObra, 'tipo' | 'parametros'>): Observable<ResultadoCalculoObra> {
    return this.http.post<RespuestaApi<ResultadoCalculoObra>>(`${this.apiUrl}/calculos-obra/simular`, datos).pipe(
      map((respuesta) => respuesta.datos),
    );
  }

  crearCalculoObra(datos: DatosCalculoObra): Observable<string> {
    return this.http.post<RespuestaApi<null>>(`${this.apiUrl}/calculos-obra`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarCalculoObra(id: number, datos: DatosCalculoObra): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/calculos-obra/${id}`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  archivarCalculoObra(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/calculos-obra/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  crearAnalisisPlano(datos: FormData): Observable<AnalisisPlano> {
    return this.http.post<RespuestaApi<AnalisisPlano>>(`${this.apiUrl}/analisis-planos`, datos).pipe(
      map((respuesta) => respuesta.datos),
      tap((analisis) => this.actualizarAnalisisLocal(analisis)),
    );
  }

  reanalizarPlano(id: number): Observable<AnalisisPlano> {
    return this.http.post<RespuestaApi<AnalisisPlano>>(`${this.apiUrl}/analisis-planos/${id}/reanalizar`, {}).pipe(
      map((respuesta) => respuesta.datos),
      tap((analisis) => this.actualizarAnalisisLocal(analisis)),
    );
  }

  actualizarMetradosPlano(id: number, metrados: DatosMetradoPlano[]): Observable<AnalisisPlano> {
    return this.http.put<RespuestaApi<AnalisisPlano>>(`${this.apiUrl}/analisis-planos/${id}/metrados`, { metrados }).pipe(
      map((respuesta) => respuesta.datos),
      tap((analisis) => this.actualizarAnalisisLocal(analisis)),
    );
  }

  confirmarMetradosPlano(id: number): Observable<AnalisisPlano> {
    return this.http.post<RespuestaApi<AnalisisPlano>>(`${this.apiUrl}/analisis-planos/${id}/confirmar`, {}).pipe(
      map((respuesta) => respuesta.datos),
      tap((analisis) => this.actualizarAnalisisLocal(analisis)),
    );
  }

  generarPresupuestoPlano(id: number): Observable<AnalisisPlano> {
    return this.http.post<RespuestaApi<AnalisisPlano>>(`${this.apiUrl}/analisis-planos/${id}/presupuesto`, {}).pipe(
      map((respuesta) => respuesta.datos),
      tap((analisis) => this.actualizarAnalisisLocal(analisis)),
    );
  }

  actualizarPresupuestoPlano(id: number, datos: DatosPresupuestoPlano): Observable<AnalisisPlano> {
    return this.http.put<RespuestaApi<AnalisisPlano>>(`${this.apiUrl}/presupuestos-planos/${id}`, datos).pipe(
      map((respuesta) => respuesta.datos),
      tap((analisis) => this.actualizarAnalisisLocal(analisis)),
    );
  }

  obtenerArchivoPlano(id: number): Observable<Blob> {
    return this.http.get(`${this.apiUrl}/analisis-planos/${id}/archivo`, { responseType: 'blob' });
  }

  archivarAnalisisPlano(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/analisis-planos/${id}`).pipe(
      tap(() => this.analisisPlanos.update((actuales) => actuales.filter((analisis) => analisis.id !== id))),
      map((respuesta) => respuesta.mensaje),
    );
  }

  archivarObra(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/obras/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  crearTrabajador(datos: DatosTrabajador): Observable<string> {
    return this.http.post<RespuestaApi<null>>(`${this.apiUrl}/trabajadores`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarTrabajador(id: number, datos: DatosTrabajador): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/trabajadores/${id}`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  archivarTrabajador(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/trabajadores/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  cambiarEstadoTrabajador(id: number, estado: Trabajador['estado']): Observable<string> {
    return this.http.patch<RespuestaApi<null>>(`${this.apiUrl}/trabajadores/${id}/estado`, { estado }).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  crearCargo(datos: Omit<Cargo, 'id' | 'codigo'>): Observable<string> {
    return this.http.post<RespuestaApi<null>>(`${this.apiUrl}/cargos`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarCargo(id: number, datos: Omit<Cargo, 'id' | 'codigo'>): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/cargos/${id}`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  archivarCargo(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/cargos/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  crearCliente(datos: Omit<Cliente, 'id'>): Observable<string> {
    return this.http.post<RespuestaApi<null>>(`${this.apiUrl}/clientes`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarCliente(id: number, datos: Omit<Cliente, 'id'>): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/clientes/${id}`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  archivarCliente(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/clientes/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  crearCategoriaGasto(datos: Omit<CategoriaGasto, 'id'>): Observable<string> {
    return this.http.post<RespuestaApi<null>>(`${this.apiUrl}/categorias-gasto`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarCategoriaGasto(id: number, datos: Omit<CategoriaGasto, 'id'>): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/categorias-gasto/${id}`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  archivarCategoriaGasto(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/categorias-gasto/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  crearTipoIngreso(datos: Omit<TipoIngreso, 'id'>): Observable<string> {
    return this.http.post<RespuestaApi<null>>(`${this.apiUrl}/tipos-ingreso`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarTipoIngreso(id: number, datos: Omit<TipoIngreso, 'id'>): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/tipos-ingreso/${id}`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  archivarTipoIngreso(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/tipos-ingreso/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  registrarGasto(datos: DatosGasto): Observable<string> {
    return this.http.post<RespuestaApi<null>>(`${this.apiUrl}/gastos`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarGasto(id: number, datos: DatosGasto): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/gastos/${id}`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  eliminarGasto(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/gastos/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  cambiarEstadoGasto(id: number, estado: Gasto['estado']): Observable<string> {
    return this.http.patch<RespuestaApi<null>>(`${this.apiUrl}/gastos/${id}/estado`, { estado }).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  registrarIngreso(datos: DatosIngreso): Observable<string> {
    return this.http.post<RespuestaApi<null>>(`${this.apiUrl}/ingresos`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarIngreso(id: number, datos: DatosIngreso): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/ingresos/${id}`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  eliminarIngreso(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/ingresos/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  cambiarEstadoIngreso(id: number, estado: Ingreso['estado']): Observable<string> {
    return this.http.patch<RespuestaApi<null>>(`${this.apiUrl}/ingresos/${id}/estado`, { estado }).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  registrarPlanilla(datos: NuevaPlanilla): Observable<string> {
    return this.http.post<RespuestaApi<null>>(`${this.apiUrl}/planillas`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  actualizarPlanilla(id: number, datos: NuevaPlanilla): Observable<string> {
    return this.http.put<RespuestaApi<null>>(`${this.apiUrl}/planillas/${id}`, datos).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  obtenerPlanilla(id: number): Observable<PlanillaDetalle> {
    return this.obtener<PlanillaDetalle>(`planillas/${id}`);
  }

  obtenerPlanillasPorObra(obraId: number): Observable<Planilla[]> {
    return this.obtener<Planilla[]>('planillas', new HttpParams().set('obraId', String(obraId)));
  }

  cambiarEstadoPlanilla(id: number, estado: 'Pendiente' | 'Pagada'): Observable<string> {
    return this.http.patch<RespuestaApi<null>>(`${this.apiUrl}/planillas/${id}/estado`, { estado }).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  eliminarPlanilla(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/planillas/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  nombreObra(obraId: number | null): string {
    return this.obras().find((obra) => obra.id === obraId)?.nombre
      ?? this.archivo().find((registro) => registro.tipo === 'obras' && registro.id === obraId)?.nombre
      ?? 'Obra archivada';
  }

  restaurarArchivado(registro: RegistroArchivado): Observable<string> {
    return this.http.patch<RespuestaApi<null>>(
      `${this.apiUrl}/archivo/${registro.tipo}/${registro.id}/restaurar`,
      {},
    ).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  private cargarRecurso<T>(
    recurso: string,
    endpoint: string,
    actualizar: (datos: T) => void,
  ): Observable<ResultadoCarga> {
    return this.obtener<T>(endpoint).pipe(
      tap((datos) => actualizar(datos)),
      map(() => ({ recurso, correcto: true, noAutorizado: false })),
      catchError((error: HttpErrorResponse) => of({
        recurso,
        correcto: false,
        noAutorizado: error.status === 401,
      })),
    );
  }

  private cargarPagina<T>(
    recurso: string,
    filtros: FiltrosListado,
    destino: { set(valor: T[]): void },
    paginaDestino: { set(valor: PaginaDatos<T>): void },
  ): void {
    const normalizados = { ...filtros, pagina: filtros.pagina ?? 1, porPagina: filtros.porPagina ?? 10 };
    this.filtrosListados.set(recurso, normalizados);
    this.cargandoListado.set(true);
    this.obtener<PaginaDatos<T>>(recurso, this.parametrosListado(normalizados))
      .pipe(finalize(() => this.cargandoListado.set(false)))
      .subscribe({
        next: (pagina) => {
          destino.set(pagina.items);
          paginaDestino.set(pagina);
          this.error.set('');
        },
        error: (error: HttpErrorResponse) => {
          if (error.status !== 401) {
            this.error.set(`No se pudo actualizar ${recurso}. Se conservan los ultimos datos validos.`);
          }
        },
      });
  }

  private parametrosListado(filtros: FiltrosListado): HttpParams {
    let parametros = new HttpParams().set('paginar', '1');
    Object.entries(filtros).forEach(([clave, valor]) => {
      if (valor !== null && valor !== undefined && valor !== '' && valor !== 'todos') {
        parametros = parametros.set(clave, String(valor));
      }
    });
    return parametros;
  }

  private recargarListadoActual(): void {
    const acciones: Partial<Record<VistaDatos, () => void>> = {
      obras: () => this.cargarPaginaObras(this.filtrosListados.get('obras') ?? {}),
      gastos: () => this.cargarPaginaGastos(this.filtrosListados.get('gastos') ?? {}),
      ingresos: () => this.cargarPaginaIngresos(this.filtrosListados.get('ingresos') ?? {}),
      planillas: () => this.cargarPaginaPlanillas(this.filtrosListados.get('planillas') ?? {}),
      presupuestos: () => this.cargarPaginaAnalisisPlanos(this.filtrosListados.get('analisis-planos') ?? {}),
      trabajadores: () => this.cargarPaginaTrabajadores(this.filtrosListados.get('trabajadores') ?? {}),
    };
    acciones[this.ultimaVista]?.();
  }

  private actualizarAnalisisLocal(analisis: AnalisisPlano): void {
    this.analisisPlanos.update((actuales) => [
      analisis,
      ...actuales.filter((item) => item.id !== analisis.id),
    ]);
    this.analisisPlanosListado.update((actuales) => [
      analisis,
      ...actuales.filter((item) => item.id !== analisis.id),
    ]);
  }

  private obtener<T>(endpoint: string, params?: HttpParams): Observable<T> {
    return this.http
      .get<RespuestaApi<T>>(`${this.apiUrl}/${endpoint}`, { params })
      .pipe(map((respuesta) => {
        if (!respuesta.exito) {
          throw new Error(respuesta.mensaje);
        }
        return respuesta.datos;
      }));
  }
}

import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, forkJoin, map, of, tap } from 'rxjs';
import { API_URL } from '../configuracion/api.config';
import {
  AlertaSistema,
  Cargo,
  CategoriaGasto,
  Cliente,
  DatosClientesObra,
  DatosTrabajadoresObra,
  DatosGasto,
  DatosIngreso,
  DatosObra,
  DatosTrabajador,
  Gasto,
  Ingreso,
  NuevaPlanilla,
  Obra,
  Planilla,
  PlanillaDetalle,
  PuntoGrafico,
  Trabajador,
  TipoIngreso,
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
  | 'usuarios';

interface ResultadoCarga {
  recurso: string;
  correcto: boolean;
  noAutorizado: boolean;
}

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
  readonly cargando = signal(false);
  readonly error = signal('');

  private readonly resumenApi = signal<ResumenDashboard | null>(null);
  private ultimaVista: VistaDatos = 'dashboard';

  readonly resumen = computed(() => {
    const api = this.resumenApi();
    if (api) {
      return api;
    }

    const obras = this.obras();
    const presupuesto = obras.reduce((total, obra) => total + obra.presupuesto, 0);
    const ingresos = obras.reduce((total, obra) => total + obra.ingresos, 0);
    const gastos = obras.reduce((total, obra) => total + obra.gastos, 0);
    const ganancia = presupuesto + ingresos - gastos;
    const baseMargen = presupuesto + ingresos;
    const avance = obras.length
      ? obras.reduce((total, obra) => total + obra.avance, 0) / obras.length
      : 0;

    return {
      obrasActivas: obras.filter((obra) => obra.estado === 'en_ejecucion').length,
      obrasFinalizadas: obras.filter((obra) => obra.estado === 'finalizada').length,
      obrasRetrasadas: 0,
      presupuesto,
      ingresos,
      gastos,
      ganancia,
      margen: baseMargen ? (ganancia / baseMargen) * 100 : 0,
      trabajadoresActivos: this.trabajadores().filter((trabajador) => trabajador.estado === 'activo').length,
      avance,
    };
  });

  cargarDatos(): void {
    this.cargarVista(this.ultimaVista);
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
      dashboard: ['resumen', 'obras', 'trabajadores', 'gastos', 'ingresos', 'planillas', 'alertas', 'graficos'],
      obras: ['obras', 'clientes', 'planillas', 'gastos', 'ingresos'],
      trabajadores: ['trabajadores', 'cargos'],
      cargos: ['cargos'],
      clientes: ['clientes'],
      'obras-clientes': ['obras', 'clientes'],
      'obras-trabajadores': ['obras', 'trabajadores', 'cargos'],
      'categorias-gasto': ['categorias-gasto'],
      'tipos-ingreso': ['tipos-ingreso'],
      planillas: ['obras', 'planillas', 'trabajadores', 'cargos'],
      gastos: ['obras', 'gastos', 'categorias-gasto'],
      ingresos: ['obras', 'ingresos', 'clientes', 'tipos-ingreso'],
      reportes: ['obras', 'gastos', 'ingresos', 'planillas', 'categorias-gasto'],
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
    }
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

  eliminarObra(id: number): Observable<string> {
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

  eliminarTrabajador(id: number): Observable<string> {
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

  eliminarCargo(id: number): Observable<string> {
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

  eliminarCliente(id: number): Observable<string> {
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

  eliminarCategoriaGasto(id: number): Observable<string> {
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

  eliminarTipoIngreso(id: number): Observable<string> {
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
    return this.obras().find((obra) => obra.id === obraId)?.nombre ?? 'Sin obra';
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

  private obtener<T>(endpoint: string): Observable<T> {
    return this.http
      .get<RespuestaApi<T>>(`${this.apiUrl}/${endpoint}`)
      .pipe(map((respuesta) => {
        if (!respuesta.exito) {
          throw new Error(respuesta.mensaje);
        }
        return respuesta.datos;
      }));
  }
}

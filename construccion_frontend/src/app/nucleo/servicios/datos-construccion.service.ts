import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, forkJoin, map, of, tap } from 'rxjs';
import { API_URL } from '../configuracion/api.config';
import {
  AlertaSistema,
  Asistencia,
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
  Maquinaria,
  Material,
  NuevaPlanilla,
  Obra,
  Planilla,
  PlanillaDetalle,
  PuntoGrafico,
  Trabajador,
  TipoIngreso,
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
  stockBajo: number;
  avance: number;
}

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
  readonly materiales = signal<Material[]>([]);
  readonly gastos = signal<Gasto[]>([]);
  readonly ingresos = signal<Ingreso[]>([]);
  readonly maquinaria = signal<Maquinaria[]>([]);
  readonly alertas = signal<AlertaSistema[]>([]);
  readonly asistencias = signal<Asistencia[]>([]);
  readonly planillas = signal<Planilla[]>([]);
  readonly ingresosGastos = signal<PuntoGrafico[]>([]);
  readonly cargando = signal(false);
  readonly error = signal('');

  private readonly resumenApi = signal<ResumenDashboard | null>(null);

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
      stockBajo: this.materiales().filter((material) => material.stock <= material.stockMin).length,
      avance,
    };
  });

  cargarDatos(): void {
    this.cargando.set(true);

    forkJoin([
      this.cargarRecurso('resumen', 'dashboard/resumen', (datos: ResumenDashboard) => this.resumenApi.set(datos)),
      this.cargarRecurso('obras', 'obras', (datos: Obra[]) => this.obras.set(datos)),
      this.cargarRecurso('trabajadores', 'trabajadores', (datos: Trabajador[]) => this.trabajadores.set(datos)),
      this.cargarRecurso('cargos', 'cargos', (datos: Cargo[]) => this.cargos.set(datos)),
      this.cargarRecurso('clientes', 'clientes', (datos: Cliente[]) => this.clientes.set(datos)),
      this.cargarRecurso('categorías de gasto', 'categorias-gasto', (datos: CategoriaGasto[]) => this.categoriasGasto.set(datos)),
      this.cargarRecurso('tipos de ingreso', 'tipos-ingreso', (datos: TipoIngreso[]) => this.tiposIngreso.set(datos)),
      this.cargarRecurso('materiales', 'materiales', (datos: Material[]) => this.materiales.set(datos)),
      this.cargarRecurso('gastos', 'gastos', (datos: Gasto[]) => this.gastos.set(datos)),
      this.cargarRecurso('ingresos', 'ingresos', (datos: Ingreso[]) => this.ingresos.set(datos)),
      this.cargarRecurso('maquinarias', 'maquinarias', (datos: Maquinaria[]) => this.maquinaria.set(datos)),
      this.cargarRecurso('alertas', 'alertas', (datos: AlertaSistema[]) => this.alertas.set(datos)),
      this.cargarRecurso('asistencias', 'asistencias', (datos: Asistencia[]) => this.asistencias.set(datos)),
      this.cargarRecurso('planillas', 'planillas', (datos: Planilla[]) => this.planillas.set(datos)),
      this.cargarRecurso('gráficos', 'graficos/ingresos-gastos', (datos: PuntoGrafico[]) => this.ingresosGastos.set(datos)),
    ])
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

  crearCargo(datos: Omit<Cargo, 'id' | 'codigo'>): void {
    this.http.post<RespuestaApi<null>>(`${this.apiUrl}/cargos`, datos).subscribe(() => this.cargarDatos());
  }

  actualizarCargo(id: number, datos: Omit<Cargo, 'id' | 'codigo'>): void {
    this.http.put<RespuestaApi<null>>(`${this.apiUrl}/cargos/${id}`, datos).subscribe(() => this.cargarDatos());
  }

  eliminarCargo(id: number): void {
    this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/cargos/${id}`).subscribe(() => this.cargarDatos());
  }

  crearCliente(datos: Omit<Cliente, 'id'>): void {
    this.http.post<RespuestaApi<null>>(`${this.apiUrl}/clientes`, datos).subscribe(() => this.cargarDatos());
  }

  actualizarCliente(id: number, datos: Omit<Cliente, 'id'>): void {
    this.http.put<RespuestaApi<null>>(`${this.apiUrl}/clientes/${id}`, datos).subscribe(() => this.cargarDatos());
  }

  eliminarCliente(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/clientes/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  crearCategoriaGasto(datos: Omit<CategoriaGasto, 'id'>): void {
    this.http.post<RespuestaApi<null>>(`${this.apiUrl}/categorias-gasto`, datos).subscribe(() => this.cargarDatos());
  }

  actualizarCategoriaGasto(id: number, datos: Omit<CategoriaGasto, 'id'>): void {
    this.http.put<RespuestaApi<null>>(`${this.apiUrl}/categorias-gasto/${id}`, datos).subscribe(() => this.cargarDatos());
  }

  eliminarCategoriaGasto(id: number): Observable<string> {
    return this.http.delete<RespuestaApi<null>>(`${this.apiUrl}/categorias-gasto/${id}`).pipe(
      tap(() => this.cargarDatos()),
      map((respuesta) => respuesta.mensaje),
    );
  }

  crearTipoIngreso(datos: Omit<TipoIngreso, 'id'>): void {
    this.http.post<RespuestaApi<null>>(`${this.apiUrl}/tipos-ingreso`, datos).subscribe(() => this.cargarDatos());
  }

  actualizarTipoIngreso(id: number, datos: Omit<TipoIngreso, 'id'>): void {
    this.http.put<RespuestaApi<null>>(`${this.apiUrl}/tipos-ingreso/${id}`, datos).subscribe(() => this.cargarDatos());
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

  registrarCompra(materialId: number, cantidad: number, precioUnitario: number): void {
    this.http
      .post<RespuestaApi<null>>(`${this.apiUrl}/materiales/registrar-compra`, {
        materialId,
        cantidad,
        precioUnitario,
      })
      .subscribe(() => this.cargarDatos());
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

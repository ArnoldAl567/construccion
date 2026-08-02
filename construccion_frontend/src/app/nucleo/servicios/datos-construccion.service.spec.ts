import { HttpErrorResponse, provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { Observable } from 'rxjs';
import { DatosGasto, DatosIngreso, DatosObra, DatosTrabajador, Obra, Trabajador } from '../modelos/construccion.model';
import { DatosConstruccionService } from './datos-construccion.service';

describe('DatosConstruccionService', () => {
  let servicio: DatosConstruccionService;
  let http: HttpTestingController;

  const obraValida: Obra = {
    id: 91,
    codigo: 'OBR-REAL-091',
    nombre: 'Obra registrada en API',
    clientePrincipalId: 14,
    clienteIds: [14],
    clientes: [
      {
        id: 14,
        nombre: 'Cliente real',
        estado: 'activo',
        esPrincipal: true,
      },
    ],
    trabajadorIds: [],
    trabajadores: [],
    cliente: 'Cliente real',
    responsable: '',
    ubicacion: 'Lima',
    presupuesto: 120000,
    ingresos: 30000,
    gastos: 18000,
    avance: 25,
    estado: 'en_ejecucion',
    fechaInicio: '2026-01-05',
    fechaFin: '2026-09-30',
    imagen: '',
  };

  const trabajadorValido: Trabajador = {
    id: 72,
    nombres: 'Rosa',
    apellidos: 'Mendoza',
    dni: '12345678',
    cargoId: 2,
    cargo: 'OFICIAL',
    sueldo: 700,
    estado: 'activo',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        DatosConstruccionService,
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
      ],
    });

    servicio = TestBed.inject(DatosConstruccionService);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  it('conserva los datos validos cuando falla un recurso y permite reintentar', () => {
    servicio.cargarDatos();
    responderCarga({ obras: [obraValida] });

    expect(servicio.obras()).toEqual([obraValida]);
    expect(servicio.error()).toBe('');

    servicio.cargarDatos();
    responderCarga({ fallaObras: true, trabajadores: [trabajadorValido] });

    expect(servicio.obras()).toEqual([obraValida]);
    expect(servicio.trabajadores()).toEqual([trabajadorValido]);
    expect(servicio.error()).toContain('obras');
    expect(servicio.error()).toContain('últimos datos válidos');

    const obraActualizada = { ...obraValida, avance: 40 };
    servicio.cargarDatos();
    responderCarga({ obras: [obraActualizada], trabajadores: [trabajadorValido] });

    expect(servicio.obras()).toEqual([obraActualizada]);
    expect(servicio.error()).toBe('');
    expect(servicio.cargando()).toBeFalse();
  });

  it('carga unicamente los recursos necesarios para la pantalla actual', () => {
    servicio.cargarVista('trabajadores');

    const solicitudes = http.match((solicitud) => solicitud.method === 'GET');
    expect(solicitudes.length).toBe(2);
    expect(solicitudes.some((solicitud) => solicitud.request.url.endsWith('/trabajadores'))).toBeTrue();
    expect(solicitudes.some((solicitud) => solicitud.request.url.endsWith('/cargos'))).toBeTrue();

    solicitudes.forEach((solicitud) => solicitud.flush({
      exito: true,
      mensaje: 'Consulta correcta.',
      datos: [],
      errores: null,
    }));
  });

  it('espera la respuesta real en todas las operaciones principales de crear y editar', () => {
    const obra: DatosObra = {
      codigo: 'OBR-001',
      nombre: 'Obra principal',
      clientePrincipalId: 14,
      ubicacion: 'Lima',
      presupuesto: 100000,
      avance: 10,
      estado: 'en_ejecucion',
      fechaInicio: '2026-07-01',
      fechaFin: '2026-12-31',
    };
    const trabajador: DatosTrabajador = {
      nombres: 'Rosa',
      apellidos: 'Mendoza',
      dni: '12345678',
      cargoId: 2,
      estado: 'activo',
    };
    const gasto: DatosGasto = {
      obraId: 91,
      categoriaGastoId: 3,
      descripcion: 'Servicio de prueba',
      monto: 500,
      fecha: '2026-07-20',
      estado: 'pendiente',
    };
    const ingreso: DatosIngreso = {
      obraId: 91,
      clienteId: 14,
      tipoIngresoId: 1,
      monto: 1200,
      fecha: '2026-07-20',
      estado: 'pendiente',
    };

    comprobarOperacion(() => servicio.crearObra(obra), 'POST', '/obras');
    comprobarOperacion(() => servicio.actualizarObra(91, obra), 'PUT', '/obras/91');
    comprobarOperacion(
      () => servicio.actualizarClientesObra(91, { clienteIds: [14], clientePrincipalId: 14 }),
      'PUT',
      '/obras/91/clientes',
    );
    comprobarOperacion(() => servicio.crearTrabajador(trabajador), 'POST', '/trabajadores');
    comprobarOperacion(() => servicio.actualizarTrabajador(72, trabajador), 'PUT', '/trabajadores/72');
    comprobarOperacion(() => servicio.registrarGasto(gasto), 'POST', '/gastos');
    comprobarOperacion(() => servicio.actualizarGasto(10, gasto), 'PUT', '/gastos/10');
    comprobarOperacion(() => servicio.registrarIngreso(ingreso), 'POST', '/ingresos');
    comprobarOperacion(() => servicio.actualizarIngreso(11, ingreso), 'PUT', '/ingresos/11');
  });

  it('propaga los errores de validacion para mostrarlos debajo de los campos', () => {
    let errorRecibido: HttpErrorResponse | undefined;
    servicio.crearTrabajador({
      nombres: 'Rosa',
      apellidos: 'Mendoza',
      dni: '12345678',
      cargoId: 2,
      estado: 'activo',
    }).subscribe({
      error: (error: HttpErrorResponse) => {
        errorRecibido = error;
      },
    });

    const solicitud = http.expectOne((peticion) => peticion.method === 'POST' && peticion.url.endsWith('/trabajadores'));
    solicitud.flush(
      {
        message: 'The dni has already been taken.',
        errors: { dni: ['The dni has already been taken.'] },
      },
      { status: 422, statusText: 'Unprocessable Entity' },
    );

    expect(errorRecibido?.status).toBe(422);
    expect(errorRecibido?.error.errors.dni[0]).toContain('already been taken');
    expect(http.match((peticion) => peticion.method === 'GET').length).toBe(0);
  });

  function comprobarOperacion(
    operacion: () => Observable<string>,
    metodo: string,
    ruta: string,
  ): void {
    let mensaje: string | undefined;
    operacion().subscribe((respuesta) => {
      mensaje = respuesta;
    });

    const solicitud = http.expectOne((peticion) => peticion.method === metodo && peticion.url.endsWith(ruta));
    expect(mensaje).toBeUndefined();
    solicitud.flush({
      exito: true,
      mensaje: 'Operacion confirmada.',
      datos: null,
      errores: null,
    });
    responderCarga({});
    expect(mensaje).toBe('Operacion confirmada.');
  }

  function responderCarga(opciones: {
    obras?: Obra[];
    trabajadores?: Trabajador[];
    fallaObras?: boolean;
  }): void {
    const solicitudes = http.match((solicitud) => solicitud.method === 'GET');
    expect(solicitudes.length).toBe(8);

    solicitudes.forEach((solicitud) => {
      if (solicitud.request.url.endsWith('/obras') && opciones.fallaObras) {
        solicitud.flush(
          { exito: false, mensaje: 'Error al consultar obras.' },
          { status: 500, statusText: 'Internal Server Error' },
        );
        return;
      }

      let datos: unknown = [];
      if (solicitud.request.url.endsWith('/dashboard/resumen')) {
        datos = {
          obrasActivas: 0,
          obrasFinalizadas: 0,
          obrasRetrasadas: 0,
          presupuesto: 0,
          ingresos: 0,
          gastos: 0,
          ganancia: 0,
          margen: 0,
          trabajadoresActivos: 0,
          avance: 0,
        };
      } else if (solicitud.request.url.endsWith('/obras')) {
        datos = opciones.obras ?? [];
      } else if (solicitud.request.url.endsWith('/trabajadores')) {
        datos = opciones.trabajadores ?? [];
      }

      solicitud.flush({
        exito: true,
        mensaje: 'Consulta correcta.',
        datos,
        errores: null,
      });
    });
  }
});

import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { Cargo, CategoriaGasto, Cliente, DatosClientesObra, DatosGasto, DatosIngreso, DatosObra, DatosTrabajador, DatosTrabajadoresObra, EstadoObra, Gasto, Ingreso, Obra, Planilla, PlanillaDetalle, TipoIngreso, Trabajador } from '../../nucleo/modelos/construccion.model';
import { AutenticacionService } from '../../nucleo/servicios/autenticacion.service';
import { DatosConstruccionService, VistaDatos } from '../../nucleo/servicios/datos-construccion.service';
import { PlanillaPdfSemana, PlanillasPdfService } from '../../nucleo/servicios/planillas-pdf.service';
import { TemaService } from '../../nucleo/servicios/tema.service';
import { DashboardComponent } from '../dashboard/dashboard';
import { GastosComponent } from '../gastos/gastos';
import { IngresosComponent } from '../ingresos/ingresos';
import { ObrasComponent } from '../obras/obras';
import { PlanillasComponent } from '../planillas/planillas';
import { ReportesComponent } from '../reportes/reportes';
import { TrabajadoresComponent } from '../trabajadores/trabajadores';

type Vista =
  | 'dashboard'
  | 'obras'
  | 'mantenedor'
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
  | 'configuracion'
  | 'portal-trabajador'
  | 'portal-cliente';

type VistaMantenedor = 'trabajadores' | 'cargos' | 'clientes' | 'obras-clientes' | 'obras-trabajadores' | 'categorias-gasto' | 'tipos-ingreso';
type ModalActivo = 'obra' | 'clientes-obra' | 'trabajadores-obra' | 'eliminar-obra' | 'confirmar-eliminar' | 'trabajador' | 'cargo' | 'cliente' | 'categoria-gasto' | 'tipo-ingreso' | 'planilla' | 'planilla-detalle' | 'gasto' | 'ingreso';
type FormularioPrincipal = 'obra' | 'trabajador' | 'cargo' | 'cliente' | 'categoria-gasto' | 'tipo-ingreso' | 'gasto' | 'ingreso';

interface ResumenEliminacionObra {
  planillasCantidad: number;
  planillasTotal: number;
  gastosCantidad: number;
  gastosTotal: number;
  ingresosCantidad: number;
  ingresosTotal: number;
  otrosRegistros: number;
  totalRegistros: number;
  puedeEliminar: boolean;
}

interface ConfirmacionEliminacion {
  titulo: string;
  elemento: string;
  detalle?: string;
  advertencia: string;
  confirmarTexto: string;
  accion?: () => void;
  soloInformativo?: boolean;
}

const ICONOS: Record<string, string> = {
  helmet:
    '<svg viewBox="0 0 24 24"><path d="M4 15h16"/><path d="M5 15a7 7 0 0 1 14 0"/><path d="M8 15V9"/><path d="M16 15V9"/><path d="M3 18h18"/></svg>',
  grid:
    '<svg viewBox="0 0 24 24"><rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/></svg>',
  obra:
    '<svg viewBox="0 0 24 24"><path d="M4 20h16"/><path d="M6 20V8l6-4 6 4v12"/><path d="M9 20v-6h6v6"/><path d="M9 10h.01"/><path d="M15 10h.01"/></svg>',
  user:
    '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H7a4 4 0 0 0-4 4v2"/><circle cx="9.5" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  check:
    '<svg viewBox="0 0 24 24"><path d="M9 11l2 2 4-4"/><path d="M6 3h12v18H6z"/><path d="M9 3v2h6V3"/></svg>',
  doc:
    '<svg viewBox="0 0 24 24"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/><path d="M8 13h8"/><path d="M8 17h6"/></svg>',
  box:
    '<svg viewBox="0 0 24 24"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>',
  store:
    '<svg viewBox="0 0 24 24"><path d="M3 21h18"/><path d="M5 21V9l7-4 7 4v12"/><path d="M8 21v-7h8v7"/><path d="M8 11h8"/></svg>',
  down:
    '<svg viewBox="0 0 24 24"><path d="M3 7l6 6 4-4 8 8"/><path d="M17 17h4v-4"/></svg>',
  up:
    '<svg viewBox="0 0 24 24"><path d="M3 17l6-6 4 4 8-8"/><path d="M17 7h4v4"/></svg>',
  calc:
    '<svg viewBox="0 0 24 24"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 7h8"/><path d="M8 11h.01"/><path d="M12 11h.01"/><path d="M16 11h.01"/><path d="M8 15h.01"/><path d="M12 15h.01"/><path d="M16 15h.01"/></svg>',
  chart:
    '<svg viewBox="0 0 24 24"><path d="M4 19V5"/><path d="M4 19h16"/><path d="M8 17V9"/><path d="M12 17V7"/><path d="M16 17v-5"/></svg>',
  tool:
    '<svg viewBox="0 0 24 24"><path d="M14.7 6.3a4 4 0 0 0-5 5L4 17v3h3l5.7-5.7a4 4 0 0 0 5-5l-2.4 2.4-3-3 2.4-2.4z"/></svg>',
  folder:
    '<svg viewBox="0 0 24 24"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
  pie:
    '<svg viewBox="0 0 24 24"><path d="M21 12A9 9 0 1 1 12 3v9z"/><path d="M12 3a9 9 0 0 1 9 9h-9z"/></svg>',
  nodes:
    '<svg viewBox="0 0 24 24"><circle cx="6" cy="6" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M8 7l3 8"/><path d="M16 7l-3 8"/></svg>',
  gear:
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1-2 3-.2-.1a1.7 1.7 0 0 0-2 .2 1.7 1.7 0 0 0-.8 1.6V22h-3.6v-.3a1.7 1.7 0 0 0-1.1-1.6 1.7 1.7 0 0 0-1.8.2l-.2.1-2-3 .1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.4-1.1H5v-3.6h.3a1.7 1.7 0 0 0 1.4-1.1 1.7 1.7 0 0 0-.3-1.9l-.1-.1 2-3 .2.1a1.7 1.7 0 0 0 2-.2A1.7 1.7 0 0 0 11.2 3V2h3.6v1a1.7 1.7 0 0 0 1.1 1.6 1.7 1.7 0 0 0 1.8-.2l.2-.1 2 3-.1.1a1.7 1.7 0 0 0-.3 1.9 1.7 1.7 0 0 0 1.4 1.1h.3v3.6h-.3a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  'x-circle':
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="m15 9-6 6"/><path d="m9 9 6 6"/></svg>',
  'alert-triangle':
    '<svg viewBox="0 0 24 24"><path d="m21.7 18-8-14a2 2 0 0 0-3.4 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.7-3z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>',
  clock:
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>',
  info:
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/></svg>',
  eye:
    '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
  edit:
    '<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4z"/></svg>',
  trash:
    '<svg viewBox="0 0 24 24"><path d="M3 6h18"/><path d="M8 6V4h8v2"/><path d="M19 6l-1 15H6L5 6"/><path d="M10 11v5"/><path d="M14 11v5"/></svg>',
  globe:
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a14 14 0 0 1 0 18"/><path d="M12 3a14 14 0 0 0 0 18"/></svg>',
  sun:
    '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>',
  moon:
    '<svg viewBox="0 0 24 24"><path d="M20.5 14.5A8 8 0 0 1 9.5 3.5 8.5 8.5 0 1 0 20.5 14.5z"/></svg>',
  bell:
    '<svg viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9"/><path d="M10 21h4"/></svg>',
  logout:
    '<svg viewBox="0 0 24 24"><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/><path d="M15 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4"/></svg>',
  menu:
    '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
  x:
    '<svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg>',
  mail:
    '<svg viewBox="0 0 24 24"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
  lock:
    '<svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="10" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/></svg>',
};

@Component({
  selector: 'app-panel',
  imports: [CommonModule, ReactiveFormsModule, DashboardComponent, ObrasComponent, TrabajadoresComponent, PlanillasComponent, GastosComponent, IngresosComponent, ReportesComponent],
  templateUrl: './panel.html',
})
export class PanelComponent {
  private readonly fb = inject(FormBuilder);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly auth = inject(AutenticacionService);
  private readonly tema = inject(TemaService);
  private readonly planillasPdf = inject(PlanillasPdfService);
  readonly datos = inject(DatosConstruccionService);

  readonly temaOscuro = this.tema.oscuro;
  readonly usuarioSesion = this.auth.usuario;
  readonly menuUsuarioAbierto = signal(false);
  readonly menuContraido = signal(false);
  readonly menuMovilAbierto = signal(false);
  readonly vista = signal<Vista>('dashboard');
  readonly vistaDetalleObra = signal(false);
  readonly modalActivo = signal<ModalActivo | null>(null);
  readonly confirmacionEliminar = signal<ConfirmacionEliminacion | null>(null);
  readonly mensaje = signal('');
  readonly formularioEnviando = signal<FormularioPrincipal | null>(null);
  readonly errorFormularioApi = signal('');
  readonly busqueda = signal('');
  readonly obraEditandoId = signal<number | null>(null);
  readonly obraClientesEditandoId = signal<number | null>(null);
  readonly clienteIdsObra = signal<number[]>([]);
  readonly clientePrincipalObraId = signal<number | null>(null);
  readonly asignacionClientesEnviando = signal(false);
  readonly errorAsignacionClientes = signal('');
  readonly obraTrabajadoresEditandoId = signal<number | null>(null);
  readonly trabajadorIdsObra = signal<number[]>([]);
  readonly asignacionTrabajadoresEnviando = signal(false);
  readonly errorAsignacionTrabajadores = signal('');
  readonly obraEliminandoId = signal<number | null>(null);
  readonly obraDetalleId = signal<number | null>(null);
  readonly trabajadorEditandoId = signal<number | null>(null);
  readonly mantenedorTab = signal<VistaMantenedor>('trabajadores');
  readonly mantenedorMenuAbierto = signal(false);
  readonly gastosMantenedorAbierto = signal(false);
  readonly ingresosMantenedorAbierto = signal(false);
  readonly cargoEditandoId = signal<number | null>(null);
  readonly clienteEditandoId = signal<number | null>(null);
  readonly categoriaGastoEditandoId = signal<number | null>(null);
  readonly tipoIngresoEditandoId = signal<number | null>(null);
  readonly diasPlanilla = signal<Record<number, number>>({});
  readonly horasExtrasPlanilla = signal<Record<number, number>>({});
  readonly planillaRangoVersion = signal(0);
  readonly errorPeriodoPlanilla = signal('');
  readonly planillaDetalle = signal<PlanillaDetalle | null>(null);
  readonly planillaEditandoId = signal<number | null>(null);
  readonly obraPlanillasSeleccionadaId = signal<number | null>(null);
  readonly modoVistaPlanillas = signal<'resumen' | 'detalle'>('resumen');
  readonly detallesPlanillasVista = signal<Record<number, PlanillaDetalle>>({});
  readonly cargandoDetallesPlanillas = signal(false);
  readonly errorDetallesPlanillas = signal(false);
  readonly obraGastosSeleccionadaId = signal<number | null>(null);
  readonly gastoEditandoId = signal<number | null>(null);
  readonly obraIngresosSeleccionadaId = signal<number | null>(null);
  readonly ingresoEditandoId = signal<number | null>(null);
  readonly limiteDiasPlanilla = 8;
  readonly diasBasePlanilla = 6;

  readonly tiposIngreso = computed(() => this.datos.tiposIngreso().filter((tipo) => tipo.estado === 'activo'));
  readonly clientesActivos = computed(() => this.datos.clientes().filter((cliente) => cliente.estado === 'activo'));
  readonly cargosFormularioTrabajador = computed(() => this.datos.cargos());
  readonly categoriasFormularioGasto = computed(() => this.datos.categoriasGasto());
  readonly clientesFormularioObra = computed(() => this.datos.clientes());
  readonly tiposFormularioIngreso = computed(() => this.datos.tiposIngreso());
  readonly obraClientesEditando = computed(() =>
    this.datos.obras().find((obra) => obra.id === this.obraClientesEditandoId()) ?? null,
  );
  readonly obraTrabajadoresEditando = computed(() =>
    this.datos.obras().find((obra) => obra.id === this.obraTrabajadoresEditandoId()) ?? null,
  );

  readonly menu: { vista: Vista; icono: string; etiqueta: string }[] = [
    { vista: 'dashboard', icono: 'grid', etiqueta: 'Dashboard' },
    { vista: 'obras', icono: 'helmet', etiqueta: 'Obras' },
    { vista: 'mantenedor', icono: 'nodes', etiqueta: 'Mantenedor' },
    { vista: 'planillas', icono: 'doc', etiqueta: 'Planillas' },
    { vista: 'gastos', icono: 'down', etiqueta: 'Gastos' },
    { vista: 'ingresos', icono: 'up', etiqueta: 'Ingresos' },
    { vista: 'reportes', icono: 'doc', etiqueta: 'Reportes' },
    { vista: 'usuarios', icono: 'nodes', etiqueta: 'Usuarios y roles' },
    { vista: 'configuracion', icono: 'gear', etiqueta: 'Configuración' },
  ];

  readonly obraForm = this.fb.nonNullable.group({
    codigo: ['', Validators.required],
    nombre: ['', Validators.required],
    clientePrincipalId: [null as number | null],
    ubicacion: ['', Validators.required],
    presupuesto: [null as number | null, [Validators.required, Validators.min(0)]],
    avance: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    estado: ['en_ejecucion' as EstadoObra, Validators.required],
    fechaInicio: ['', Validators.required],
    fechaFin: ['', Validators.required],
  });

  readonly trabajadorForm = this.fb.nonNullable.group({
    nombres: ['', Validators.required],
    apellidos: ['', Validators.required],
    dni: ['', [Validators.required, Validators.pattern(/^\d{8}$/)]],
    cargoId: [null as number | null, Validators.required],
    estado: ['activo' as Trabajador['estado'], Validators.required],
  });

  readonly cargoForm = this.fb.nonNullable.group({
    nombre: ['', Validators.required],
    sueldo: [null as number | null, [Validators.required, Validators.min(0)]],
    estado: ['activo' as Cargo['estado'], Validators.required],
  });

  readonly clienteForm = this.fb.nonNullable.group({
    nombres: ['', Validators.required],
    apellidos: ['', Validators.required],
    telefono: ['', Validators.required],
    direccion: [''],
    estado: ['activo' as Cliente['estado'], Validators.required],
  });

  readonly categoriaGastoForm = this.fb.nonNullable.group({
    nombre: ['', Validators.required],
    estado: ['activo' as CategoriaGasto['estado'], Validators.required],
  });

  readonly tipoIngresoForm = this.fb.nonNullable.group({
    nombre: ['', Validators.required],
    estado: ['activo' as TipoIngreso['estado'], Validators.required],
  });

  readonly planillaForm = this.fb.nonNullable.group({
    obraId: [1, Validators.required],
    fechaInicio: ['', Validators.required],
    fechaFin: ['', Validators.required],
  });

  readonly gastoForm = this.fb.nonNullable.group({
    obraId: [null as number | null, Validators.required],
    categoriaGastoId: [null as number | null, Validators.required],
    descripcion: ['', Validators.required],
    monto: [null as number | null, [Validators.required, Validators.min(0.01)]],
    fecha: ['', Validators.required],
    estado: ['pendiente' as Gasto['estado'], Validators.required],
  });

  readonly ingresoForm = this.fb.nonNullable.group({
    obraId: [null as number | null, Validators.required],
    clienteId: [null as number | null, Validators.required],
    tipoIngresoId: [null as number | null, Validators.required],
    monto: [null as number | null, [Validators.required, Validators.min(0.01)]],
    fecha: ['', Validators.required],
    estado: ['pendiente' as Ingreso['estado'], Validators.required],
  });

  readonly etiquetasObraForm: Record<string, string> = {
    codigo: 'Codigo',
    nombre: 'Nombre',
    clientePrincipalId: 'Cliente principal',
    ubicacion: 'Ubicacion',
    presupuesto: 'Presupuesto',
    avance: 'Avance',
    fechaInicio: 'Inicio',
    fechaFin: 'Fin estimado',
  };

  readonly etiquetasTrabajadorForm: Record<string, string> = {
    nombres: 'Nombres',
    apellidos: 'Apellidos',
    dni: 'DNI',
    cargoId: 'Cargo',
  };

  readonly etiquetasCargoForm: Record<string, string> = {
    nombre: 'Nombre del cargo',
    sueldo: 'Sueldo',
  };

  readonly etiquetasClienteForm: Record<string, string> = {
    nombres: 'Nombres',
    apellidos: 'Apellidos',
    telefono: 'Telefono',
  };

  readonly etiquetasCategoriaGastoForm: Record<string, string> = {
    nombre: 'Nombre',
  };

  readonly etiquetasTipoIngresoForm: Record<string, string> = {
    nombre: 'Nombre',
  };

  readonly etiquetasPlanillaForm: Record<string, string> = {
    obraId: 'Obra',
    fechaInicio: 'Fecha de inicio',
    fechaFin: 'Fecha fin',
  };

  readonly etiquetasGastoForm: Record<string, string> = {
    descripcion: 'Descripcion',
    obraId: 'Obra',
    categoriaGastoId: 'Categoria',
    monto: 'Monto',
    fecha: 'Fecha',
  };

  readonly etiquetasIngresoForm: Record<string, string> = {
    obraId: 'Obra',
    clienteId: 'Cliente',
    tipoIngresoId: 'Tipo',
    monto: 'Monto',
    fecha: 'Fecha',
  };

  readonly obraPlanillasSeleccionada = computed(() => {
    const obras = this.datos.obras();
    const seleccionadaId = this.obraPlanillasSeleccionadaId();
    if (!obras.length || seleccionadaId === null) {
      return null;
    }
    return obras.find((obra) => obra.id === seleccionadaId) ?? null;
  });
  readonly planillasFiltradas = computed(() => {
    const obra = this.obraPlanillasSeleccionada();
    if (!obra) {
      return this.datos.planillas();
    }
    return this.datos.planillas().filter((planilla) => planilla.obraId === obra.id);
  });
  readonly planillasResumen = computed(() => {
    const planillas = this.planillasFiltradas();
    return {
      total: planillas.length,
      pendientes: planillas.filter((planilla) => planilla.estado.toLowerCase() === 'pendiente').length,
      aprobadas: planillas.filter((planilla) => this.estadoPlanillaPagada(planilla)).length,
      monto: planillas.reduce((total, planilla) => total + planilla.total, 0),
    };
  });
  readonly trabajadoresPlanilla = computed(() => {
    this.planillaRangoVersion();
    const obraId = Number(this.planillaForm.controls.obraId.value);
    const trabajadorIds = this.datos.obras().find((obra) => obra.id === obraId)?.trabajadorIds ?? [];

    return this.datos.trabajadores().filter(
      (trabajador) => trabajador.estado === 'activo' && trabajadorIds.includes(trabajador.id),
    );
  });
  readonly diasMaximosPlanilla = computed(() => {
    this.planillaRangoVersion();
    const { fechaInicio, fechaFin } = this.planillaForm.getRawValue();
    return this.diasEntreFechas(fechaInicio, fechaFin);
  });
  readonly advertenciaPeriodoPlanilla = computed(() => {
    this.planillaRangoVersion();
    const errorServidor = this.errorPeriodoPlanilla();
    if (errorServidor) {
      return errorServidor;
    }

    const { obraId, fechaInicio, fechaFin } = this.planillaForm.getRawValue();
    if (!obraId || !fechaInicio || !fechaFin || fechaFin < fechaInicio) {
      return '';
    }

    const planillaEditandoId = this.planillaEditandoId();
    const conflicto = this.datos.planillas().find((planilla) => {
      const inicioExistente = (planilla.fechaInicio ?? '').slice(0, 10);
      const finExistente = (planilla.fechaFin ?? '').slice(0, 10);
      return planilla.obraId === Number(obraId)
        && planilla.id !== planillaEditandoId
        && inicioExistente !== ''
        && finExistente !== ''
        && inicioExistente <= fechaFin
        && finExistente >= fechaInicio;
    });

    return conflicto
      ? `El rango seleccionado ya fue utilizado en ${conflicto.periodo}. Selecciona otras fechas.`
      : '';
  });
  readonly totalPlanillaPreview = computed(() =>
    this.trabajadoresPlanilla().reduce((total, trabajador) => {
      const dias = this.diasPlanilla()[trabajador.id] ?? 0;
      const horasExtras = this.horasExtrasPlanilla()[trabajador.id] ?? 0;
      return total + this.subtotalPlanillaTrabajador(trabajador, dias, horasExtras);
    }, 0),
  );
  readonly trabajadoresIncluidosPlanilla = computed(() =>
    this.trabajadoresPlanilla().filter((trabajador) => (this.diasPlanilla()[trabajador.id] ?? 0) > 0 || (this.horasExtrasPlanilla()[trabajador.id] ?? 0) > 0).length,
  );
  readonly obraEliminando = computed(() => {
    const id = this.obraEliminandoId();
    return id ? this.datos.obras().find((obra) => obra.id === id) ?? null : null;
  });
  readonly resumenEliminacionObra = computed<ResumenEliminacionObra>(() => {
    const obra = this.obraEliminando();
    if (!obra) {
      return {
        planillasCantidad: 0,
        planillasTotal: 0,
        gastosCantidad: 0,
        gastosTotal: 0,
        ingresosCantidad: 0,
        ingresosTotal: 0,
        otrosRegistros: 0,
        totalRegistros: 0,
        puedeEliminar: false,
      };
    }

    const planillas = this.datos.planillas().filter((planilla) => planilla.obraId === obra.id);
    const gastos = this.datos.gastos().filter((gasto) => gasto.obraId === obra.id);
    const ingresos = this.datos.ingresos().filter((ingreso) => ingreso.obraId === obra.id);
    const sumar = <T extends { monto?: number; total?: number }>(items: T[]) =>
      items.reduce((total, item) => total + Number(item.monto ?? item.total ?? 0), 0);
    const totalRegistros = planillas.length + gastos.length + ingresos.length;

    return {
      planillasCantidad: planillas.length,
      planillasTotal: sumar(planillas),
      gastosCantidad: gastos.length,
      gastosTotal: sumar(gastos),
      ingresosCantidad: ingresos.length,
      ingresosTotal: sumar(ingresos),
      otrosRegistros: 0,
      totalRegistros,
      puedeEliminar: totalRegistros === 0,
    };
  });

  constructor() {
    this.route.data.subscribe((data) => {
      const vistaRuta = data['vista'] as Vista | undefined;
      if (vistaRuta) {
        this.vista.set(vistaRuta);
        this.vistaDetalleObra.set(false);
        this.obraDetalleId.set(null);
        this.busqueda.set('');
        if (this.esVistaMantenedor(vistaRuta)) {
          this.mantenedorMenuAbierto.set(true);
          this.mantenedorTab.set(vistaRuta);
          this.gastosMantenedorAbierto.set(vistaRuta === 'categorias-gasto');
          this.ingresosMantenedorAbierto.set(vistaRuta === 'tipos-ingreso');
        }
        this.datos.cargarVista(vistaRuta as VistaDatos);
      }
    });
  }

  cerrarSesion(): void {
    this.menuUsuarioAbierto.set(false);
    this.auth.cerrarSesion();
    this.vista.set('dashboard');
    this.vistaDetalleObra.set(false);
    this.obraDetalleId.set(null);
    this.router.navigate(['/login']);
  }

  navegar(vista: Vista): void {
    this.menuUsuarioAbierto.set(false);
    this.vista.set(vista);
    this.vistaDetalleObra.set(false);
    this.obraDetalleId.set(null);
    this.busqueda.set('');
    if (this.esVistaMantenedor(vista)) {
      this.mantenedorMenuAbierto.set(true);
      this.mantenedorTab.set(vista);
      if (vista === 'categorias-gasto') {
        this.gastosMantenedorAbierto.set(true);
        this.ingresosMantenedorAbierto.set(false);
      } else if (vista === 'tipos-ingreso') {
        this.ingresosMantenedorAbierto.set(true);
        this.gastosMantenedorAbierto.set(false);
      }
    }
    this.menuMovilAbierto.set(false);
    this.router.navigate([this.rutaParaVista(vista)]);
  }

  alternarGrupoMantenedor(grupo: 'gastos' | 'ingresos'): void {
    if (grupo === 'gastos') {
      const abrir = !this.gastosMantenedorAbierto();
      this.gastosMantenedorAbierto.set(abrir);
      this.ingresosMantenedorAbierto.set(false);
      return;
    }

    const abrir = !this.ingresosMantenedorAbierto();
    this.ingresosMantenedorAbierto.set(abrir);
    this.gastosMantenedorAbierto.set(false);
  }

  alternarTema(): void {
    this.tema.alternar();
  }

  private rutaParaVista(vista: Vista): string {
    const rutas: Partial<Record<Vista, string>> = {
      dashboard: '/dashboard',
      obras: '/obras',
      mantenedor: '/mantenedor/trabajadores',
      trabajadores: '/mantenedor/trabajadores',
      cargos: '/mantenedor/cargos',
      clientes: '/mantenedor/clientes',
      'obras-clientes': '/mantenedor/obras-clientes',
      'obras-trabajadores': '/mantenedor/obras-trabajadores',
      'categorias-gasto': '/mantenedor/categorias-gasto',
      'tipos-ingreso': '/mantenedor/tipos-ingreso',
      planillas: '/planillas',
      gastos: '/gastos',
      ingresos: '/ingresos',
      reportes: '/reportes',
      usuarios: '/usuarios',
      configuracion: '/configuracion',
    };
    return rutas[vista] ?? '/dashboard';
  }

  abrirModal(tipo: Exclude<ModalActivo, 'eliminar-obra' | 'confirmar-eliminar' | 'planilla-detalle'>): void {
    this.errorFormularioApi.set('');
    if (tipo === 'trabajador') {
      this.prepararNuevoTrabajador();
    }
    if (tipo === 'obra') {
      this.prepararNuevaObra();
    }
    if (tipo === 'cargo') {
      this.prepararNuevoCargo();
    }
    if (tipo === 'cliente') {
      this.prepararNuevoCliente();
    }
    if (tipo === 'categoria-gasto') {
      this.prepararNuevaCategoriaGasto();
    }
    if (tipo === 'tipo-ingreso') {
      this.prepararNuevoTipoIngreso();
    }
    if (tipo === 'planilla') {
      this.prepararNuevaPlanilla();
    }
    if (tipo === 'gasto') {
      this.prepararNuevoGasto();
    }
    if (tipo === 'ingreso') {
      this.prepararNuevoIngreso();
    }
    this.modalActivo.set(tipo);
  }

  cerrarModal(): void {
    this.modalActivo.set(null);
    this.confirmacionEliminar.set(null);
    this.errorFormularioApi.set('');
    this.obraEditandoId.set(null);
    this.obraClientesEditandoId.set(null);
    this.clienteIdsObra.set([]);
    this.clientePrincipalObraId.set(null);
    this.errorAsignacionClientes.set('');
    this.obraTrabajadoresEditandoId.set(null);
    this.trabajadorIdsObra.set([]);
    this.errorAsignacionTrabajadores.set('');
    this.obraEliminandoId.set(null);
    this.trabajadorEditandoId.set(null);
    this.cargoEditandoId.set(null);
    this.clienteEditandoId.set(null);
    this.categoriaGastoEditandoId.set(null);
    this.tipoIngresoEditandoId.set(null);
    this.planillaEditandoId.set(null);
    this.errorPeriodoPlanilla.set('');
    this.gastoEditandoId.set(null);
    this.ingresoEditandoId.set(null);
  }

  confirmarEliminacion(): void {
    const confirmacion = this.confirmacionEliminar();
    if (!confirmacion?.accion) {
      this.cerrarModal();
      return;
    }
    confirmacion.accion();
  }

  private abrirConfirmacionEliminar(
    configuracion: Omit<ConfirmacionEliminacion, 'confirmarTexto'> & { confirmarTexto?: string },
  ): void {
    this.confirmacionEliminar.set({
      ...configuracion,
      confirmarTexto: configuracion.confirmarTexto ?? 'Eliminar',
    });
    this.modalActivo.set('confirmar-eliminar');
  }

  guardarObra(): void {
    if (this.formularioEnviando()) {
      return;
    }
    this.prepararValidacionApi(this.obraForm);
    if (!this.validarFormulario(this.obraForm, '')) {
      return;
    }
    const formulario = this.obraForm.getRawValue();
    if (formulario.fechaFin < formulario.fechaInicio) {
      this.establecerErrorCampo(this.obraForm, 'fechaFin', 'La fecha fin debe ser igual o posterior a la fecha de inicio.');
      return;
    }
    const datos: DatosObra = {
      codigo: formulario.codigo.trim(),
      nombre: formulario.nombre.trim(),
      clientePrincipalId: formulario.clientePrincipalId === null
        ? null
        : Number(formulario.clientePrincipalId),
      ubicacion: formulario.ubicacion.trim(),
      presupuesto: Number(formulario.presupuesto),
      avance: Number(formulario.avance),
      estado: formulario.estado,
      fechaInicio: formulario.fechaInicio,
      fechaFin: formulario.fechaFin,
    };
    const obraId = this.obraEditandoId();
    const solicitud = obraId
      ? this.datos.actualizarObra(obraId, datos)
      : this.datos.crearObra(datos);

    this.formularioEnviando.set('obra');
    solicitud.pipe(
      finalize(() => this.formularioEnviando.set(null)),
    ).subscribe({
      next: (mensaje) => {
        this.cerrarModal();
        this.vista.set('obras');
        this.mostrarMensaje(mensaje || (obraId ? 'Obra actualizada correctamente.' : 'Obra creada correctamente.'));
      },
      error: (error) => this.aplicarErroresApiFormulario(
        this.obraForm,
        error,
        obraId ? 'No se pudo actualizar la obra.' : 'No se pudo crear la obra.',
      ),
    });
  }

  verObra(obra: Obra): void {
    this.menuUsuarioAbierto.set(false);
    this.menuMovilAbierto.set(false);
    this.router.navigate(['/obras']).then(() => {
      this.vista.set('obras');
      this.vistaDetalleObra.set(true);
      this.obraDetalleId.set(obra.id);
    });
  }

  volverListadoObras(): void {
    this.vistaDetalleObra.set(false);
    this.obraDetalleId.set(null);
  }

  prepararNuevaObra(): void {
    this.obraEditandoId.set(null);
    this.obraForm.reset({
      codigo: '', nombre: '', clientePrincipalId: null, ubicacion: '', presupuesto: null,
      avance: 0, estado: 'en_ejecucion', fechaInicio: '', fechaFin: '',
    });
  }

  editarObra(obra: Obra): void {
    this.obraEditandoId.set(obra.id);
    this.obraForm.reset({
      codigo: obra.codigo,
      nombre: obra.nombre,
      clientePrincipalId: obra.clientePrincipalId,
      ubicacion: obra.ubicacion,
      presupuesto: obra.presupuesto,
      avance: obra.avance,
      estado: obra.estado,
      fechaInicio: obra.fechaInicio,
      fechaFin: obra.fechaFin,
    });
    this.modalActivo.set('obra');
  }

  eliminarObra(obra: Obra): void {
    this.obraEliminandoId.set(obra.id);
    this.modalActivo.set('eliminar-obra');
  }

  confirmarEliminarObra(): void {
    const obra = this.obraEliminando();
    const resumen = this.resumenEliminacionObra();
    if (!obra) {
      this.cerrarModal();
      return;
    }
    if (!resumen.puedeEliminar) {
      this.mostrarMensaje('No se puede eliminar una obra con historial. Cambiala a Finalizada para conservar sus registros.');
      return;
    }
    this.datos.eliminarObra(obra.id).subscribe({
      next: (mensaje) => {
        this.cerrarModal();
        this.mostrarMensaje(mensaje);
      },
      error: (error: { error?: { mensaje?: string } }) => {
        this.mostrarMensaje(error.error?.mensaje ?? 'No se pudo eliminar la obra.');
      },
    });
  }

  alternarEstadoObra(obra: Obra): void {
    const nuevoEstado: EstadoObra = obra.estado === 'finalizada' ? 'en_ejecucion' : 'finalizada';
    this.datos.cambiarEstadoObra(obra.id, nuevoEstado).subscribe({
      next: () => this.mostrarMensaje(`La obra ${obra.nombre} ahora esta ${nuevoEstado === 'finalizada' ? 'finalizada' : 'activa'}.`),
      error: () => this.mostrarMensaje('No se pudo cambiar el estado de la obra.'),
    });
  }

  alternarEstadoObraFormulario(): void {
    const estado = this.obraForm.controls.estado.value;
    this.obraForm.controls.estado.setValue(estado === 'finalizada' ? 'en_ejecucion' : 'finalizada');
  }

  administrarClientesObra(obra: Obra): void {
    this.obraClientesEditandoId.set(obra.id);
    this.clienteIdsObra.set([...obra.clienteIds]);
    this.clientePrincipalObraId.set(obra.clientePrincipalId);
    this.errorAsignacionClientes.set('');
    this.modalActivo.set('clientes-obra');
  }

  clienteAsignadoAObra(clienteId: number): boolean {
    return this.clienteIdsObra().includes(clienteId);
  }

  alternarClienteAsignado(cliente: Cliente): void {
    const clienteIds = this.clienteIdsObra();
    if (clienteIds.includes(cliente.id)) {
      this.clienteIdsObra.set(clienteIds.filter((clienteId) => clienteId !== cliente.id));
      if (this.clientePrincipalObraId() === cliente.id) {
        this.clientePrincipalObraId.set(null);
      }
      return;
    }

    if (cliente.estado === 'inactivo') {
      return;
    }
    this.clienteIdsObra.set([...clienteIds, cliente.id]);
  }

  seleccionarClientePrincipalObra(clienteId: number | null): void {
    if (clienteId !== null && !this.clienteAsignadoAObra(clienteId)) {
      return;
    }
    this.clientePrincipalObraId.set(clienteId);
  }

  guardarClientesObra(): void {
    const obraId = this.obraClientesEditandoId();
    if (!obraId || this.asignacionClientesEnviando()) {
      return;
    }

    const datos: DatosClientesObra = {
      clienteIds: this.clienteIdsObra(),
      clientePrincipalId: this.clientePrincipalObraId(),
    };
    this.errorAsignacionClientes.set('');
    this.asignacionClientesEnviando.set(true);
    this.datos.actualizarClientesObra(obraId, datos).pipe(
      finalize(() => this.asignacionClientesEnviando.set(false)),
    ).subscribe({
      next: (mensaje) => {
        this.cerrarModal();
        this.mostrarMensaje(mensaje || 'Clientes de la obra actualizados correctamente.');
      },
      error: (error) => {
        this.errorAsignacionClientes.set(
          this.mensajeErrorApi(error, 'No se pudieron actualizar los clientes de la obra.'),
        );
      },
    });
  }

  administrarTrabajadoresObra(obra: Obra): void {
    this.obraTrabajadoresEditandoId.set(obra.id);
    this.trabajadorIdsObra.set([...obra.trabajadorIds]);
    this.errorAsignacionTrabajadores.set('');
    this.modalActivo.set('trabajadores-obra');
  }

  trabajadorAsignadoAObra(trabajadorId: number): boolean {
    return this.trabajadorIdsObra().includes(trabajadorId);
  }

  alternarTrabajadorAsignado(trabajador: Trabajador): void {
    const trabajadorIds = this.trabajadorIdsObra();
    if (trabajadorIds.includes(trabajador.id)) {
      this.trabajadorIdsObra.set(trabajadorIds.filter((trabajadorId) => trabajadorId !== trabajador.id));
      return;
    }

    if (trabajador.estado === 'inactivo') {
      return;
    }
    this.trabajadorIdsObra.set([...trabajadorIds, trabajador.id]);
  }

  otrasObrasTrabajador(trabajadorId: number): string {
    const obraActualId = this.obraTrabajadoresEditandoId();
    const obras = this.datos.obras()
      .filter((obra) => obra.id !== obraActualId && obra.trabajadorIds.includes(trabajadorId))
      .map((obra) => obra.nombre);

    return obras.length ? `Tambien asignado a: ${obras.join(', ')}` : 'Sin otras obras asignadas';
  }

  guardarTrabajadoresObra(): void {
    const obraId = this.obraTrabajadoresEditandoId();
    if (!obraId || this.asignacionTrabajadoresEnviando()) {
      return;
    }

    const datos: DatosTrabajadoresObra = {
      trabajadorIds: this.trabajadorIdsObra(),
    };
    this.errorAsignacionTrabajadores.set('');
    this.asignacionTrabajadoresEnviando.set(true);
    this.datos.actualizarTrabajadoresObra(obraId, datos).pipe(
      finalize(() => this.asignacionTrabajadoresEnviando.set(false)),
    ).subscribe({
      next: (mensaje) => {
        this.cerrarModal();
        this.mostrarMensaje(mensaje || 'Trabajadores de la obra actualizados correctamente.');
      },
      error: (error) => {
        this.errorAsignacionTrabajadores.set(
          this.mensajeErrorApi(error, 'No se pudieron actualizar los trabajadores de la obra.'),
        );
      },
    });
  }

  guardarTrabajador(): void {
    if (this.formularioEnviando()) {
      return;
    }
    this.prepararValidacionApi(this.trabajadorForm);
    if (!this.validarFormulario(this.trabajadorForm, '')) {
      return;
    }
    const trabajadorId = this.trabajadorEditandoId();
    const formulario = this.trabajadorForm.getRawValue();
    const datos: DatosTrabajador = {
      nombres: formulario.nombres.trim(),
      apellidos: formulario.apellidos.trim(),
      dni: formulario.dni,
      cargoId: Number(formulario.cargoId),
      estado: formulario.estado,
    };
    const solicitud = trabajadorId
      ? this.datos.actualizarTrabajador(trabajadorId, datos)
      : this.datos.crearTrabajador(datos);

    this.formularioEnviando.set('trabajador');
    solicitud.pipe(
      finalize(() => this.formularioEnviando.set(null)),
    ).subscribe({
      next: (mensaje) => {
        this.cerrarModal();
        this.vista.set('trabajadores');
        this.mantenedorTab.set('trabajadores');
        this.mantenedorMenuAbierto.set(true);
        this.mostrarMensaje(mensaje || (trabajadorId ? 'Trabajador actualizado correctamente.' : 'Trabajador registrado correctamente.'));
      },
      error: (error) => this.aplicarErroresApiFormulario(
        this.trabajadorForm,
        error,
        trabajadorId ? 'No se pudo actualizar el trabajador.' : 'No se pudo registrar el trabajador.',
      ),
    });
  }

  editarTrabajador(trabajador: Trabajador): void {
    this.trabajadorEditandoId.set(trabajador.id);
    this.trabajadorForm.reset({
      nombres: trabajador.nombres,
      apellidos: trabajador.apellidos,
      dni: trabajador.dni,
      cargoId: trabajador.cargoId,
      estado: trabajador.estado,
    });
    this.modalActivo.set('trabajador');
  }

  eliminarTrabajador(trabajador: Trabajador): void {
    const apariciones = trabajador.aparicionesPlanillas ?? 0;
    const tieneHistorial = trabajador.tieneHistorial || apariciones > 0;

    if (tieneHistorial) {
      const detalleHistorial = `${apariciones} ${apariciones === 1 ? 'planilla' : 'planillas'}`;

      if (trabajador.estado === 'inactivo') {
        this.abrirConfirmacionEliminar({
          titulo: 'Trabajador protegido',
          elemento: this.nombreCompletoTrabajador(trabajador),
          detalle: `DNI ${trabajador.dni} - ${detalleHistorial}`,
          advertencia: 'No puede eliminarse porque tiene historial. El trabajador ya se encuentra inactivo y sus registros se conservaran.',
          confirmarTexto: 'Cerrar',
          soloInformativo: true,
        });
        return;
      }

      this.abrirConfirmacionEliminar({
        titulo: 'Desactivar trabajador',
        elemento: this.nombreCompletoTrabajador(trabajador),
        detalle: `DNI ${trabajador.dni} - ${detalleHistorial}`,
        advertencia: 'Tiene historial asociado y no puede eliminarse. Se pasara a Inactivo para conservar sus planillas.',
        confirmarTexto: 'Pasar a inactivo',
        accion: () => {
          this.datos.cambiarEstadoTrabajador(trabajador.id, 'inactivo').subscribe({
            next: () => {
              this.cerrarModal();
              this.mostrarMensaje('Trabajador pasado a inactivo. Su historial se conserva.');
            },
            error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo desactivar al trabajador.')),
          });
        },
      });
      return;
    }

    this.abrirConfirmacionEliminar({
      titulo: 'Eliminar trabajador',
      elemento: this.nombreCompletoTrabajador(trabajador),
      detalle: `DNI ${trabajador.dni} - ${this.cargoTrabajadorEtiqueta(trabajador.cargo)}`,
      advertencia: 'El trabajador no tiene historial asociado. Esta accion lo quitara definitivamente del registro.',
      accion: () => {
        this.datos.eliminarTrabajador(trabajador.id).subscribe({
          next: () => {
            this.cerrarModal();
            this.mostrarMensaje('Trabajador eliminado correctamente.');
          },
          error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo eliminar al trabajador.')),
        });
      },
    });
  }

  cambiarEstadoTrabajador(trabajador: Trabajador, estado: string): void {
    if (estado !== 'activo' && estado !== 'inactivo') {
      return;
    }
    this.datos.cambiarEstadoTrabajador(trabajador.id, estado).subscribe({
      next: () => this.mostrarMensaje(`Estado de ${trabajador.nombres} actualizado.`),
      error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo actualizar el estado del trabajador.')),
    });
  }

  alternarEstadoTrabajador(trabajador: Trabajador): void {
    const nuevoEstado: Trabajador['estado'] = trabajador.estado === 'activo' ? 'inactivo' : 'activo';
    this.cambiarEstadoTrabajador(trabajador, nuevoEstado);
  }

  alternarEstadoCargo(cargo: Cargo): void {
    const nuevoEstado: Cargo['estado'] = cargo.estado === 'activo' ? 'inactivo' : 'activo';
    this.datos.actualizarCargo(cargo.id, {
      nombre: cargo.nombre,
      sueldo: cargo.sueldo,
      estado: nuevoEstado,
    }).subscribe({
      next: (mensaje) => this.mostrarMensaje(mensaje || `Estado del cargo ${cargo.nombre} actualizado.`),
      error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo actualizar el estado del cargo.')),
    });
  }

  alternarEstadoFormulario(tipo: 'trabajador' | 'cargo'): void {
    if (tipo === 'trabajador') {
      const valor = this.trabajadorForm.controls.estado.value;
      this.trabajadorForm.controls.estado.setValue(valor === 'activo' ? 'inactivo' : 'activo');
      return;
    }

    const valor = this.cargoForm.controls.estado.value;
    this.cargoForm.controls.estado.setValue(valor === 'activo' ? 'inactivo' : 'activo');
  }

  guardarCargo(): void {
    if (this.formularioEnviando()) {
      return;
    }
    this.prepararValidacionApi(this.cargoForm);
    if (!this.validarFormulario(this.cargoForm, '')) {
      return;
    }
    const cargoId = this.cargoEditandoId();
    const formulario = this.cargoForm.getRawValue();
    const datos: Omit<Cargo, 'id' | 'codigo'> = {
      nombre: formulario.nombre.trim(),
      sueldo: Number(formulario.sueldo),
      estado: formulario.estado,
    };
    const solicitud = cargoId ? this.datos.actualizarCargo(cargoId, datos) : this.datos.crearCargo(datos);
    this.formularioEnviando.set('cargo');
    solicitud.pipe(finalize(() => this.formularioEnviando.set(null))).subscribe({
      next: (mensaje) => {
        this.cerrarModal();
        this.vista.set('cargos');
        this.mantenedorTab.set('cargos');
        this.mantenedorMenuAbierto.set(true);
        this.mostrarMensaje(mensaje || (cargoId ? 'Cargo actualizado correctamente.' : 'Cargo registrado correctamente.'));
      },
      error: (error) => this.aplicarErroresApiFormulario(
        this.cargoForm,
        error,
        cargoId ? 'No se pudo actualizar el cargo.' : 'No se pudo registrar el cargo.',
      ),
    });
  }

  editarCargo(cargo: Cargo): void {
    this.cargoEditandoId.set(cargo.id);
    this.cargoForm.reset({
      nombre: cargo.nombre,
      sueldo: cargo.sueldo,
      estado: cargo.estado,
    });
    this.modalActivo.set('cargo');
  }

  eliminarCargo(cargo: Cargo): void {
    this.abrirConfirmacionEliminar({
      titulo: 'Eliminar cargo',
      elemento: cargo.nombre,
      detalle: `Sueldo: ${this.formatoMoneda(cargo.sueldo)}`,
      advertencia: 'Esta accion eliminara el cargo del mantenedor.',
      accion: () => {
        this.datos.eliminarCargo(cargo.id).subscribe({
          next: (mensaje) => {
            this.cerrarModal();
            this.mostrarMensaje(mensaje || 'Cargo eliminado correctamente.');
          },
          error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo eliminar el cargo.')),
        });
      },
    });
  }

  guardarCliente(): void {
    if (this.formularioEnviando()) {
      return;
    }
    this.prepararValidacionApi(this.clienteForm);
    if (!this.validarFormulario(this.clienteForm, '')) {
      return;
    }
    const id = this.clienteEditandoId();
    const formulario = this.clienteForm.getRawValue();
    const datos: Omit<Cliente, 'id'> = {
      nombres: formulario.nombres.trim(),
      apellidos: formulario.apellidos.trim(),
      telefono: formulario.telefono.trim(),
      direccion: formulario.direccion.trim(),
      estado: formulario.estado,
    };
    const solicitud = id ? this.datos.actualizarCliente(id, datos) : this.datos.crearCliente(datos);
    this.formularioEnviando.set('cliente');
    solicitud.pipe(finalize(() => this.formularioEnviando.set(null))).subscribe({
      next: (mensaje) => {
        this.cerrarModal();
        this.mostrarMensaje(mensaje || (id ? 'Cliente actualizado correctamente.' : 'Cliente registrado correctamente.'));
      },
      error: (error) => this.aplicarErroresApiFormulario(
        this.clienteForm,
        error,
        id ? 'No se pudo actualizar el cliente.' : 'No se pudo registrar el cliente.',
      ),
    });
  }

  editarCliente(cliente: Cliente): void {
    this.clienteEditandoId.set(cliente.id);
    this.clienteForm.reset(cliente);
    this.modalActivo.set('cliente');
  }

  alternarEstadoCliente(cliente: Cliente): void {
    this.datos.actualizarCliente(cliente.id, { ...cliente, estado: cliente.estado === 'activo' ? 'inactivo' : 'activo' }).subscribe({
      next: (mensaje) => this.mostrarMensaje(mensaje || 'Estado del cliente actualizado.'),
      error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo actualizar el estado del cliente.')),
    });
  }

  eliminarCliente(cliente: Cliente): void {
    this.abrirConfirmacionEliminar({
      titulo: 'Eliminar cliente',
      elemento: this.nombreCliente(cliente),
      detalle: cliente.telefono ? `Telefono: ${cliente.telefono}` : 'Sin telefono registrado',
      advertencia: 'Esta accion eliminara el cliente del mantenedor si no tiene registros asociados.',
      accion: () => this.datos.eliminarCliente(cliente.id).subscribe({
        next: (mensaje) => {
          this.cerrarModal();
          this.mostrarMensaje(mensaje);
        },
        error: (error: { error?: { mensaje?: string } }) => {
          this.cerrarModal();
          this.mostrarMensaje(error.error?.mensaje ?? 'No se pudo eliminar el cliente.');
        },
      }),
    });
  }

  nombreCliente(cliente: Cliente): string {
    return `${cliente.nombres} ${cliente.apellidos}`.trim();
  }

  guardarCategoriaGasto(): void {
    if (this.formularioEnviando()) {
      return;
    }
    this.prepararValidacionApi(this.categoriaGastoForm);
    if (!this.validarFormulario(this.categoriaGastoForm, '')) {
      return;
    }
    const id = this.categoriaGastoEditandoId();
    const datos = this.categoriaGastoForm.getRawValue();
    datos.nombre = datos.nombre.trim();
    const solicitud = id ? this.datos.actualizarCategoriaGasto(id, datos) : this.datos.crearCategoriaGasto(datos);
    this.formularioEnviando.set('categoria-gasto');
    solicitud.pipe(finalize(() => this.formularioEnviando.set(null))).subscribe({
      next: (mensaje) => {
        this.cerrarModal();
        this.mostrarMensaje(mensaje || (id ? 'Categoria actualizada correctamente.' : 'Categoria registrada correctamente.'));
      },
      error: (error) => this.aplicarErroresApiFormulario(
        this.categoriaGastoForm,
        error,
        id ? 'No se pudo actualizar la categoria.' : 'No se pudo registrar la categoria.',
      ),
    });
  }

  editarCategoriaGasto(categoria: CategoriaGasto): void {
    this.categoriaGastoEditandoId.set(categoria.id);
    this.categoriaGastoForm.reset(categoria);
    this.modalActivo.set('categoria-gasto');
  }

  alternarEstadoCategoriaGasto(categoria: CategoriaGasto): void {
    this.datos.actualizarCategoriaGasto(categoria.id, { ...categoria, estado: categoria.estado === 'activo' ? 'inactivo' : 'activo' }).subscribe({
      next: (mensaje) => this.mostrarMensaje(mensaje || 'Estado de la categoria actualizado.'),
      error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo actualizar el estado de la categoria.')),
    });
  }

  eliminarCategoriaGasto(categoria: CategoriaGasto): void {
    this.abrirConfirmacionEliminar({
      titulo: 'Eliminar categoria',
      elemento: categoria.nombre,
      detalle: `Estado: ${this.estadoObraEtiqueta(categoria.estado)}`,
      advertencia: 'Esta accion eliminara la categoria si no esta siendo usada por gastos.',
      accion: () => this.datos.eliminarCategoriaGasto(categoria.id).subscribe({
        next: (mensaje) => {
          this.cerrarModal();
          this.mostrarMensaje(mensaje);
        },
        error: (error: { error?: { mensaje?: string } }) => {
          this.cerrarModal();
          this.mostrarMensaje(error.error?.mensaje ?? 'No se pudo eliminar la categoria.');
        },
      }),
    });
  }

  guardarTipoIngreso(): void {
    if (this.formularioEnviando()) {
      return;
    }
    this.prepararValidacionApi(this.tipoIngresoForm);
    if (!this.validarFormulario(this.tipoIngresoForm, '')) {
      return;
    }
    const id = this.tipoIngresoEditandoId();
    const datos = this.tipoIngresoForm.getRawValue();
    datos.nombre = datos.nombre.trim();
    const solicitud = id ? this.datos.actualizarTipoIngreso(id, datos) : this.datos.crearTipoIngreso(datos);
    this.formularioEnviando.set('tipo-ingreso');
    solicitud.pipe(finalize(() => this.formularioEnviando.set(null))).subscribe({
      next: (mensaje) => {
        this.cerrarModal();
        this.mostrarMensaje(mensaje || (id ? 'Tipo de ingreso actualizado correctamente.' : 'Tipo de ingreso registrado correctamente.'));
      },
      error: (error) => this.aplicarErroresApiFormulario(
        this.tipoIngresoForm,
        error,
        id ? 'No se pudo actualizar el tipo de ingreso.' : 'No se pudo registrar el tipo de ingreso.',
      ),
    });
  }

  editarTipoIngreso(tipo: TipoIngreso): void {
    this.tipoIngresoEditandoId.set(tipo.id);
    this.tipoIngresoForm.reset(tipo);
    this.modalActivo.set('tipo-ingreso');
  }

  alternarEstadoTipoIngreso(tipo: TipoIngreso): void {
    this.datos.actualizarTipoIngreso(tipo.id, { ...tipo, estado: tipo.estado === 'activo' ? 'inactivo' : 'activo' }).subscribe({
      next: (mensaje) => this.mostrarMensaje(mensaje || 'Estado del tipo de ingreso actualizado.'),
      error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo actualizar el estado del tipo de ingreso.')),
    });
  }

  eliminarTipoIngreso(tipo: TipoIngreso): void {
    this.abrirConfirmacionEliminar({
      titulo: 'Eliminar tipo de ingreso',
      elemento: tipo.nombre,
      detalle: `Estado: ${this.estadoObraEtiqueta(tipo.estado)}`,
      advertencia: 'Esta accion eliminara el tipo si no esta siendo usado por ingresos.',
      accion: () => this.datos.eliminarTipoIngreso(tipo.id).subscribe({
        next: (mensaje) => {
          this.cerrarModal();
          this.mostrarMensaje(mensaje);
        },
        error: (error: { error?: { mensaje?: string } }) => {
          this.cerrarModal();
          this.mostrarMensaje(error.error?.mensaje ?? 'No se pudo eliminar el tipo de ingreso.');
        },
      }),
    });
  }

  alternarEstadoCatalogoFormulario(tipo: 'cliente' | 'categoria-gasto' | 'tipo-ingreso'): void {
    const control = tipo === 'cliente'
      ? this.clienteForm.controls.estado
      : tipo === 'categoria-gasto'
        ? this.categoriaGastoForm.controls.estado
        : this.tipoIngresoForm.controls.estado;
    control.setValue(control.value === 'activo' ? 'inactivo' : 'activo');
  }

  guardarGasto(): void {
    if (this.formularioEnviando()) {
      return;
    }
    this.prepararValidacionApi(this.gastoForm);
    if (!this.validarFormulario(this.gastoForm, '')) {
      return;
    }
    const formulario = this.gastoForm.getRawValue();
    const datos: DatosGasto = {
      obraId: Number(formulario.obraId),
      categoriaGastoId: Number(formulario.categoriaGastoId),
      descripcion: formulario.descripcion.trim(),
      monto: Number(formulario.monto),
      fecha: formulario.fecha,
      estado: formulario.estado,
    };
    const gastoId = this.gastoEditandoId();
    const solicitud = gastoId
      ? this.datos.actualizarGasto(gastoId, datos)
      : this.datos.registrarGasto(datos);

    this.formularioEnviando.set('gasto');
    solicitud.pipe(
      finalize(() => this.formularioEnviando.set(null)),
    ).subscribe({
      next: (mensaje) => {
        this.obraGastosSeleccionadaId.set(datos.obraId);
        this.cerrarModal();
        this.vista.set('gastos');
        this.mostrarMensaje(mensaje || (gastoId ? 'Gasto actualizado correctamente.' : 'Gasto registrado correctamente.'));
      },
      error: (error) => this.aplicarErroresApiFormulario(
        this.gastoForm,
        error,
        gastoId ? 'No se pudo actualizar el gasto.' : 'No se pudo registrar el gasto.',
      ),
    });
  }

  editarGasto(gasto: Gasto): void {
    if (gasto.estado === 'pagado') {
      this.mostrarMensaje('El gasto esta pagado y no puede modificarse.');
      return;
    }

    this.gastoEditandoId.set(gasto.id);
    this.gastoForm.reset({
      obraId: gasto.obraId,
      categoriaGastoId: gasto.categoriaGastoId,
      descripcion: gasto.descripcion,
      monto: gasto.monto,
      fecha: gasto.fecha,
      estado: gasto.estado,
    });
    this.modalActivo.set('gasto');
  }

  eliminarGasto(gasto: Gasto): void {
    if (gasto.estado === 'pagado') {
      this.abrirConfirmacionEliminar({
        titulo: 'Gasto protegido',
        elemento: gasto.descripcion,
        detalle: `${this.datos.nombreObra(gasto.obraId)} - ${this.formatoMoneda(gasto.monto)}`,
        advertencia: 'Este gasto esta pagado y forma parte del historial financiero. No puede editarse, volver a Pendiente ni eliminarse.',
        confirmarTexto: 'Cerrar',
        soloInformativo: true,
      });
      return;
    }

    this.abrirConfirmacionEliminar({
      titulo: 'Eliminar gasto',
      elemento: gasto.descripcion,
      detalle: `${this.datos.nombreObra(gasto.obraId)} - ${this.formatoMoneda(gasto.monto)}`,
      advertencia: 'Esta accion retirara el gasto y actualizara los totales de la obra.',
      accion: () => {
        this.datos.eliminarGasto(gasto.id).subscribe({
          next: () => {
            this.cerrarModal();
            this.mostrarMensaje('Gasto eliminado correctamente.');
          },
          error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo eliminar el gasto.')),
        });
      },
    });
  }

  alternarEstadoGasto(gasto: Gasto): void {
    if (gasto.estado === 'pagado') {
      this.mostrarMensaje('El gasto pagado forma parte del historial y no puede volver a Pendiente.');
      return;
    }

    this.datos.cambiarEstadoGasto(gasto.id, 'pagado').subscribe({
      next: () => this.mostrarMensaje('Gasto marcado como pagado.'),
      error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo actualizar el estado del gasto.')),
    });
  }

  alternarEstadoGastoFormulario(): void {
    const estado = this.gastoForm.controls.estado.value;
    this.gastoForm.controls.estado.setValue(estado === 'pagado' ? 'pendiente' : 'pagado');
  }

  prepararNuevoGasto(): void {
    const obraId = this.obraGastosSeleccionadaId();
    this.gastoEditandoId.set(null);
    this.gastoForm.reset({
      obraId,
      categoriaGastoId: null,
      descripcion: '',
      monto: null,
      fecha: '',
      estado: 'pendiente',
    });
  }

  guardarIngreso(): void {
    if (this.formularioEnviando()) {
      return;
    }
    this.prepararValidacionApi(this.ingresoForm);
    if (!this.validarFormulario(this.ingresoForm, '')) {
      return;
    }
    const formulario = this.ingresoForm.getRawValue();
    const datos: DatosIngreso = {
      obraId: Number(formulario.obraId),
      clienteId: Number(formulario.clienteId),
      tipoIngresoId: Number(formulario.tipoIngresoId),
      monto: Number(formulario.monto),
      fecha: formulario.fecha,
      estado: formulario.estado,
    };
    const ingresoId = this.ingresoEditandoId();
    const solicitud = ingresoId
      ? this.datos.actualizarIngreso(ingresoId, datos)
      : this.datos.registrarIngreso(datos);

    this.formularioEnviando.set('ingreso');
    solicitud.pipe(
      finalize(() => this.formularioEnviando.set(null)),
    ).subscribe({
      next: (mensaje) => {
        this.obraIngresosSeleccionadaId.set(datos.obraId);
        this.cerrarModal();
        this.vista.set('ingresos');
        this.mostrarMensaje(mensaje || (ingresoId ? 'Ingreso actualizado correctamente.' : 'Ingreso registrado correctamente.'));
      },
      error: (error) => this.aplicarErroresApiFormulario(
        this.ingresoForm,
        error,
        ingresoId ? 'No se pudo actualizar el ingreso.' : 'No se pudo registrar el ingreso.',
      ),
    });
  }

  editarIngreso(ingreso: Ingreso): void {
    if (ingreso.estado === 'pagado') {
      this.mostrarMensaje('El ingreso esta pagado y no puede modificarse.');
      return;
    }

    this.ingresoEditandoId.set(ingreso.id);
    this.ingresoForm.reset({
      obraId: ingreso.obraId,
      clienteId: ingreso.clienteId,
      tipoIngresoId: ingreso.tipoIngresoId,
      monto: ingreso.monto,
      fecha: ingreso.fecha,
      estado: ingreso.estado,
    });
    this.modalActivo.set('ingreso');
  }

  eliminarIngreso(ingreso: Ingreso): void {
    if (ingreso.estado === 'pagado') {
      this.abrirConfirmacionEliminar({
        titulo: 'Ingreso protegido',
        elemento: ingreso.tipo,
        detalle: `${this.datos.nombreObra(ingreso.obraId)} - ${this.formatoMoneda(ingreso.monto)}`,
        advertencia: 'Este ingreso esta pagado y forma parte del historial financiero. No puede editarse, volver a Pendiente ni eliminarse.',
        confirmarTexto: 'Cerrar',
        soloInformativo: true,
      });
      return;
    }

    this.abrirConfirmacionEliminar({
      titulo: 'Eliminar ingreso',
      elemento: ingreso.tipo,
      detalle: `${this.datos.nombreObra(ingreso.obraId)} - ${this.formatoMoneda(ingreso.monto)}`,
      advertencia: 'Esta accion retirara el ingreso y actualizara los totales de la obra.',
      accion: () => {
        this.datos.eliminarIngreso(ingreso.id).subscribe({
          next: () => {
            this.cerrarModal();
            this.mostrarMensaje('Ingreso eliminado correctamente.');
          },
          error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo eliminar el ingreso.')),
        });
      },
    });
  }

  alternarEstadoIngreso(ingreso: Ingreso): void {
    if (ingreso.estado === 'pagado') {
      this.mostrarMensaje('El ingreso pagado forma parte del historial y no puede volver a Pendiente.');
      return;
    }

    this.datos.cambiarEstadoIngreso(ingreso.id, 'pagado').subscribe({
      next: () => this.mostrarMensaje('Ingreso marcado como pagado.'),
      error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo actualizar el estado del ingreso.')),
    });
  }

  alternarEstadoIngresoFormulario(): void {
    const estado = this.ingresoForm.controls.estado.value;
    this.ingresoForm.controls.estado.setValue(estado === 'pagado' ? 'pendiente' : 'pagado');
  }

  seleccionarObraIngresoFormulario(valor: string): void {
    const obraId = Number(valor);
    const obra = this.datos.obras().find((item) => item.id === obraId);
    if (obra) {
      this.ingresoForm.controls.clienteId.setValue(this.clientePredeterminadoObra(obra));
    }
  }

  clientesIngresoDisponibles(): Cliente[] {
    const obraId = this.ingresoForm.controls.obraId.value;
    const clienteActualId = this.ingresoForm.controls.clienteId.value;
    const obra = this.datos.obras().find((item) => item.id === obraId);
    const clienteIds = new Set(obra?.clienteIds ?? []);

    return this.datos.clientes().filter((cliente) =>
      clienteIds.has(cliente.id) || cliente.id === clienteActualId,
    );
  }

  prepararNuevoIngreso(): void {
    const obra = this.datos.obras().find((item) => item.id === this.obraIngresosSeleccionadaId()) ?? null;
    this.ingresoEditandoId.set(null);
    this.ingresoForm.reset({
      obraId: obra?.id ?? null,
      clienteId: obra ? this.clientePredeterminadoObra(obra) : null,
      tipoIngresoId: null,
      monto: null,
      fecha: '',
      estado: 'pendiente',
    });
  }

  private clientePredeterminadoObra(obra: Obra): number | null {
    if (obra.clientePrincipalId && obra.clienteIds.includes(obra.clientePrincipalId)) {
      return obra.clientePrincipalId;
    }

    const clientesActivos = new Set(this.clientesActivos().map((cliente) => cliente.id));
    return obra.clienteIds.find((clienteId) => clientesActivos.has(clienteId)) ?? null;
  }

  seleccionarObraPlanillas(valor: string): void {
    if (!valor) {
      this.obraPlanillasSeleccionadaId.set(null);
      if (this.modoVistaPlanillas() === 'detalle') {
        this.cargarDetallesPlanillasVista();
      }
      return;
    }
    const obraId = Number(valor);
    if (!Number.isFinite(obraId)) {
      return;
    }
    this.obraPlanillasSeleccionadaId.set(obraId);
    if (this.modoVistaPlanillas() === 'detalle') {
      this.cargarDetallesPlanillasVista();
    }
  }

  cambiarModoVistaPlanillas(modo: 'resumen' | 'detalle'): void {
    this.modoVistaPlanillas.set(modo);
    if (modo === 'detalle') {
      this.cargarDetallesPlanillasVista();
    }
  }

  detallePlanillaVista(planillaId: number): PlanillaDetalle | null {
    return this.detallesPlanillasVista()[planillaId] ?? null;
  }

  private cargarDetallesPlanillasVista(): void {
    const planillasPendientes = this.planillasFiltradas()
      .filter((planilla) => !this.detallesPlanillasVista()[planilla.id]);

    this.errorDetallesPlanillas.set(false);
    if (!planillasPendientes.length) {
      this.cargandoDetallesPlanillas.set(false);
      return;
    }

    this.cargandoDetallesPlanillas.set(true);
    forkJoin(planillasPendientes.map((planilla) => this.datos.obtenerPlanilla(planilla.id))).subscribe({
      next: (detalles) => {
        this.detallesPlanillasVista.update((actuales) => {
          const siguientes = { ...actuales };
          detalles.forEach((detalle) => {
            siguientes[detalle.planilla.id] = detalle;
          });
          return siguientes;
        });
        this.cargandoDetallesPlanillas.set(false);
      },
      error: () => {
        this.errorDetallesPlanillas.set(true);
        this.cargandoDetallesPlanillas.set(false);
      },
    });
  }

  private invalidarDetallePlanilla(planillaId: number): void {
    this.detallesPlanillasVista.update((actuales) => {
      const siguientes = { ...actuales };
      delete siguientes[planillaId];
      return siguientes;
    });
  }

  generarPlanilla(): void {
    this.abrirModal('planilla');
  }

  actualizarRangoPlanilla(): void {
    this.errorPeriodoPlanilla.set('');
    this.planillaRangoVersion.update((valor) => valor + 1);
    const maximo = this.maximoDiasTrabajadorPlanilla();
    this.diasPlanilla.update((dias) => {
      const ajustado: Record<number, number> = {};
      for (const [trabajadorId, valor] of Object.entries(dias)) {
        ajustado[Number(trabajadorId)] = Math.min(Math.max(0, Number(valor) || 0), maximo);
      }
      return ajustado;
    });
  }

  actualizarObraPlanilla(): void {
    this.errorPeriodoPlanilla.set('');
    this.errorFormularioApi.set('');
    this.planillaRangoVersion.update((valor) => valor + 1);
    this.inicializarTrabajadoresPlanilla();
  }

  actualizarDiasPlanilla(trabajadorId: number, valor: string): void {
    const numero = Number(valor);
    const maximo = this.maximoDiasTrabajadorPlanilla();
    const dias = Number.isFinite(numero) ? Math.min(Math.max(0, numero), maximo) : 0;
    this.diasPlanilla.update((actual) => ({ ...actual, [trabajadorId]: dias }));
  }

  actualizarHorasExtrasPlanilla(trabajadorId: number, valor: string): void {
    const numero = Number(valor);
    const horas = Number.isFinite(numero) ? Math.min(Math.max(0, numero), 72) : 0;
    this.horasExtrasPlanilla.update((actual) => ({ ...actual, [trabajadorId]: horas }));
  }

  diasTrabajadorPlanilla(trabajadorId: number): number {
    return this.diasPlanilla()[trabajadorId] || 0;
  }

  horasExtrasTrabajadorPlanilla(trabajadorId: number): number {
    return this.horasExtrasPlanilla()[trabajadorId] || 0;
  }

  maximoDiasTrabajadorPlanilla(): number {
    return Math.min(this.limiteDiasPlanilla, this.diasMaximosPlanilla());
  }

  pagoHorasExtrasTrabajador(trabajador: Trabajador, horasExtras: number): number {
    return Math.round(((trabajador.sueldo / this.diasBasePlanilla / 8) * horasExtras) * 100) / 100;
  }

  subtotalPlanillaTrabajador(trabajador: Trabajador, dias: number, horasExtras = 0): number {
    const pagoDias = (trabajador.sueldo / this.diasBasePlanilla) * dias;
    const pagoExtras = this.pagoHorasExtrasTrabajador(trabajador, horasExtras);
    return Math.round((pagoDias + pagoExtras) * 100) / 100;
  }

  guardarPlanilla(): void {
    this.errorFormularioApi.set('');
    if (!this.validarFormulario(this.planillaForm, 'Selecciona la obra y el rango de fechas.')) {
      return;
    }

    const advertenciaPeriodo = this.advertenciaPeriodoPlanilla();
    if (advertenciaPeriodo) {
      this.planillaForm.controls.fechaInicio.markAsTouched();
      this.planillaForm.controls.fechaFin.markAsTouched();
      this.mostrarMensaje(advertenciaPeriodo);
      return;
    }

    if (this.diasMaximosPlanilla() <= 0) {
      this.mostrarMensaje('La fecha fin debe ser igual o posterior a la fecha de inicio.');
      return;
    }

    const detalles = this.trabajadoresPlanilla()
      .map((trabajador) => ({
        trabajadorId: trabajador.id,
        diasTrabajados: this.diasPlanilla()[trabajador.id] ?? 0,
        horasExtras: this.horasExtrasPlanilla()[trabajador.id] ?? 0,
      }))
      .filter((detalle) => detalle.diasTrabajados > 0 || detalle.horasExtras > 0);

    if (!detalles.length) {
      this.mostrarMensaje('Registra al menos un trabajador con dias trabajados.');
      return;
    }

    const formulario = this.planillaForm.getRawValue();
    const datosPlanilla = {
      obraId: Number(formulario.obraId),
      fechaInicio: formulario.fechaInicio,
      fechaFin: formulario.fechaFin,
      detalles,
    };
    this.obraPlanillasSeleccionadaId.set(datosPlanilla.obraId);

    const planillaId = this.planillaEditandoId();
    const solicitud = planillaId
      ? this.datos.actualizarPlanilla(planillaId, datosPlanilla)
      : this.datos.registrarPlanilla(datosPlanilla);

    solicitud.subscribe({
      next: (mensaje) => {
        if (planillaId) {
          this.invalidarDetallePlanilla(planillaId);
        }
        this.modoVistaPlanillas.set('resumen');
        this.cerrarModal();
        this.vista.set('planillas');
        this.mostrarMensaje(mensaje);
      },
      error: (error) => {
        const mensaje = error.error?.mensaje ?? 'No se pudo guardar la planilla.';
        if (mensaje.toLowerCase().includes('rango seleccionado')) {
          this.errorPeriodoPlanilla.set(mensaje);
          this.planillaRangoVersion.update((valor) => valor + 1);
        }
        this.errorFormularioApi.set(mensaje);
        this.mostrarMensaje(mensaje);
      },
    });
  }

  verPlanilla(planilla: Planilla): void {
    this.datos.obtenerPlanilla(planilla.id).subscribe({
      next: (detalle) => {
        this.planillaDetalle.set(detalle);
        this.modalActivo.set('planilla-detalle');
      },
      error: () => this.mostrarMensaje('No se pudo cargar el detalle de la planilla.'),
    });
  }

  editarPlanilla(planilla: Planilla): void {
    if (this.estadoPlanillaPagada(planilla)) {
      this.mostrarMensaje('Solo se pueden editar planillas pendientes.');
      return;
    }

    this.datos.obtenerPlanilla(planilla.id).subscribe({
      next: (detalle) => {
        this.planillaEditandoId.set(planilla.id);
        this.errorPeriodoPlanilla.set('');
        this.planillaForm.reset({
          obraId: detalle.planilla.obraId,
          fechaInicio: detalle.planilla.fechaInicio ?? '',
          fechaFin: detalle.planilla.fechaFin ?? '',
        });

        this.diasPlanilla.set(Object.fromEntries(detalle.detalles.map((fila) => [fila.trabajadorId, fila.diasTrabajados])));
        this.horasExtrasPlanilla.set(Object.fromEntries(detalle.detalles.map((fila) => [fila.trabajadorId, fila.horasExtras])));
        this.planillaRangoVersion.update((valor) => valor + 1);
        this.modalActivo.set('planilla');
      },
      error: () => this.mostrarMensaje('No se pudo cargar la planilla para editar.'),
    });
  }

  eliminarPlanilla(planilla: Planilla): void {
    if (this.estadoPlanillaPagada(planilla)) {
      this.abrirConfirmacionEliminar({
        titulo: 'Planilla protegida',
        elemento: planilla.periodo,
        detalle: `${planilla.obra} - ${this.formatoMoneda(planilla.total)}`,
        advertencia: 'Esta planilla esta pagada y forma parte del historial laboral y financiero. No puede editarse, volver a Pendiente ni eliminarse.',
        confirmarTexto: 'Cerrar',
        soloInformativo: true,
      });
      return;
    }

    this.abrirConfirmacionEliminar({
      titulo: 'Eliminar planilla',
      elemento: planilla.periodo,
      detalle: `${planilla.obra} - ${this.formatoMoneda(planilla.total)}`,
      advertencia: 'Esta accion eliminara la planilla pendiente y su detalle de trabajadores.',
      accion: () => {
        this.invalidarDetallePlanilla(planilla.id);
        this.datos.eliminarPlanilla(planilla.id).subscribe({
          next: () => {
            this.modoVistaPlanillas.set('resumen');
            this.cerrarModal();
            this.mostrarMensaje('Planilla eliminada correctamente.');
          },
          error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo eliminar la planilla.')),
        });
      },
    });
  }

  estadoPlanillaPagada(planilla: Planilla): boolean {
    return planilla.estado.toLowerCase() === 'pagada' || planilla.estado.toLowerCase() === 'pagado';
  }

  estadoPlanillaEtiqueta(planilla: Planilla): 'Pagada' | 'Pendiente' {
    return this.estadoPlanillaPagada(planilla) ? 'Pagada' : 'Pendiente';
  }

  alternarEstadoPlanilla(planilla: Planilla): void {
    if (this.estadoPlanillaPagada(planilla)) {
      this.mostrarMensaje('La planilla pagada forma parte del historial y no puede volver a Pendiente.');
      return;
    }

    this.datos.cambiarEstadoPlanilla(planilla.id, 'Pagada').subscribe({
      next: () => this.mostrarMensaje('Planilla marcada como pagada.'),
      error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo actualizar el estado de la planilla.')),
    });
  }

  exportarPlanillasObraPdf(): void {
    const obra = this.obraPlanillasSeleccionada();
    if (!obra) {
      this.mostrarMensaje('Selecciona una obra para exportar sus planillas.');
      return;
    }

    const planillas = this.datos.planillas()
      .filter((planilla) => planilla.obraId === obra.id)
      .sort((a, b) => this.compararPlanillasPorFecha(a, b));

    if (!planillas.length) {
      this.mostrarMensaje('Esta obra no tiene planillas para exportar.');
      return;
    }

    this.mostrarMensaje('Preparando PDF de planillas...');
    forkJoin(planillas.map((planilla) => this.datos.obtenerPlanilla(planilla.id))).subscribe({
      next: (detalles) => {
        const semanas = this.construirSemanasPlanillasPdf(
          detalles.sort((a, b) => this.compararPlanillasPorFecha(a.planilla, b.planilla)),
        );
        this.planillasPdf.descargarPlanillasObra(
          {
            codigo: obra.codigo,
            nombre: obra.nombre,
            cliente: obra.cliente,
            ubicacion: obra.ubicacion,
          },
          semanas,
        );
        this.mostrarMensaje('PDF de planillas descargado.');
      },
      error: () => this.mostrarMensaje('No se pudo preparar el PDF de planillas.'),
    });
  }

  exportarPlanillaDetallePdf(): void {
    const detalle = this.planillaDetalle();
    if (!detalle) {
      this.mostrarMensaje('No hay una planilla cargada para exportar.');
      return;
    }

    const obra = this.datos.obras().find((item) => item.id === detalle.planilla.obraId);
    if (!obra) {
      this.mostrarMensaje('No se pudo encontrar la obra de esta planilla.');
      return;
    }

    const semana = this.planillaDetallePdf(
      detalle,
      this.numeroSemanaPlanilla(detalle.planilla),
      this.primeraFechaPlanillaObra(detalle.planilla.obraId),
    );

    this.planillasPdf.descargarPlanilla(
      {
        codigo: obra.codigo,
        nombre: obra.nombre,
        cliente: obra.cliente,
        ubicacion: obra.ubicacion,
      },
      semana,
    );
    this.mostrarMensaje('PDF de planilla descargado.');
  }

  formatoMoneda(valor: number): string {
    return new Intl.NumberFormat('es-PE', {
      style: 'currency',
      currency: 'PEN',
      maximumFractionDigits: 0,
    }).format(valor);
  }

  formatoMillones(valor: number): string {
    if (valor >= 1000000) {
      return `S/ ${(valor / 1000000).toFixed(valor >= 10000000 ? 1 : 2)}M`;
    }
    if (valor >= 1000) {
      return `S/ ${Math.round(valor / 1000)}K`;
    }
    return this.formatoMoneda(valor);
  }

  porcentaje(valor: number): string {
    return `${valor.toFixed(1)}%`;
  }

  anchoBarra(valor: number, maximo = 600000): string {
    return `${Math.min(100, (valor / maximo) * 100)}%`;
  }

  estadoObraEtiqueta(estado: string): string {
    const etiquetas: Record<string, string> = {
      en_ejecucion: 'Activa',
      retrasada: 'Retrasada',
      finalizada: 'Finalizada',
      planificada: 'Planificada',
      paralizada: 'Paralizada',
      en_uso: 'En uso',
      disponible: 'Disponible',
      mantenimiento: 'Mantenimiento',
      averiada: 'Averiada',
      pagado: 'Pagada',
      aprobado: 'Aprobada',
      pendiente: 'Pendiente',
      borrador: 'Borrador',
      vigente: 'Vigente',
      publicado: 'Publicado',
      activo: 'Activo',
      inactivo: 'Inactivo',
      sincronizado: 'Sincronizado',
      bajo: 'Stock bajo',
    };
    return etiquetas[estado] ?? estado;
  }

  nombreCompletoTrabajador(trabajador: Trabajador): string {
    return `${trabajador.nombres} ${trabajador.apellidos}`.trim();
  }

  cargoTrabajadorEtiqueta(codigo: string): string {
    return this.datos.cargos().find((cargo) => cargo.codigo === codigo)?.nombre ?? codigo;
  }

  gananciaObra(ingresos: number, gastos: number, presupuesto = 0): number {
    return presupuesto + ingresos - gastos;
  }

  iconoSvg(nombre: string): SafeHtml {
    return this.sanitizer.bypassSecurityTrustHtml(ICONOS[nombre] ?? ICONOS['grid']);
  }

  etiquetaVista(): string {
    if (this.vistaDetalleObra()) {
      return 'Detalle de obra';
    }
    if (this.vista() === 'trabajadores') {
      return 'Trabajadores';
    }
    if (this.vista() === 'cargos') {
      return 'Cargos';
    }
    if (this.vista() === 'clientes') {
      return 'Clientes';
    }
    if (this.vista() === 'obras-clientes') {
      return 'Clientes por obra';
    }
    if (this.vista() === 'obras-trabajadores') {
      return 'Trabajadores por obra';
    }
    if (this.vista() === 'categorias-gasto') {
      return 'Gastos: Categorias';
    }
    if (this.vista() === 'tipos-ingreso') {
      return 'Ingresos: Tipos';
    }
    return this.menu.find((item) => item.vista === this.vista())?.etiqueta ?? 'Portal';
  }

  descripcionVista(): string {
    const descripciones: Partial<Record<Vista, string>> = {
      mantenedor: 'Catálogos base para trabajadores y cargos',
      trabajadores: 'Registro y mantenimiento del personal operativo',
      cargos: 'Catálogo de cargos disponibles para trabajadores',
      clientes: 'Clientes disponibles para obras e ingresos',
      'obras-clientes': 'Asignacion de clientes y cliente principal por obra',
      'obras-trabajadores': 'Asignacion vigente de trabajadores a una o varias obras',
      'categorias-gasto': 'Categorias disponibles para registrar gastos',
      'tipos-ingreso': 'Tipos disponibles para registrar ingresos',
      gastos: 'Registro operativo de egresos, comprobantes y aprobaciones',
      ingresos: 'Seguimiento de valorizaciones, adelantos y pagos recibidos',
      reportes: 'Informes ejecutivos listos para exportar y compartir',
      usuarios: 'Administracion de perfiles, permisos y accesos operativos',
      configuracion: 'Parametros generales del sistema y reglas de operacion',
    };
    return descripciones[this.vista()] ?? 'Gestion integral de obra';
  }

  advertenciaCampo(formulario: FormGroup, nombre: string, tipo: 'campo' | 'select' = 'campo'): string {
    const control = formulario.controls[nombre];
    if (!control || !this.controlTieneError(control)) {
      return '';
    }

    if (control.hasError('api')) {
      return String(control.getError('api'));
    }
    if (control.hasError('required')) {
      return tipo === 'select' ? 'Selecciona una opcion.' : 'Este campo es obligatorio.';
    }
    if (control.hasError('pattern') && nombre === 'dni') {
      return 'Ingresa un DNI de 8 digitos.';
    }
    if (control.hasError('min')) {
      const minimo = control.getError('min')?.min;
      return minimo === 0.01 ? 'Debe ser mayor que 0.' : `Debe ser minimo ${minimo}.`;
    }
    if (control.hasError('max')) {
      return `Debe ser maximo ${control.getError('max')?.max}.`;
    }

    return 'Revisa este valor.';
  }

  private construirSemanasPlanillasPdf(detalles: PlanillaDetalle[]): PlanillaPdfSemana[] {
    if (!detalles.length) {
      return [];
    }

    const ordenadas = detalles.sort((a, b) => this.compararPlanillasPorFecha(a.planilla, b.planilla));
    const primeraFecha = ordenadas
      .map((detalle) => this.fechaLocal(detalle.planilla.fechaInicio ?? ''))
      .find((fecha): fecha is Date => fecha !== null);

    if (!primeraFecha) {
      return ordenadas.map((detalle, indice) => this.planillaDetallePdf(detalle, indice + 1, null));
    }

    const porSemana = new Map<number, PlanillaDetalle[]>();
    let semanaMaxima = 1;

    ordenadas.forEach((detalle, indice) => {
      const fecha = this.fechaLocal(detalle.planilla.fechaInicio ?? '');
      const numeroSemana = fecha
        ? Math.max(1, Math.floor(this.diferenciaDias(primeraFecha, fecha) / 7) + 1)
        : indice + 1;
      semanaMaxima = Math.max(semanaMaxima, numeroSemana);
      porSemana.set(numeroSemana, [...(porSemana.get(numeroSemana) ?? []), detalle]);
    });

    const semanas: PlanillaPdfSemana[] = [];
    for (let numero = 1; numero <= semanaMaxima; numero += 1) {
      const planillas = porSemana.get(numero) ?? [];
      if (!planillas.length) {
        semanas.push(this.planillaVaciaPdf(numero, this.sumarDias(primeraFecha, (numero - 1) * 7)));
        continue;
      }
      planillas.forEach((detalle) => semanas.push(this.planillaDetallePdf(detalle, numero, primeraFecha)));
    }
    return semanas;
  }

  private numeroSemanaPlanilla(planilla: Planilla): number {
    const primeraFecha = this.primeraFechaPlanillaObra(planilla.obraId);
    const fechaPlanilla = this.fechaLocal(planilla.fechaInicio ?? '');
    if (primeraFecha && fechaPlanilla) {
      return Math.max(1, Math.floor(this.diferenciaDias(primeraFecha, fechaPlanilla) / 7) + 1);
    }

    const indice = this.datos.planillas()
      .filter((item) => item.obraId === planilla.obraId)
      .sort((a, b) => this.compararPlanillasPorFecha(a, b))
      .findIndex((item) => item.id === planilla.id);
    return indice >= 0 ? indice + 1 : 1;
  }

  private primeraFechaPlanillaObra(obraId: number): Date | null {
    return this.datos.planillas()
      .filter((planilla) => planilla.obraId === obraId)
      .sort((a, b) => this.compararPlanillasPorFecha(a, b))
      .map((planilla) => this.fechaLocal(planilla.fechaInicio ?? ''))
      .find((fecha): fecha is Date => fecha !== null) ?? null;
  }

  private planillaDetallePdf(detalle: PlanillaDetalle, numeroSemana: number, primeraFecha: Date | null): PlanillaPdfSemana {
    const inicio = this.fechaLocal(detalle.planilla.fechaInicio ?? '')
      ?? (primeraFecha ? this.sumarDias(primeraFecha, (numeroSemana - 1) * 7) : null);
    const fin = this.fechaLocal(detalle.planilla.fechaFin ?? '')
      ?? (inicio ? this.sumarDias(inicio, this.diasBasePlanilla - 1) : null);
    const fechaInicio = inicio ? this.fechaIsoLocal(inicio) : (detalle.planilla.fechaInicio ?? '');
    const fechaFin = fin ? this.fechaIsoLocal(fin) : (detalle.planilla.fechaFin ?? '');
    const vacia = detalle.detalles.length === 0 || detalle.planilla.total <= 0;

    return {
      numero: numeroSemana,
      periodo: this.periodoSemana(numeroSemana, inicio, fin),
      fechaInicio,
      fechaFin,
      estado: vacia ? 'Sin trabajo' : this.estadoPlanillaEtiqueta(detalle.planilla),
      total: vacia ? 0 : detalle.planilla.total,
      vacia,
      detalles: detalle.detalles.map((fila) => {
        const trabajador = this.datos.trabajadores().find((item) => item.id === fila.trabajadorId);
        return {
          trabajador: fila.trabajador,
          dni: trabajador?.dni ?? '',
          cargo: this.cargoTrabajadorEtiqueta(fila.cargo),
          dias: fila.diasTrabajados,
          horasExtras: fila.horasExtras,
          sueldo: fila.sueldoBase,
          pagoExtras: fila.pagoHorasExtras,
          subtotal: fila.subtotal,
        };
      }),
    };
  }

  private planillaVaciaPdf(numeroSemana: number, inicio: Date): PlanillaPdfSemana {
    const fin = this.sumarDias(inicio, this.diasBasePlanilla - 1);
    return {
      numero: numeroSemana,
      periodo: this.periodoSemana(numeroSemana, inicio, fin),
      fechaInicio: this.fechaIsoLocal(inicio),
      fechaFin: this.fechaIsoLocal(fin),
      estado: 'Sin trabajo',
      total: 0,
      detalles: [],
      vacia: true,
    };
  }

  private compararPlanillasPorFecha(a: Planilla, b: Planilla): number {
    const fechaA = a.fechaInicio ?? '';
    const fechaB = b.fechaInicio ?? '';
    return fechaA.localeCompare(fechaB) || a.id - b.id;
  }

  private periodoSemana(numeroSemana: number, inicio: Date | null, fin: Date | null): string {
    if (!inicio || !fin) {
      return `Semana ${numeroSemana}`;
    }
    return `Semana ${numeroSemana} - ${this.rangoPeriodo(inicio, fin)}`;
  }

  private rangoPeriodo(inicio: Date, fin: Date): string {
    const mismoMes = inicio.getMonth() === fin.getMonth() && inicio.getFullYear() === fin.getFullYear();
    if (mismoMes) {
      return `${this.diaDosDigitos(inicio)}-${this.diaDosDigitos(fin)} ${this.mesCorto(fin)} ${fin.getFullYear()}`;
    }
    return `${this.diaDosDigitos(inicio)} ${this.mesCorto(inicio)} - ${this.diaDosDigitos(fin)} ${this.mesCorto(fin)} ${fin.getFullYear()}`;
  }

  private fechaLocal(fecha: string): Date | null {
    const [anio, mes, dia] = fecha.split('-').map((parte) => Number(parte));
    if (!anio || !mes || !dia) {
      return null;
    }
    return new Date(anio, mes - 1, dia);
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

  private fechaIsoLocal(fecha: Date): string {
    return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${this.diaDosDigitos(fecha)}`;
  }

  private diaDosDigitos(fecha: Date): string {
    return String(fecha.getDate()).padStart(2, '0');
  }

  private mesCorto(fecha: Date): string {
    const meses = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
    return meses[fecha.getMonth()];
  }

  private validarFormulario(formulario: FormGroup, mensaje = 'Completa los campos obligatorios resaltados.'): boolean {
    this.limpiarCamposTexto(formulario);

    if (formulario.valid) {
      return true;
    }

    formulario.markAllAsTouched();
    if (mensaje) {
      this.mostrarMensaje(mensaje);
    }
    return false;
  }

  private limpiarCamposTexto(formulario: FormGroup): void {
    Object.values(formulario.controls).forEach((control) => {
      const valor = control.value;
      if (typeof valor === 'string') {
        control.setValue(valor.trim(), { emitEvent: false });
      }
    });
  }

  private controlTieneError(control: AbstractControl): boolean {
    return control.invalid && (control.touched || control.dirty);
  }

  mostrarMensaje(texto: string): void {
    this.mensaje.set(texto);
    window.setTimeout(() => this.mensaje.set(''), 2800);
  }

  private prepararValidacionApi(formulario: FormGroup): void {
    this.errorFormularioApi.set('');
    Object.values(formulario.controls).forEach((control) => {
      if (!control.hasError('api')) {
        return;
      }

      const errores = { ...(control.errors ?? {}) };
      delete errores['api'];
      control.setErrors(Object.keys(errores).length ? errores : null);
    });
  }

  private establecerErrorCampo(formulario: FormGroup, nombre: string, mensaje: string): void {
    const control = formulario.controls[nombre];
    if (!control) {
      return;
    }

    control.setErrors({ ...(control.errors ?? {}), api: mensaje });
    control.markAsTouched();
  }

  private aplicarErroresApiFormulario(
    formulario: FormGroup,
    error: unknown,
    mensajePredeterminado: string,
  ): void {
    const respuesta = error instanceof HttpErrorResponse
      && error.error
      && typeof error.error === 'object'
      ? error.error as {
        mensaje?: unknown;
        message?: unknown;
        errors?: unknown;
        errores?: unknown;
      }
      : {};

    let erroresAsignados = 0;
    if (respuesta.errors && typeof respuesta.errors === 'object' && !Array.isArray(respuesta.errors)) {
      Object.entries(respuesta.errors as Record<string, unknown>).forEach(([campoApi, valor]) => {
        const campo = campoApi.split('.')[0];
        if (!formulario.controls[campo]) {
          return;
        }

        const mensaje = Array.isArray(valor) ? String(valor[0] ?? '') : String(valor ?? '');
        if (!mensaje) {
          return;
        }

        this.establecerErrorCampo(formulario, campo, this.normalizarMensajeCampoApi(campo, mensaje));
        erroresAsignados++;
      });
    }

    if (erroresAsignados > 0) {
      this.errorFormularioApi.set('');
      return;
    }

    const erroresGenerales = Array.isArray(respuesta.errores)
      ? respuesta.errores.filter((item): item is string => typeof item === 'string').join(' ')
      : '';
    const mensaje = typeof respuesta.mensaje === 'string'
      ? respuesta.mensaje
      : typeof respuesta.message === 'string'
        ? respuesta.message
        : erroresGenerales || mensajePredeterminado;
    this.errorFormularioApi.set(mensaje);
  }

  private normalizarMensajeCampoApi(campo: string, mensaje: string): string {
    if (/already been taken|ya ha sido registrado|ya existe/i.test(mensaje)) {
      if (campo === 'dni') {
        return 'Este DNI ya esta registrado.';
      }
      if (campo === 'codigo') {
        return 'Este codigo de obra ya esta registrado.';
      }
      return 'Este valor ya esta registrado.';
    }
    if (/selected .* is invalid|seleccionado.*no es valido/i.test(mensaje)) {
      return 'La opcion seleccionada ya no esta disponible.';
    }
    if (/after or equal|posterior o igual/i.test(mensaje)) {
      return 'La fecha fin debe ser igual o posterior a la fecha de inicio.';
    }
    if (/must be 8 digits|debe tener 8 digitos/i.test(mensaje)) {
      return 'Ingresa un DNI de 8 digitos.';
    }
    if (/field is required|campo.*obligatorio/i.test(mensaje)) {
      return 'Este campo es obligatorio.';
    }

    return mensaje;
  }

  private mensajeErrorApi(error: unknown, mensajePredeterminado: string): string {
    if (error instanceof HttpErrorResponse) {
      if (typeof error.error?.mensaje === 'string') {
        return error.error.mensaje;
      }
      if (typeof error.error?.message === 'string') {
        return error.error.message;
      }
    }

    return mensajePredeterminado;
  }

  private prepararNuevoTrabajador(): void {
    this.trabajadorEditandoId.set(null);
    this.trabajadorForm.reset({
      nombres: '',
      apellidos: '',
      dni: '',
      cargoId: null,
      estado: 'activo',
    });
  }

  private prepararNuevoCargo(): void {
    this.cargoEditandoId.set(null);
    this.cargoForm.reset({
      nombre: '',
      sueldo: null,
      estado: 'activo',
    });
  }

  private prepararNuevoCliente(): void {
    this.clienteEditandoId.set(null);
    this.clienteForm.reset({ nombres: '', apellidos: '', telefono: '', direccion: '', estado: 'activo' });
  }

  private prepararNuevaCategoriaGasto(): void {
    this.categoriaGastoEditandoId.set(null);
    this.categoriaGastoForm.reset({ nombre: '', estado: 'activo' });
  }

  private prepararNuevoTipoIngreso(): void {
    this.tipoIngresoEditandoId.set(null);
    this.tipoIngresoForm.reset({ nombre: '', estado: 'activo' });
  }

  private esVistaMantenedor(vista: Vista): vista is VistaMantenedor {
    return ['trabajadores', 'cargos', 'clientes', 'obras-clientes', 'obras-trabajadores', 'categorias-gasto', 'tipos-ingreso'].includes(vista);
  }

  private prepararNuevaPlanilla(): void {
    const hoy = new Date();
    const dia = hoy.getDay() || 7;
    const inicio = new Date(hoy);
    inicio.setDate(hoy.getDate() - dia + 1);
    const fin = new Date(inicio);
    fin.setDate(inicio.getDate() + 5);
    const obraSeleccionada = this.obraPlanillasSeleccionada() ?? this.datos.obras()[0];

    this.errorPeriodoPlanilla.set('');
    this.planillaForm.reset({
      obraId: obraSeleccionada?.id ?? 1,
      fechaInicio: this.fechaIso(inicio),
      fechaFin: this.fechaIso(fin),
    });

    this.planillaRangoVersion.update((valor) => valor + 1);
    this.inicializarTrabajadoresPlanilla();
  }

  private inicializarTrabajadoresPlanilla(): void {
    const diasIniciales = Math.min(this.diasBasePlanilla, this.maximoDiasTrabajadorPlanilla());
    this.diasPlanilla.set(Object.fromEntries(
      this.trabajadoresPlanilla().map((trabajador) => [trabajador.id, diasIniciales]),
    ));
    this.horasExtrasPlanilla.set(Object.fromEntries(
      this.trabajadoresPlanilla().map((trabajador) => [trabajador.id, 0]),
    ));
  }

  private diasEntreFechas(inicio: string, fin: string): number {
    if (!inicio || !fin) {
      return 0;
    }
    const fechaInicio = new Date(`${inicio}T00:00:00`);
    const fechaFin = new Date(`${fin}T00:00:00`);
    const diferencia = fechaFin.getTime() - fechaInicio.getTime();
    if (!Number.isFinite(diferencia) || diferencia < 0) {
      return 0;
    }
    return Math.min(31, Math.floor(diferencia / 86_400_000) + 1);
  }

  private fechaIso(fecha: Date): string {
    return fecha.toISOString().slice(0, 10);
  }
}

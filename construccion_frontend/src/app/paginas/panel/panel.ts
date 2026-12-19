import { CommonModule } from '@angular/common';
import { Component, computed, inject, signal } from '@angular/core';
import { AbstractControl, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { DomSanitizer, SafeHtml } from '@angular/platform-browser';
import { ActivatedRoute, Router } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { Cargo, CategoriaGasto, Cliente, DatosClientesObra, DatosTrabajadoresObra, Obra, Planilla, PlanillaDetalle, RegistroArchivado, TipoIngreso, Trabajador, TrabajoAdicional } from '../../nucleo/modelos/construccion.model';
import { AutenticacionService } from '../../nucleo/servicios/autenticacion.service';
import { DatosConstruccionService, VistaDatos } from '../../nucleo/servicios/datos-construccion.service';
import { PlanillaPdfSemana, PlanillasPdfService } from '../../nucleo/servicios/planillas-pdf.service';
import { TemaService } from '../../nucleo/servicios/tema.service';
import { SolicitudesFormularioService } from '../../nucleo/servicios/solicitudes-formulario.service';
import { DashboardComponent } from '../dashboard/dashboard';
import { GastosComponent } from '../gastos/gastos';
import { IngresosComponent } from '../ingresos/ingresos';
import { ObrasComponent } from '../obras/obras';
import { PlanillasComponent } from '../planillas/planillas';
import { ReportesComponent } from '../reportes/reportes';
import { TrabajadoresComponent } from '../trabajadores/trabajadores';
import { CalculadoraComponent } from '../calculadora/calculadora';
import { PresupuestosPlanosComponent } from '../presupuestos/presupuestos';

type Vista =
  | 'dashboard'
  | 'obras'
  | 'calculadora'
  | 'presupuestos'
  | 'mantenedor'
  | 'trabajadores'
  | 'cargos'
  | 'clientes'
  | 'obras-clientes'
  | 'obras-trabajadores'
  | 'categorias-gasto'
  | 'tipos-ingreso'
  | 'archivo'
  | 'planillas'
  | 'gastos'
  | 'ingresos'
  | 'reportes'
  | 'usuarios'
  | 'configuracion'
  | 'portal-trabajador'
  | 'portal-cliente';

type VistaMantenedor = 'trabajadores' | 'cargos' | 'clientes' | 'obras-clientes' | 'obras-trabajadores' | 'categorias-gasto' | 'tipos-ingreso' | 'archivo';
type ModalActivo = 'clientes-obra' | 'trabajadores-obra' | 'confirmar-eliminar' | 'cargo' | 'cliente' | 'categoria-gasto' | 'tipo-ingreso';
type FormularioPrincipal = 'cargo' | 'cliente' | 'categoria-gasto' | 'tipo-ingreso';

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
  archive:
    '<svg viewBox="0 0 24 24"><rect x="3" y="4" width="18" height="4" rx="1"/><path d="M5 8v12h14V8"/><path d="M9 12h6"/></svg>',
  restore:
    '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>',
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
  imports: [CommonModule, ReactiveFormsModule, DashboardComponent, ObrasComponent, CalculadoraComponent, PresupuestosPlanosComponent, TrabajadoresComponent, PlanillasComponent, GastosComponent, IngresosComponent, ReportesComponent],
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
  private readonly solicitudesFormulario = inject(SolicitudesFormularioService);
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
  readonly obraClientesEditandoId = signal<number | null>(null);
  readonly clienteIdsObra = signal<number[]>([]);
  readonly clientePrincipalObraId = signal<number | null>(null);
  readonly asignacionClientesEnviando = signal(false);
  readonly errorAsignacionClientes = signal('');
  readonly obraTrabajadoresEditandoId = signal<number | null>(null);
  readonly trabajadorIdsObra = signal<number[]>([]);
  readonly asignacionTrabajadoresEnviando = signal(false);
  readonly errorAsignacionTrabajadores = signal('');
  readonly obraDetalleId = signal<number | null>(null);
  readonly mantenedorTab = signal<VistaMantenedor>('trabajadores');
  readonly mantenedorMenuAbierto = signal(false);
  readonly gastosMantenedorAbierto = signal(false);
  readonly ingresosMantenedorAbierto = signal(false);
  readonly cargoEditandoId = signal<number | null>(null);
  readonly clienteEditandoId = signal<number | null>(null);
  readonly categoriaGastoEditandoId = signal<number | null>(null);
  readonly tipoIngresoEditandoId = signal<number | null>(null);
  readonly obraPlanillasSeleccionadaId = signal<number | null>(null);
  readonly modoVistaPlanillas = signal<'resumen' | 'detalle'>('resumen');
  private readonly diasBasePlanilla = 6;

  readonly tiposIngreso = computed(() => this.datos.tiposIngreso().filter((tipo) => tipo.estado === 'activo'));
  readonly clientesActivos = computed(() => this.datos.clientes().filter((cliente) => cliente.estado === 'activo'));
  readonly categoriasFormularioGasto = computed(() => this.datos.categoriasGasto());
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
    { vista: 'calculadora', icono: 'calc', etiqueta: 'Calculadora' },
    { vista: 'presupuestos', icono: 'doc', etiqueta: 'Presupuestos' },
    { vista: 'mantenedor', icono: 'nodes', etiqueta: 'Mantenedor' },
    { vista: 'planillas', icono: 'doc', etiqueta: 'Planillas' },
    { vista: 'gastos', icono: 'down', etiqueta: 'Gastos' },
    { vista: 'ingresos', icono: 'up', etiqueta: 'Ingresos' },
    { vista: 'reportes', icono: 'doc', etiqueta: 'Reportes' },
    { vista: 'usuarios', icono: 'nodes', etiqueta: 'Usuarios y roles' },
    { vista: 'configuracion', icono: 'gear', etiqueta: 'Configuración' },
  ];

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

  readonly obraPlanillasSeleccionada = computed(() => {
    const obras = this.datos.obras();
    const seleccionadaId = this.obraPlanillasSeleccionadaId();
    if (!obras.length || seleccionadaId === null) {
      return null;
    }
    return obras.find((obra) => obra.id === seleccionadaId) ?? null;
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
      calculadora: '/calculadora',
      presupuestos: '/presupuestos',
      mantenedor: '/mantenedor/trabajadores',
      trabajadores: '/mantenedor/trabajadores',
      cargos: '/mantenedor/cargos',
      clientes: '/mantenedor/clientes',
      'obras-clientes': '/mantenedor/obras-clientes',
      'obras-trabajadores': '/mantenedor/obras-trabajadores',
      'categorias-gasto': '/mantenedor/categorias-gasto',
      'tipos-ingreso': '/mantenedor/tipos-ingreso',
      archivo: '/mantenedor/archivo',
      planillas: '/planillas',
      gastos: '/gastos',
      ingresos: '/ingresos',
      reportes: '/reportes',
      usuarios: '/usuarios',
      configuracion: '/configuracion',
    };
    return rutas[vista] ?? '/dashboard';
  }

  abrirModal(tipo: Exclude<ModalActivo, 'confirmar-eliminar'>): void {
    this.errorFormularioApi.set('');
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
    this.modalActivo.set(tipo);
  }

  cerrarModal(): void {
    this.modalActivo.set(null);
    this.confirmacionEliminar.set(null);
    this.errorFormularioApi.set('');
    this.obraClientesEditandoId.set(null);
    this.clienteIdsObra.set([]);
    this.clientePrincipalObraId.set(null);
    this.errorAsignacionClientes.set('');
    this.obraTrabajadoresEditandoId.set(null);
    this.trabajadorIdsObra.set([]);
    this.errorAsignacionTrabajadores.set('');
    this.cargoEditandoId.set(null);
    this.clienteEditandoId.set(null);
    this.categoriaGastoEditandoId.set(null);
    this.tipoIngresoEditandoId.set(null);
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

  verObra(obra: Obra): void {
    this.menuUsuarioAbierto.set(false);
    this.menuMovilAbierto.set(false);
    this.router.navigate(['/obras']).then(() => {
      this.vista.set('obras');
      this.vistaDetalleObra.set(true);
      this.obraDetalleId.set(obra.id);
    });
  }

  registrarCobroObra(obra: Obra): void {
    this.solicitudesFormulario.solicitarIngreso({
      obraId: obra.id,
      clienteId: this.clientePredeterminadoObra(obra),
      estado: 'pagado',
      trabajoAdicionalId: null,
    });
    this.navegar('ingresos');
  }

  registrarCobroTrabajoAdicional(adicional: TrabajoAdicional): void {
    const obra = this.datos.obras().find((item) => item.id === adicional.obraId);
    if (!obra) {
      return;
    }
    this.solicitudesFormulario.solicitarIngreso({
      obraId: obra.id,
      clienteId: adicional.clienteId,
      monto: adicional.saldo,
      estado: 'pagado',
      trabajoAdicionalId: adicional.id,
      observacion: `Cobro por adicional: ${adicional.descripcion}`,
    });
    this.navegar('ingresos');
  }

  volverListadoObras(): void {
    this.vistaDetalleObra.set(false);
    this.obraDetalleId.set(null);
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

  alternarEstadoFormulario(): void {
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
      titulo: 'Archivar cargo',
      elemento: cargo.nombre,
      detalle: `Sueldo: ${this.formatoMoneda(cargo.sueldo)}`,
      advertencia: 'Saldra del mantenedor, pero sus referencias historicas se conservaran. No se puede archivar si tiene trabajadores activos.',
      confirmarTexto: 'Archivar',
      accion: () => {
        this.datos.archivarCargo(cargo.id).subscribe({
          next: (mensaje) => {
            this.cerrarModal();
            this.mostrarMensaje(mensaje || 'Cargo archivado correctamente.');
          },
          error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo archivar el cargo.')),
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
      titulo: 'Archivar cliente',
      elemento: this.nombreCliente(cliente),
      detalle: cliente.telefono ? `Telefono: ${cliente.telefono}` : 'Sin telefono registrado',
      advertencia: 'Saldra de las listas operativas sin perder sus obras ni sus ingresos historicos.',
      confirmarTexto: 'Archivar',
      accion: () => this.datos.archivarCliente(cliente.id).subscribe({
        next: (mensaje) => {
          this.cerrarModal();
          this.mostrarMensaje(mensaje);
        },
        error: (error: { error?: { mensaje?: string } }) => {
          this.mostrarMensaje(error.error?.mensaje ?? 'No se pudo archivar el cliente.');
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
      titulo: 'Archivar categoria',
      elemento: categoria.nombre,
      detalle: `Estado: ${this.estadoObraEtiqueta(categoria.estado)}`,
      advertencia: 'Saldra del catalogo operativo y los gastos historicos conservaran su relacion.',
      confirmarTexto: 'Archivar',
      accion: () => this.datos.archivarCategoriaGasto(categoria.id).subscribe({
        next: (mensaje) => {
          this.cerrarModal();
          this.mostrarMensaje(mensaje);
        },
        error: (error: { error?: { mensaje?: string } }) => {
          this.mostrarMensaje(error.error?.mensaje ?? 'No se pudo archivar la categoria.');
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
      titulo: 'Archivar tipo de ingreso',
      elemento: tipo.nombre,
      detalle: `Estado: ${this.estadoObraEtiqueta(tipo.estado)}`,
      advertencia: 'Saldra del catalogo operativo y los ingresos historicos conservaran su relacion.',
      confirmarTexto: 'Archivar',
      accion: () => this.datos.archivarTipoIngreso(tipo.id).subscribe({
        next: (mensaje) => {
          this.cerrarModal();
          this.mostrarMensaje(mensaje);
        },
        error: (error: { error?: { mensaje?: string } }) => {
          this.mostrarMensaje(error.error?.mensaje ?? 'No se pudo archivar el tipo de ingreso.');
        },
      }),
    });
  }

  restaurarArchivado(registro: RegistroArchivado): void {
    this.abrirConfirmacionEliminar({
      titulo: 'Restaurar registro',
      elemento: registro.nombre,
      detalle: `${registro.tipoEtiqueta} - ${registro.referencias} referencias historicas`,
      advertencia: 'Volvera a aparecer en su mantenedor. Se mantendra Inactivo o Finalizada hasta que decidas reactivarlo.',
      confirmarTexto: 'Restaurar',
      accion: () => this.datos.restaurarArchivado(registro).subscribe({
        next: (mensaje) => {
          this.cerrarModal();
          this.mostrarMensaje(mensaje || 'Registro restaurado correctamente.');
        },
        error: (error) => this.mostrarMensaje(this.mensajeErrorApi(error, 'No se pudo restaurar el registro.')),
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
      return;
    }
    const obraId = Number(valor);
    if (!Number.isFinite(obraId)) {
      return;
    }
    this.obraPlanillasSeleccionadaId.set(obraId);
  }

  cambiarModoVistaPlanillas(modo: 'resumen' | 'detalle'): void {
    this.modoVistaPlanillas.set(modo);
  }

  exportarPlanillasObraPdf(): void {
    const obra = this.obraPlanillasSeleccionada();
    if (!obra) {
      this.mostrarMensaje('Selecciona una obra para exportar sus planillas.');
      return;
    }

    this.mostrarMensaje('Preparando PDF de planillas...');
    this.datos.obtenerPlanillasPorObra(obra.id).subscribe({
      next: (planillas) => {
        if (!planillas.length) {
          this.mostrarMensaje('Esta obra no tiene planillas para exportar.');
          return;
        }
        forkJoin(planillas
          .sort((a, b) => this.compararPlanillasPorFecha(a, b))
          .map((planilla) => this.datos.obtenerPlanilla(planilla.id)))
          .subscribe({ next: (detalles) => {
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
          }, error: () => this.mostrarMensaje('No se pudo preparar el PDF de planillas.') });
      },
      error: () => this.mostrarMensaje('No se pudo preparar el PDF de planillas.'),
    });
  }

  exportarPlanillaDetallePdf(detalle: PlanillaDetalle): void {
    const obra = this.datos.obras().find((item) => item.id === detalle.planilla.obraId);
    if (!obra) {
      this.mostrarMensaje('No se pudo encontrar la obra de esta planilla.');
      return;
    }

    const semana = this.planillaDetallePdf(
      detalle,
      this.numeroSemanaPeriodo(detalle.planilla.periodo),
      null,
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

  gananciaObra(_ingresos: number, gastos: number, presupuesto = 0): number {
    return presupuesto - gastos;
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
    if (this.vista() === 'archivo') {
      return 'Archivo';
    }
    return this.menu.find((item) => item.vista === this.vista())?.etiqueta ?? 'Portal';
  }

  descripcionVista(): string {
    const descripciones: Partial<Record<Vista, string>> = {
      mantenedor: 'Catálogos base para trabajadores y cargos',
      calculadora: 'Estimaciones de materiales para partidas de obra',
      presupuestos: 'Análisis de planos, metrados y presupuestos de obra',
      trabajadores: 'Registro y mantenimiento del personal operativo',
      cargos: 'Catálogo de cargos disponibles para trabajadores',
      clientes: 'Clientes disponibles para obras e ingresos',
      'obras-clientes': 'Asignacion de clientes y cliente principal por obra',
      'obras-trabajadores': 'Asignacion vigente de trabajadores a una o varias obras',
      'categorias-gasto': 'Categorias disponibles para registrar gastos',
      'tipos-ingreso': 'Tipos disponibles para registrar ingresos',
      archivo: 'Registros retirados de la operacion que conservan todo su historial',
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

  private numeroSemanaPeriodo(periodo: string): number {
    const coincidencia = periodo.match(/Semana\s+(\d+)/i);
    return coincidencia ? Math.max(1, Number(coincidencia[1])) : 1;
  }

  private estadoPlanillaEtiquetaPdf(planilla: Planilla): 'Pagada' | 'Pendiente' {
    const estado = planilla.estado.toLowerCase();
    return estado === 'pagada' || estado === 'pagado' ? 'Pagada' : 'Pendiente';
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
      estado: vacia ? 'Sin trabajo' : this.estadoPlanillaEtiquetaPdf(detalle.planilla),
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
    return ['trabajadores', 'cargos', 'clientes', 'obras-clientes', 'obras-trabajadores', 'categorias-gasto', 'tipos-ingreso', 'archivo'].includes(vista);
  }

}

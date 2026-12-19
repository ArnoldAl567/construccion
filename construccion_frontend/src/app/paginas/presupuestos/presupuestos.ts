import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { Component, DestroyRef, EventEmitter, Output, computed, effect, inject, signal } from '@angular/core';
import { FormArray, FormBuilder, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { DomSanitizer, SafeHtml, SafeResourceUrl } from '@angular/platform-browser';
import { finalize, switchMap } from 'rxjs';
import { IconosService } from '../../compartido/servicios/iconos.service';
import {
  AnalisisPlano,
  DatosMetradoPlano,
  DatosPartidaPresupuestoPlano,
  MetradoPlano,
  PartidaPresupuestoPlano,
  PresupuestoPlano,
  TipoMetradoPlano,
} from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';
import { ReportesExportService } from '../../nucleo/servicios/reportes-export.service';

type AccionProceso = 'analizar' | 'reanalizar' | 'guardar-metrados' | 'confirmar-metrados' | 'guardar-presupuesto' | 'archivar';
type Confirmacion = 'metrados' | 'presupuesto' | 'archivar' | null;

interface TotalesVista {
  costoDirecto: number;
  gastosGenerales: number;
  utilidad: number;
  igv: number;
  total: number;
}

@Component({
  selector: 'app-presupuestos-planos',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './presupuestos.html',
})
export class PresupuestosPlanosComponent {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly iconos = inject(IconosService);
  private readonly sanitizer = inject(DomSanitizer);
  private readonly exportador = inject(ReportesExportService);
  readonly datos = inject(DatosConstruccionService);

  @Output() notificar = new EventEmitter<string>();

  readonly modalNuevo = signal(false);
  readonly confirmacion = signal<Confirmacion>(null);
  readonly procesando = signal<AccionProceso | null>(null);
  readonly analisisSeleccionadoId = signal<number | null>(null);
  readonly filtroObraId = signal<number | null>(null);
  readonly paginaActual = signal(1);
  readonly archivo = signal<File | null>(null);
  readonly archivoError = signal('');
  readonly referenciaError = signal('');
  readonly error = signal('');
  readonly erroresCreacion = signal<Record<string, string>>({});
  readonly previewUrl = signal('');
  readonly previewSeguro = computed<SafeResourceUrl | null>(() => {
    const url = this.previewUrl();
    return url ? this.sanitizer.bypassSecurityTrustResourceUrl(url) : null;
  });
  readonly guardadoMetrados = signal(true);
  readonly guardadoPresupuesto = signal(true);

  private marcaCargada = '';
  private archivoCargadoId: number | null = null;

  readonly formularioNuevo = this.fb.group({
    obraId: [null as number | null, Validators.required],
    nombre: ['', [Validators.required, Validators.maxLength(180)]],
    escala: ['', Validators.maxLength(30)],
    medidaReferenciaM: [null as number | null, [Validators.min(0.001), Validators.max(10000)]],
    descripcionReferencia: ['', Validators.maxLength(220)],
  });

  readonly formularioMetrados = this.fb.group({
    metrados: this.fb.array<FormGroup>([]),
  });

  readonly formularioPresupuesto = this.fb.group({
    gastosGeneralesPct: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    utilidadPct: [0, [Validators.required, Validators.min(0), Validators.max(100)]],
    igvPct: [18, [Validators.required, Validators.min(0), Validators.max(100)]],
    partidas: this.fb.array<FormGroup>([]),
  });

  readonly analisisFiltrados = computed(() => this.datos.analisisPlanosListado());
  readonly pagina = computed(() => this.datos.paginaAnalisisPlanos());

  readonly analisisSeleccionado = computed<AnalisisPlano | null>(() => {
    const lista = this.analisisFiltrados();
    return lista.find((analisis) => analisis.id === this.analisisSeleccionadoId()) ?? lista.at(0) ?? null;
  });

  readonly conteos = computed(() => {
    const resumen = this.pagina().resumen ?? {};
    return {
      total: resumen['totalRegistros'] ?? this.pagina().total,
      revision: resumen['revision'] ?? 0,
      confirmados: resumen['confirmados'] ?? 0,
      presupuestos: resumen['presupuestos'] ?? 0,
    };
  });

  readonly metradosIncluidos = computed(() =>
    this.metrados.controls.filter((grupo) => !!grupo.controls['incluido'].value).length,
  );

  get metrados(): FormArray<FormGroup> {
    return this.formularioMetrados.controls.metrados;
  }

  get partidas(): FormArray<FormGroup> {
    return this.formularioPresupuesto.controls.partidas;
  }

  constructor() {
    effect(() => this.datos.cargarPaginaAnalisisPlanos({
      pagina: this.paginaActual(),
      porPagina: 8,
      obraId: this.filtroObraId(),
    }));
    effect(() => {
      const analisis = this.analisisSeleccionado();
      const marca = analisis
        ? `${analisis.id}-${analisis.actualizadoEn}-${analisis.presupuesto?.estado ?? ''}-${analisis.presupuesto?.partidas.length ?? 0}`
        : '';
      if (analisis && marca !== this.marcaCargada) {
        this.marcaCargada = marca;
        this.cargarFormularios(analisis);
      }
    });

    this.destroyRef.onDestroy(() => this.liberarPreview());
    this.formularioMetrados.valueChanges.subscribe(() => this.guardadoMetrados.set(false));
    this.formularioPresupuesto.valueChanges.subscribe(() => this.guardadoPresupuesto.set(false));
  }

  abrirNuevo(): void {
    this.formularioNuevo.reset({
      obraId: null,
      nombre: '',
      escala: '',
      medidaReferenciaM: null,
      descripcionReferencia: '',
    });
    this.archivo.set(null);
    this.archivoError.set('');
    this.referenciaError.set('');
    this.erroresCreacion.set({});
    this.error.set('');
    this.modalNuevo.set(true);
  }

  seleccionarArchivo(evento: Event): void {
    const input = evento.target as HTMLInputElement;
    const archivo = input.files?.[0] ?? null;
    this.archivoError.set('');
    if (!archivo) {
      this.archivo.set(null);
      return;
    }
    const permitidos = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!permitidos.includes(archivo.type)) {
      this.archivoError.set('Selecciona una imagen JPG, PNG, WEBP o un PDF.');
      input.value = '';
      return;
    }
    if (archivo.size > 10 * 1024 * 1024) {
      this.archivoError.set('El archivo no puede superar 10 MB.');
      input.value = '';
      return;
    }
    this.archivo.set(archivo);
  }

  analizar(): void {
    this.formularioNuevo.markAllAsTouched();
    this.archivoError.set(this.archivo() ? '' : 'Selecciona el plano que deseas analizar.');
    const valores = this.formularioNuevo.getRawValue();
    const tieneReferencia = !!valores.escala?.trim() || Number(valores.medidaReferenciaM || 0) > 0;
    this.referenciaError.set(tieneReferencia ? '' : 'Indica la escala o una medida real de referencia.');
    if (this.formularioNuevo.invalid || !this.archivo() || !tieneReferencia || this.procesando()) return;

    const datos = new FormData();
    datos.append('obraId', String(valores.obraId));
    datos.append('nombre', valores.nombre?.trim() ?? '');
    datos.append('archivo', this.archivo() as File);
    if (valores.escala?.trim()) datos.append('escala', valores.escala.trim());
    if (valores.medidaReferenciaM) datos.append('medidaReferenciaM', String(valores.medidaReferenciaM));
    if (valores.descripcionReferencia?.trim()) datos.append('descripcionReferencia', valores.descripcionReferencia.trim());

    this.procesando.set('analizar');
    this.error.set('');
    this.erroresCreacion.set({});
    this.datos.crearAnalisisPlano(datos).pipe(
      finalize(() => this.procesando.set(null)),
    ).subscribe({
      next: (analisis) => {
        this.modalNuevo.set(false);
        this.analisisSeleccionadoId.set(analisis.id);
        this.notificar.emit('Plano analizado. Revisa y corrige los metrados antes de confirmarlos.');
      },
      error: (error: HttpErrorResponse) => {
        this.aplicarErroresCreacion(error);
        this.datos.cargarDatos();
      },
    });
  }

  seleccionar(id: number): void {
    this.analisisSeleccionadoId.set(id);
    this.error.set('');
  }

  cambiarFiltroObra(valor: string): void {
    this.paginaActual.set(1);
    this.filtroObraId.set(valor ? Number(valor) : null);
    this.analisisSeleccionadoId.set(null);
    this.error.set('');
  }

  cambiarPagina(pagina: number): void {
    if (pagina >= 1 && pagina <= this.pagina().ultimaPagina) this.paginaActual.set(pagina);
  }

  agregarMetrado(): void {
    this.metrados.push(this.crearMetrado());
    this.guardadoMetrados.set(false);
  }

  quitarMetrado(indice: number): void {
    this.metrados.removeAt(indice);
    this.guardadoMetrados.set(false);
  }

  recalcularMetrado(indice: number): void {
    const grupo = this.metrados.at(indice);
    const valor = grupo.getRawValue();
    const largo = this.numeroOpcional(valor['largoM']);
    const ancho = this.numeroOpcional(valor['anchoM']);
    const alto = this.numeroOpcional(valor['altoM']);
    const tipo = valor['tipo'] as TipoMetradoPlano;
    const cambios: Record<string, number> = {};
    if (largo !== null && ancho !== null) {
      cambios['areaM2'] = this.redondear(largo * ancho, 3);
      if (['ambiente', 'piso', 'techo'].includes(tipo)) cambios['perimetroM'] = this.redondear(2 * (largo + ancho), 3);
    } else if (tipo === 'muro' && largo !== null && alto !== null) {
      cambios['areaM2'] = this.redondear(largo * alto, 3);
    }
    grupo.patchValue(cambios);
  }

  guardarMetrados(): void {
    const analisis = this.analisisSeleccionado();
    if (!analisis || analisis.estado !== 'revision' || this.procesando()) return;
    this.formularioMetrados.markAllAsTouched();
    if (this.formularioMetrados.invalid || this.metrados.length === 0) {
      this.error.set('Completa los metrados marcados antes de guardar.');
      return;
    }
    this.procesando.set('guardar-metrados');
    this.error.set('');
    this.datos.actualizarMetradosPlano(analisis.id, this.datosMetrados()).pipe(
      finalize(() => this.procesando.set(null)),
    ).subscribe({
      next: () => {
        this.guardadoMetrados.set(true);
        this.notificar.emit('Metrados corregidos y guardados.');
      },
      error: (error: HttpErrorResponse) => this.manejarError(error, 'No se pudieron guardar los metrados.'),
    });
  }

  reanalizar(): void {
    const analisis = this.analisisSeleccionado();
    if (!analisis || this.procesando()) return;
    this.procesando.set('reanalizar');
    this.error.set('');
    this.datos.reanalizarPlano(analisis.id).pipe(
      finalize(() => this.procesando.set(null)),
    ).subscribe({
      next: () => this.notificar.emit('El plano fue analizado nuevamente. Revisa los nuevos metrados.'),
      error: (error: HttpErrorResponse) => this.manejarError(error, 'No se pudo analizar nuevamente el plano.'),
    });
  }

  confirmarMetrados(): void {
    const analisis = this.analisisSeleccionado();
    if (!analisis || this.procesando()) return;
    this.formularioMetrados.markAllAsTouched();
    if (this.formularioMetrados.invalid || !this.metrados.controls.some((grupo) => !!grupo.controls['incluido'].value)) {
      this.error.set('Incluye y completa al menos un metrado antes de confirmar.');
      this.confirmacion.set(null);
      return;
    }

    this.procesando.set('confirmar-metrados');
    this.error.set('');
    this.datos.actualizarMetradosPlano(analisis.id, this.datosMetrados()).pipe(
      switchMap(() => this.datos.confirmarMetradosPlano(analisis.id)),
      switchMap(() => this.datos.generarPresupuestoPlano(analisis.id)),
      finalize(() => this.procesando.set(null)),
    ).subscribe({
      next: () => {
        this.confirmacion.set(null);
        this.guardadoMetrados.set(true);
        this.notificar.emit('Metrados confirmados. Completa los precios unitarios del presupuesto.');
      },
      error: (error: HttpErrorResponse) => {
        this.confirmacion.set(null);
        this.manejarError(error, 'No se pudieron confirmar los metrados.');
      },
    });
  }

  generarPresupuesto(): void {
    const analisis = this.analisisSeleccionado();
    if (!analisis || this.procesando()) return;
    this.procesando.set('confirmar-metrados');
    this.datos.generarPresupuestoPlano(analisis.id).pipe(
      finalize(() => this.procesando.set(null)),
    ).subscribe({
      next: () => this.notificar.emit('Presupuesto generado. Completa y valida los precios unitarios.'),
      error: (error: HttpErrorResponse) => this.manejarError(error, 'No se pudo generar el presupuesto.'),
    });
  }

  agregarPartida(): void {
    this.partidas.push(this.crearPartida());
    this.guardadoPresupuesto.set(false);
  }

  quitarPartida(indice: number): void {
    this.partidas.removeAt(indice);
    this.guardadoPresupuesto.set(false);
  }

  guardarPresupuesto(confirmar: boolean): void {
    const presupuesto = this.analisisSeleccionado()?.presupuesto;
    if (!presupuesto || this.procesando()) return;
    this.formularioPresupuesto.markAllAsTouched();
    if (this.formularioPresupuesto.invalid || this.partidas.length === 0) {
      this.error.set('Completa las partidas marcadas antes de guardar.');
      this.confirmacion.set(null);
      return;
    }
    if (confirmar && this.partidas.controls.some((grupo) => Number(grupo.controls['precioUnitario'].value) <= 0)) {
      this.error.set('Completa todos los precios unitarios antes de confirmar el presupuesto.');
      this.confirmacion.set(null);
      return;
    }

    const valores = this.formularioPresupuesto.getRawValue();
    this.procesando.set('guardar-presupuesto');
    this.error.set('');
    this.datos.actualizarPresupuestoPlano(presupuesto.id, {
      estado: confirmar ? 'confirmado' : 'borrador',
      gastosGeneralesPct: Number(valores.gastosGeneralesPct),
      utilidadPct: Number(valores.utilidadPct),
      igvPct: Number(valores.igvPct),
      partidas: this.datosPartidas(),
    }).pipe(finalize(() => this.procesando.set(null))).subscribe({
      next: () => {
        this.confirmacion.set(null);
        this.guardadoPresupuesto.set(true);
        this.notificar.emit(confirmar ? 'Presupuesto confirmado correctamente.' : 'Borrador de presupuesto guardado.');
      },
      error: (error: HttpErrorResponse) => {
        this.confirmacion.set(null);
        this.manejarError(error, 'No se pudo guardar el presupuesto.');
      },
    });
  }

  archivar(): void {
    const analisis = this.analisisSeleccionado();
    if (!analisis || this.procesando()) return;
    this.procesando.set('archivar');
    this.datos.archivarAnalisisPlano(analisis.id).pipe(
      finalize(() => this.procesando.set(null)),
    ).subscribe({
      next: (mensaje) => {
        this.confirmacion.set(null);
        this.analisisSeleccionadoId.set(null);
        this.notificar.emit(mensaje);
      },
      error: (error: HttpErrorResponse) => {
        this.confirmacion.set(null);
        this.manejarError(error, 'No se pudo archivar el analisis.');
      },
    });
  }

  exportar(): void {
    const analisis = this.analisisSeleccionado();
    const presupuesto = analisis?.presupuesto;
    if (!analisis || !presupuesto) return;
    this.exportador.descargarPdf({
      titulo: `Presupuesto de obra - ${analisis.nombre}`,
      alcance: `${analisis.obra} | Version ${presupuesto.version} | ${this.etiquetaEstadoPresupuesto(presupuesto)}`,
      fechaInicio: '',
      fechaFin: '',
      generado: new Date().toLocaleString('es-PE'),
      resumen: [
        { etiqueta: 'Costo directo', valor: this.moneda(presupuesto.costoDirecto) },
        { etiqueta: 'Gastos generales', valor: this.moneda(presupuesto.gastosGenerales) },
        { etiqueta: 'Utilidad', valor: this.moneda(presupuesto.utilidad) },
        { etiqueta: 'Total', valor: this.moneda(presupuesto.total) },
      ],
      tablas: [
        {
          titulo: 'Metrados confirmados',
          encabezados: ['Elemento', 'Tipo', 'Cantidad', 'Perimetro', 'Area', 'Volumen'],
          filas: analisis.metrados.filter((item) => item.incluido).map((item) => [
            item.nombre,
            this.etiquetaTipo(item.tipo),
            item.cantidad,
            item.perimetroM === null ? '-' : `${item.perimetroM} m`,
            item.areaM2 === null ? '-' : `${item.areaM2} m2`,
            item.volumenM3 === null ? '-' : `${item.volumenM3} m3`,
          ]),
        },
        {
          titulo: 'Partidas del presupuesto',
          encabezados: ['Codigo', 'Categoria', 'Descripcion', 'Unidad', 'Metrado', 'Precio unitario', 'Subtotal'],
          filas: presupuesto.partidas.map((partida) => [
            partida.codigo,
            partida.categoria,
            partida.descripcion,
            partida.unidad,
            partida.metrado,
            this.moneda(partida.precioUnitario),
            this.moneda(partida.subtotal),
          ]),
        },
      ],
    });
  }

  totalesVista(): TotalesVista {
    const costoDirecto = this.redondear(this.partidas.controls.reduce((total, grupo) => total
      + Number(grupo.controls['metrado'].value || 0) * Number(grupo.controls['precioUnitario'].value || 0), 0), 2);
    const gastosGenerales = this.redondear(costoDirecto * Number(this.formularioPresupuesto.controls.gastosGeneralesPct.value || 0) / 100, 2);
    const utilidad = this.redondear(costoDirecto * Number(this.formularioPresupuesto.controls.utilidadPct.value || 0) / 100, 2);
    const igv = this.redondear((costoDirecto + gastosGenerales + utilidad) * Number(this.formularioPresupuesto.controls.igvPct.value || 0) / 100, 2);
    return { costoDirecto, gastosGenerales, utilidad, igv, total: costoDirecto + gastosGenerales + utilidad + igv };
  }

  subtotalPartida(indice: number): number {
    const grupo = this.partidas.at(indice);
    return Number(grupo.controls['metrado'].value || 0) * Number(grupo.controls['precioUnitario'].value || 0);
  }

  advertenciaGrupo(grupo: FormGroup, campo: string): string {
    const control = grupo.controls[campo];
    if (!control || !(control.touched || control.dirty) || !control.errors) return '';
    if (control.hasError('required')) return 'Obligatorio.';
    if (control.hasError('min')) return `Minimo ${control.getError('min')?.min}.`;
    if (control.hasError('max')) return `Maximo ${control.getError('max')?.max}.`;
    return 'Revisa este valor.';
  }

  advertenciaNuevo(campo: string): string {
    const api = this.erroresCreacion()[campo];
    if (api) return api;
    const control = this.formularioNuevo.get(campo);
    if (!control || !control.touched || !control.errors) return '';
    if (control.hasError('required')) return 'Este campo es obligatorio.';
    if (control.hasError('min')) return 'Ingresa un valor mayor que cero.';
    return 'Revisa este valor.';
  }

  etiquetaEstado(analisis: AnalisisPlano): string {
    return ({ procesando: 'Procesando', revision: 'En revision', confirmado: 'Metrados confirmados', presupuesto_generado: 'Presupuesto generado', error: 'Con error' })[analisis.estado];
  }

  etiquetaEstadoPresupuesto(presupuesto: PresupuestoPlano): string {
    return presupuesto.estado === 'confirmado' ? 'Confirmado' : 'Borrador';
  }

  etiquetaTipo(tipo: TipoMetradoPlano): string {
    return ({ ambiente: 'Ambiente', muro: 'Muro', piso: 'Piso', techo: 'Techo', puerta: 'Puerta', ventana: 'Ventana', otro: 'Otro' })[tipo];
  }

  confianzaClase(valor: number | null): string {
    if (valor === null || valor < 60) return 'low';
    if (valor < 85) return 'medium';
    return 'high';
  }

  esPdf(analisis: AnalisisPlano | null): boolean {
    return analisis?.mimeType === 'application/pdf';
  }

  tamano(bytes: number): string {
    return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
  }

  fecha(valor: string): string {
    return new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' }).format(new Date(valor));
  }

  moneda(valor: number): string {
    return `S/ ${Number(valor || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  iconoSvg(nombre: string): SafeHtml {
    return this.iconos.svg(nombre);
  }

  private cargarFormularios(analisis: AnalisisPlano): void {
    this.metrados.clear({ emitEvent: false });
    analisis.metrados.forEach((metrado) => this.metrados.push(this.crearMetrado(metrado), { emitEvent: false }));
    this.guardadoMetrados.set(true);

    this.partidas.clear({ emitEvent: false });
    const presupuesto = analisis.presupuesto;
    if (presupuesto) {
      this.formularioPresupuesto.patchValue({
        gastosGeneralesPct: presupuesto.gastosGeneralesPct,
        utilidadPct: presupuesto.utilidadPct,
        igvPct: presupuesto.igvPct,
      }, { emitEvent: false });
      presupuesto.partidas.forEach((partida) => this.partidas.push(this.crearPartida(partida), { emitEvent: false }));
    } else {
      this.formularioPresupuesto.patchValue({ gastosGeneralesPct: 0, utilidadPct: 0, igvPct: 18 }, { emitEvent: false });
    }
    this.guardadoPresupuesto.set(true);
    this.cargarPreview(analisis);
  }

  private cargarPreview(analisis: AnalisisPlano): void {
    if (this.archivoCargadoId === analisis.id) return;
    this.archivoCargadoId = analisis.id;
    this.liberarPreview();
    this.datos.obtenerArchivoPlano(analisis.id).subscribe({
      next: (blob) => {
        if (this.archivoCargadoId !== analisis.id) return;
        this.previewUrl.set(URL.createObjectURL(blob));
      },
      error: () => this.error.set('No se pudo cargar la vista previa del plano.'),
    });
  }

  private liberarPreview(): void {
    const url = this.previewUrl();
    if (url) URL.revokeObjectURL(url);
    this.previewUrl.set('');
  }

  private crearMetrado(metrado?: MetradoPlano): FormGroup {
    return this.fb.group({
      id: [metrado?.id ?? null],
      tipo: [metrado?.tipo ?? 'ambiente', Validators.required],
      nombre: [metrado?.nombre ?? '', [Validators.required, Validators.maxLength(180)]],
      largoM: [metrado?.largoM ?? null, [Validators.min(0), Validators.max(10000)]],
      anchoM: [metrado?.anchoM ?? null, [Validators.min(0), Validators.max(10000)]],
      altoM: [metrado?.altoM ?? null, [Validators.min(0), Validators.max(1000)]],
      cantidad: [metrado?.cantidad ?? 1, [Validators.required, Validators.min(0.001)]],
      perimetroM: [metrado?.perimetroM ?? null, [Validators.min(0)]],
      areaM2: [metrado?.areaM2 ?? null, [Validators.min(0)]],
      volumenM3: [metrado?.volumenM3 ?? null, [Validators.min(0)]],
      confianza: [metrado?.confianza ?? 100, [Validators.min(0), Validators.max(100)]],
      incluido: [metrado?.incluido ?? true],
      observacion: [metrado?.observacion ?? '', Validators.maxLength(1000)],
      geometria: [metrado?.geometria ?? null],
    });
  }

  private crearPartida(partida?: PartidaPresupuestoPlano): FormGroup {
    return this.fb.group({
      id: [partida?.id ?? null],
      metradoId: [partida?.metradoId ?? null],
      codigo: [partida?.codigo ?? '', [Validators.required, Validators.maxLength(30)]],
      categoria: [partida?.categoria ?? '', [Validators.required, Validators.maxLength(100)]],
      descripcion: [partida?.descripcion ?? '', [Validators.required, Validators.maxLength(240)]],
      unidad: [partida?.unidad ?? 'und', [Validators.required, Validators.maxLength(20)]],
      metrado: [partida?.metrado ?? 1, [Validators.required, Validators.min(0.001)]],
      precioUnitario: [partida?.precioUnitario ?? 0, [Validators.required, Validators.min(0)]],
      observacion: [partida?.observacion ?? '', Validators.maxLength(1000)],
    });
  }

  private datosMetrados(): DatosMetradoPlano[] {
    return this.metrados.controls.map((grupo) => {
      const valor = grupo.getRawValue();
      return {
        tipo: valor['tipo'],
        nombre: String(valor['nombre']).trim(),
        largoM: this.numeroOpcional(valor['largoM']),
        anchoM: this.numeroOpcional(valor['anchoM']),
        altoM: this.numeroOpcional(valor['altoM']),
        cantidad: Number(valor['cantidad']),
        perimetroM: this.numeroOpcional(valor['perimetroM']),
        areaM2: this.numeroOpcional(valor['areaM2']),
        volumenM3: this.numeroOpcional(valor['volumenM3']),
        confianza: this.numeroOpcional(valor['confianza']),
        incluido: !!valor['incluido'],
        observacion: String(valor['observacion'] ?? '').trim() || null,
        geometria: Array.isArray(valor['geometria']) ? valor['geometria'] : null,
      };
    });
  }

  private datosPartidas(): DatosPartidaPresupuestoPlano[] {
    return this.partidas.controls.map((grupo) => {
      const valor = grupo.getRawValue();
      return {
        metradoId: valor['metradoId'] === null ? null : Number(valor['metradoId']),
        codigo: String(valor['codigo']).trim(),
        categoria: String(valor['categoria']).trim(),
        descripcion: String(valor['descripcion']).trim(),
        unidad: String(valor['unidad']).trim(),
        metrado: Number(valor['metrado']),
        precioUnitario: Number(valor['precioUnitario']),
        observacion: String(valor['observacion'] ?? '').trim() || null,
      };
    });
  }

  private aplicarErroresCreacion(error: HttpErrorResponse): void {
    const erroresApi = error.error?.errors;
    const errores: Record<string, string> = {};
    if (erroresApi && !Array.isArray(erroresApi) && typeof erroresApi === 'object') {
      Object.entries(erroresApi).forEach(([campo, mensajes]) => {
        errores[campo] = Array.isArray(mensajes) ? String(mensajes[0]) : String(mensajes);
      });
    }
    this.erroresCreacion.set(errores);
    this.error.set(error.error?.mensaje || error.error?.message || 'No se pudo analizar el plano.');
  }

  private manejarError(error: HttpErrorResponse, alternativo: string): void {
    const errores = error.error?.errors;
    const primerError = errores && !Array.isArray(errores) && typeof errores === 'object'
      ? Object.values(errores).flat()[0]
      : null;
    this.error.set(String(primerError || error.error?.mensaje || error.error?.message || alternativo));
  }

  private numeroOpcional(valor: unknown): number | null {
    return valor === '' || valor === null || valor === undefined ? null : Number(valor);
  }

  private redondear(valor: number, decimales: number): number {
    const factor = 10 ** decimales;
    return Math.round((valor + Number.EPSILON) * factor) / factor;
  }
}

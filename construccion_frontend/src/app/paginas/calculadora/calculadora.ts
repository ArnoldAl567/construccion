import { CommonModule } from '@angular/common';
import { Component, DestroyRef, EventEmitter, Output, computed, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { HttpErrorResponse } from '@angular/common/http';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { SafeHtml } from '@angular/platform-browser';
import { IconosService } from '../../compartido/servicios/iconos.service';
import {
  CalculoObra,
  DatosCalculoObra,
  ParametrosCalculoObra,
  ResultadoCalculoObra,
  TipoCalculoObra,
} from '../../nucleo/modelos/construccion.model';
import { DatosConstruccionService } from '../../nucleo/servicios/datos-construccion.service';
import { ReportesExportService } from '../../nucleo/servicios/reportes-export.service';

interface PresetLadrillo {
  codigo: string;
  nombre: string;
  largo: number;
  alto: number;
  ancho: number;
}

@Component({
  selector: 'app-calculadora',
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './calculadora.html',
})
export class CalculadoraComponent {
  private readonly fb = inject(FormBuilder);
  private readonly destroyRef = inject(DestroyRef);
  private readonly iconos = inject(IconosService);
  private readonly exportador = inject(ReportesExportService);
  readonly datos = inject(DatosConstruccionService);

  @Output() notificar = new EventEmitter<string>();

  readonly resultado = signal<ResultadoCalculoObra | null>(null);
  readonly calculoEditandoId = signal<number | null>(null);
  readonly procesando = signal<'simular' | 'guardar' | 'archivar' | null>(null);
  readonly error = signal('');
  readonly calculoPorArchivar = signal<CalculoObra | null>(null);
  readonly filtroObraId = signal<number | null>(null);
  readonly filtroTipo = signal<'todos' | TipoCalculoObra>('todos');

  readonly presetsLadrillo: PresetLadrillo[] = [
    { codigo: 'king_kong_18', nombre: 'King Kong 18 huecos', largo: 24, alto: 9, ancho: 13 },
    { codigo: 'pandereta', nombre: 'Pandereta', largo: 23, alto: 9, ancho: 11 },
    { codigo: 'artesanal', nombre: 'Ladrillo artesanal', largo: 22, alto: 9, ancho: 12 },
    { codigo: 'bloque_concreto', nombre: 'Bloque de concreto', largo: 39, alto: 19, ancho: 14 },
    { codigo: 'personalizado', nombre: 'Medidas personalizadas', largo: 24, alto: 9, ancho: 13 },
  ];

  readonly formulario = this.fb.nonNullable.group({
    nombre: [''],
    obraId: [null as number | null],
    trabajoAdicionalId: [null as number | null],
    tipo: ['asentado_ladrillo' as TipoCalculoObra, Validators.required],
    largoM: [10, [Validators.required, Validators.min(0.01)]],
    altoM: [2.5, [Validators.required, Validators.min(0.01)]],
    areaVanosM2: [0, [Validators.required, Validators.min(0)]],
    desperdicioPct: [5, [Validators.required, Validators.min(0), Validators.max(30)]],
    proporcionArena: [5, [Validators.required, Validators.min(1), Validators.max(12)]],
    tipoLadrillo: ['King Kong 18 huecos', Validators.required],
    presetLadrillo: ['king_kong_18'],
    largoLadrilloCm: [24, [Validators.required, Validators.min(0.1)]],
    altoLadrilloCm: [9, [Validators.required, Validators.min(0.1)]],
    anchoLadrilloCm: [13, [Validators.required, Validators.min(0.1)]],
    juntaCm: [1.5, [Validators.required, Validators.min(0.1), Validators.max(5)]],
    caras: [1, [Validators.required, Validators.min(1), Validators.max(2)]],
    espesorCm: [1.5, [Validators.required, Validators.min(0.5), Validators.max(5)]],
    precioLadrillo: [null as number | null, Validators.min(0)],
    precioArena: [null as number | null, Validators.min(0)],
    precioCemento: [null as number | null, Validators.min(0)],
    observacion: [''],
  });

  readonly calculosFiltrados = computed(() => {
    const obraId = this.filtroObraId();
    const tipo = this.filtroTipo();
    return this.datos.calculosObra().filter(
      (calculo) => (!obraId || calculo.obraId === obraId) && (tipo === 'todos' || calculo.tipo === tipo),
    );
  });

  constructor() {
    this.formulario.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => {
        this.resultado.set(null);
        this.error.set('');
        this.limpiarErroresApi();
      });
  }

  seleccionarTipo(tipo: TipoCalculoObra): void {
    this.formulario.controls.tipo.setValue(tipo);
  }

  cambiarPresetLadrillo(codigo: string): void {
    const preset = this.presetsLadrillo.find((item) => item.codigo === codigo);
    if (!preset) return;
    this.formulario.patchValue({
      presetLadrillo: codigo,
      tipoLadrillo: preset.nombre,
      largoLadrilloCm: preset.largo,
      altoLadrilloCm: preset.alto,
      anchoLadrilloCm: preset.ancho,
    });
  }

  cambiarObra(valor: string): void {
    const obraId = valor ? Number(valor) : null;
    this.formulario.patchValue({ obraId, trabajoAdicionalId: null });
  }

  adicionalesDisponibles() {
    const obraId = this.formulario.controls.obraId.value;
    return this.datos.trabajosAdicionales().filter(
      (adicional) => adicional.obraId === obraId && adicional.estado !== 'rechazado',
    );
  }

  simular(): void {
    this.marcarCamposRequeridos();
    if (this.formulario.invalid || this.procesando()) return;
    this.procesando.set('simular');
    this.error.set('');
    const datos = this.datosFormulario();
    this.datos.simularCalculoObra({ tipo: datos.tipo, parametros: datos.parametros }).pipe(
      finalize(() => this.procesando.set(null)),
    ).subscribe({
      next: (resultado) => this.resultado.set(resultado),
      error: (error: HttpErrorResponse) => this.manejarError(error, 'No se pudo realizar el calculo.'),
    });
  }

  guardar(): void {
    this.marcarCamposRequeridos();
    if (this.formulario.invalid || this.procesando()) return;
    if (!this.resultado()) {
      this.error.set('Calcula nuevamente antes de guardar para confirmar los resultados actuales.');
      return;
    }

    this.procesando.set('guardar');
    this.error.set('');
    const datos = this.datosFormulario();
    const id = this.calculoEditandoId();
    const solicitud = id
      ? this.datos.actualizarCalculoObra(id, datos)
      : this.datos.crearCalculoObra(datos);
    solicitud.pipe(finalize(() => this.procesando.set(null))).subscribe({
      next: (mensaje) => {
        this.notificar.emit(mensaje);
        this.nuevoCalculo();
      },
      error: (error: HttpErrorResponse) => this.manejarError(error, 'No se pudo guardar el calculo.'),
    });
  }

  editar(calculo: CalculoObra): void {
    this.cargarCalculo(calculo, true);
  }

  reutilizar(calculo: CalculoObra): void {
    this.cargarCalculo(calculo, false);
  }

  nuevoCalculo(): void {
    this.calculoEditandoId.set(null);
    this.resultado.set(null);
    this.error.set('');
    this.formulario.reset({
      nombre: '',
      obraId: null,
      trabajoAdicionalId: null,
      tipo: 'asentado_ladrillo',
      largoM: 10,
      altoM: 2.5,
      areaVanosM2: 0,
      desperdicioPct: 5,
      proporcionArena: 5,
      tipoLadrillo: 'King Kong 18 huecos',
      presetLadrillo: 'king_kong_18',
      largoLadrilloCm: 24,
      altoLadrilloCm: 9,
      anchoLadrilloCm: 13,
      juntaCm: 1.5,
      caras: 1,
      espesorCm: 1.5,
      precioLadrillo: null,
      precioArena: null,
      precioCemento: null,
      observacion: '',
    });
  }

  archivar(): void {
    const calculo = this.calculoPorArchivar();
    if (!calculo || this.procesando()) return;
    this.procesando.set('archivar');
    this.datos.archivarCalculoObra(calculo.id).pipe(
      finalize(() => this.procesando.set(null)),
    ).subscribe({
      next: (mensaje) => {
        this.calculoPorArchivar.set(null);
        this.notificar.emit(mensaje);
        if (this.calculoEditandoId() === calculo.id) this.nuevoCalculo();
      },
      error: (error: HttpErrorResponse) => this.manejarError(error, 'No se pudo archivar el calculo.'),
    });
  }

  exportar(calculo?: CalculoObra): void {
    const resultado = calculo?.resultado ?? this.resultado();
    if (!resultado) return;
    const formulario = this.formulario.getRawValue();
    const nombre = calculo?.nombre || formulario.nombre || resultado.tipoEtiqueta;
    const obra = calculo?.obra || this.nombreObra(formulario.obraId) || 'Calculo rapido sin obra';
    const parametros = calculo?.parametros ?? this.datosFormulario().parametros;
    this.exportador.descargarPdf({
      titulo: `Calculo de obra: ${nombre}`,
      alcance: obra,
      fechaInicio: '',
      fechaFin: '',
      generado: new Date().toLocaleString('es-PE'),
      resumen: [
        { etiqueta: 'Tipo', valor: resultado.tipoEtiqueta },
        { etiqueta: 'Area neta', valor: `${resultado.areaNeta} m2` },
        { etiqueta: 'Area de trabajo', valor: `${resultado.areaTrabajo} m2` },
        { etiqueta: 'Costo estimado', valor: this.formatoMoneda(resultado.costoEstimado) },
      ],
      tablas: [
        {
          titulo: 'Parametros utilizados',
          encabezados: ['Parametro', 'Valor'],
          filas: this.filasParametros(parametros),
        },
        {
          titulo: 'Materiales estimados',
          encabezados: ['Material', 'Cantidad', 'Unidad', 'Precio referencial', 'Costo estimado'],
          filas: resultado.materiales.map((material) => [
            material.material,
            material.cantidad,
            material.unidad,
            material.precioUnitario === null ? '-' : this.formatoMoneda(material.precioUnitario),
            this.formatoMoneda(material.costoEstimado),
          ]),
        },
      ],
    });
  }

  advertencia(nombre: keyof typeof this.formulario.controls): string {
    const control = this.formulario.controls[nombre];
    if (!(control.touched || control.dirty) || !control.errors) return '';
    if (control.hasError('api')) return String(control.getError('api'));
    if (control.hasError('required')) return 'Este campo es obligatorio.';
    if (control.hasError('min')) return `El valor minimo es ${control.getError('min')?.min}.`;
    if (control.hasError('max')) return `El valor maximo es ${control.getError('max')?.max}.`;
    return 'Revisa este valor.';
  }

  nombreObra(id: number | null): string {
    return this.datos.obras().find((obra) => obra.id === id)?.nombre ?? '';
  }

  fecha(valor: string): string {
    if (!valor) return '-';
    return new Intl.DateTimeFormat('es-PE', { dateStyle: 'medium' }).format(new Date(valor));
  }

  formatoMoneda(valor: number): string {
    return `S/ ${Number(valor || 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
  }

  iconoSvg(nombre: string): SafeHtml {
    return this.iconos.svg(nombre);
  }

  private cargarCalculo(calculo: CalculoObra, editar: boolean): void {
    const p = calculo.parametros;
    this.formulario.patchValue({
      nombre: editar ? calculo.nombre : '',
      obraId: calculo.obraId,
      trabajoAdicionalId: calculo.trabajoAdicionalId,
      tipo: calculo.tipo,
      largoM: p.largoM,
      altoM: p.altoM,
      areaVanosM2: p.areaVanosM2,
      desperdicioPct: p.desperdicioPct,
      proporcionArena: p.proporcionArena,
      tipoLadrillo: p.tipoLadrillo ?? 'King Kong 18 huecos',
      presetLadrillo: 'personalizado',
      largoLadrilloCm: p.largoLadrilloCm ?? 24,
      altoLadrilloCm: p.altoLadrilloCm ?? 9,
      anchoLadrilloCm: p.anchoLadrilloCm ?? 13,
      juntaCm: p.juntaCm ?? 1.5,
      caras: p.caras ?? 1,
      espesorCm: p.espesorCm ?? 1.5,
      precioLadrillo: p.precioLadrillo ?? null,
      precioArena: p.precioArena ?? null,
      precioCemento: p.precioCemento ?? null,
      observacion: editar ? calculo.observacion ?? '' : '',
    });
    this.calculoEditandoId.set(editar ? calculo.id : null);
    this.resultado.set(calculo.resultado);
    this.error.set('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  private datosFormulario(): DatosCalculoObra {
    const f = this.formulario.getRawValue();
    const comunes: ParametrosCalculoObra = {
      largoM: Number(f.largoM),
      altoM: Number(f.altoM),
      areaVanosM2: Number(f.areaVanosM2),
      desperdicioPct: Number(f.desperdicioPct),
      proporcionArena: Number(f.proporcionArena),
      precioArena: this.numeroOpcional(f.precioArena),
      precioCemento: this.numeroOpcional(f.precioCemento),
    };
    const parametros: ParametrosCalculoObra = f.tipo === 'asentado_ladrillo'
      ? {
          ...comunes,
          tipoLadrillo: f.tipoLadrillo,
          largoLadrilloCm: Number(f.largoLadrilloCm),
          altoLadrilloCm: Number(f.altoLadrilloCm),
          anchoLadrilloCm: Number(f.anchoLadrilloCm),
          juntaCm: Number(f.juntaCm),
          precioLadrillo: this.numeroOpcional(f.precioLadrillo),
        }
      : {
          ...comunes,
          caras: Number(f.caras),
          espesorCm: Number(f.espesorCm),
        };

    return {
      obraId: f.obraId === null ? null : Number(f.obraId),
      trabajoAdicionalId: f.trabajoAdicionalId === null ? null : Number(f.trabajoAdicionalId),
      tipo: f.tipo,
      nombre: f.nombre.trim(),
      parametros,
      observacion: f.observacion.trim() || null,
    };
  }

  private numeroOpcional(valor: number | null): number | null {
    return valor === null || valor === undefined ? null : Number(valor);
  }

  private marcarCamposRequeridos(): void {
    const comunes = ['largoM', 'altoM', 'areaVanosM2', 'desperdicioPct', 'proporcionArena'] as const;
    const asentado = ['tipoLadrillo', 'largoLadrilloCm', 'altoLadrilloCm', 'anchoLadrilloCm', 'juntaCm'] as const;
    const tarrajeo = ['caras', 'espesorCm'] as const;
    const campos: Array<keyof typeof this.formulario.controls> = [
      ...comunes,
      ...(this.formulario.controls.tipo.value === 'asentado_ladrillo' ? asentado : tarrajeo),
    ];
    campos.forEach((nombre) => this.formulario.controls[nombre].markAsTouched());
  }

  private manejarError(error: HttpErrorResponse, predeterminado: string): void {
    const errores = error.error?.errors as Record<string, string[]> | undefined;
    if (errores) {
      for (const [campoApi, mensajes] of Object.entries(errores)) {
        const campo = campoApi.split('.').at(-1) as keyof typeof this.formulario.controls;
        const control = this.formulario.controls[campo];
        if (control) {
          control.setErrors({ ...(control.errors ?? {}), api: mensajes[0] });
          control.markAsTouched();
        }
      }
    }
    this.error.set(error.error?.mensaje || error.error?.message || predeterminado);
  }

  private limpiarErroresApi(): void {
    Object.values(this.formulario.controls).forEach((control) => {
      if (!control.hasError('api')) return;
      const { api: _api, ...restantes } = control.errors ?? {};
      control.setErrors(Object.keys(restantes).length ? restantes : null);
    });
  }

  private filasParametros(p: ParametrosCalculoObra): Array<[string, string | number]> {
    const filas: Array<[string, string | number]> = [
      ['Largo del muro', `${p.largoM} m`],
      ['Alto del muro', `${p.altoM} m`],
      ['Area de vanos', `${p.areaVanosM2} m2`],
      ['Desperdicio', `${p.desperdicioPct}%`],
      ['Dosificacion', `1:${p.proporcionArena}`],
    ];
    if (p.tipoLadrillo) filas.push(['Tipo de ladrillo', p.tipoLadrillo]);
    if (p.espesorCm) filas.push(['Espesor', `${p.espesorCm} cm`]);
    if (p.caras) filas.push(['Caras', p.caras]);
    return filas;
  }
}

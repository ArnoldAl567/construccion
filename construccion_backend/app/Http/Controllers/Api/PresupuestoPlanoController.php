<?php

namespace App\Http\Controllers\Api;

use App\Services\ServicioGeminiPlano;
use App\Services\ServicioPresupuestoPlano;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\Response;
use Throwable;

class PresupuestoPlanoController extends ApiController
{
    public function __construct(
        private readonly ServicioGeminiPlano $gemini,
        private readonly ServicioPresupuestoPlano $presupuestos,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        $consulta = DB::table('analisis_planos')
            ->join('obras', 'obras.id', '=', 'analisis_planos.obra_id')
            ->whereNull('analisis_planos.archived_at')
            ->select(
                'analisis_planos.id',
                'analisis_planos.obra_id',
                'analisis_planos.nombre',
                'analisis_planos.archivo_nombre',
                'analisis_planos.mime_type',
                'analisis_planos.archivo_tamano',
                'analisis_planos.escala',
                'analisis_planos.medida_referencia_m',
                'analisis_planos.descripcion_referencia',
                'analisis_planos.estado',
                'analisis_planos.modelo_ia',
                'analisis_planos.respuesta_ia',
                'analisis_planos.error_ia',
                'analisis_planos.version',
                'analisis_planos.confirmado_at',
                'analisis_planos.created_at',
                'analisis_planos.updated_at',
                'obras.nombre as obra',
            );

        if ($request->filled('obraId')) {
            $consulta->where('analisis_planos.obra_id', $request->integer('obraId'));
        }
        if ($request->filled('estado')) {
            $consulta->where('analisis_planos.estado', $request->string('estado')->toString());
        }
        if ($request->filled('desde')) {
            $consulta->whereDate('analisis_planos.created_at', '>=', $request->date('desde'));
        }
        if ($request->filled('hasta')) {
            $consulta->whereDate('analisis_planos.created_at', '<=', $request->date('hasta'));
        }
        if ($request->filled('busqueda')) {
            $termino = '%'.strtolower(trim($request->string('busqueda')->toString())).'%';
            $consulta->where(function ($filtro) use ($termino): void {
                $filtro->whereRaw('LOWER(analisis_planos.nombre) LIKE ?', [$termino])
                    ->orWhereRaw('LOWER(analisis_planos.archivo_nombre) LIKE ?', [$termino])
                    ->orWhereRaw('LOWER(obras.nombre) LIKE ?', [$termino]);
            });
        }

        $resumen = null;
        if ($request->boolean('paginar')) {
            $resumenConsulta = clone $consulta;
            $resumen = $resumenConsulta
                ->select([])
                ->selectRaw('COUNT(analisis_planos.id) as total_registros')
                ->selectRaw("SUM(CASE WHEN analisis_planos.estado = 'revision' THEN 1 ELSE 0 END) as revision")
                ->selectRaw("SUM(CASE WHEN analisis_planos.estado IN ('confirmado', 'presupuesto_generado') THEN 1 ELSE 0 END) as confirmados")
                ->selectRaw("SUM(CASE WHEN analisis_planos.estado = 'presupuesto_generado' THEN 1 ELSE 0 END) as presupuestos")
                ->first();
        }

        $consulta->orderByDesc('analisis_planos.id');
        $pagina = null;
        $analisis = $request->boolean('paginar')
            ? collect(($pagina = $consulta->paginate($this->porPagina($request)))->items())
            : $consulta->get();
        $this->adjuntarRelaciones($analisis);
        $items = $analisis->map(fn (object $item): array => $this->presentar($item))->values();

        if (! $pagina) {
            return $this->ok($items);
        }

        $datos = $this->listadoPaginado($pagina, $items);
        $datos['resumen'] = [
            'totalRegistros' => (int) $resumen->total_registros,
            'revision' => (int) $resumen->revision,
            'confirmados' => (int) $resumen->confirmados,
            'presupuestos' => (int) $resumen->presupuestos,
        ];

        return $this->ok($datos);
    }

    public function show(int $id): JsonResponse
    {
        $analisis = $this->buscar($id);
        if (! $analisis) {
            return $this->error('Analisis de plano no encontrado.', 404);
        }

        $coleccion = collect([$analisis]);
        $this->adjuntarRelaciones($coleccion);

        return $this->ok($this->presentar($coleccion->first()));
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'obraId' => ['required', 'integer', Rule::exists('obras', 'id')->whereNull('archived_at')],
            'nombre' => ['required', 'string', 'max:180'],
            'archivo' => ['required', 'file', 'mimes:jpg,jpeg,png,webp,pdf', 'max:10240'],
            'escala' => ['nullable', 'string', 'max:30'],
            'medidaReferenciaM' => ['nullable', 'numeric', 'gt:0', 'max:10000'],
            'descripcionReferencia' => ['nullable', 'string', 'max:220'],
        ]);
        $this->validarReferencia($datos);

        $archivo = $request->file('archivo');
        $contenido = file_get_contents($archivo->getRealPath());
        if ($contenido === false) {
            return $this->error('No se pudo leer el archivo seleccionado.', 422);
        }

        $id = DB::table('analisis_planos')->insertGetId([
            'obra_id' => $datos['obraId'],
            'creado_por_id' => $request->attributes->get('usuario_autenticado')?->id,
            'nombre' => trim($datos['nombre']),
            'archivo_nombre' => $archivo->getClientOriginalName(),
            'mime_type' => $archivo->getMimeType() ?: $archivo->getClientMimeType(),
            'archivo_tamano' => strlen($contenido),
            'archivo_contenido' => $contenido,
            'escala' => $this->textoOpcional($datos['escala'] ?? null),
            'medida_referencia_m' => $datos['medidaReferenciaM'] ?? null,
            'descripcion_referencia' => $this->textoOpcional($datos['descripcionReferencia'] ?? null),
            'estado' => 'procesando',
            'version' => 1,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ejecutarAnalisis($id, true);
    }

    public function reanalizar(int $id): JsonResponse
    {
        $analisis = $this->buscar($id, true);
        if (! $analisis) {
            return $this->error('Analisis de plano no encontrado.', 404);
        }
        if (! in_array($analisis->estado, ['revision', 'error'], true)) {
            return $this->error('Los metrados confirmados no se pueden reemplazar. Crea una nueva version del plano.', 409);
        }

        DB::table('analisis_planos')->where('id', $id)->update([
            'estado' => 'procesando',
            'error_ia' => null,
            'updated_at' => now(),
        ]);

        return $this->ejecutarAnalisis($id);
    }

    public function actualizarMetrados(Request $request, int $id): JsonResponse
    {
        $analisis = $this->buscar($id);
        if (! $analisis) {
            return $this->error('Analisis de plano no encontrado.', 404);
        }
        if ($analisis->estado !== 'revision') {
            return $this->error('Solo puedes editar metrados durante la etapa de revision.', 409);
        }

        $datos = $request->validate([
            'metrados' => ['required', 'array', 'min:1', 'max:500'],
            'metrados.*.tipo' => ['required', Rule::in(['ambiente', 'muro', 'piso', 'techo', 'puerta', 'ventana', 'otro'])],
            'metrados.*.nombre' => ['required', 'string', 'max:180'],
            'metrados.*.largoM' => ['nullable', 'numeric', 'min:0', 'max:10000'],
            'metrados.*.anchoM' => ['nullable', 'numeric', 'min:0', 'max:10000'],
            'metrados.*.altoM' => ['nullable', 'numeric', 'min:0', 'max:1000'],
            'metrados.*.cantidad' => ['required', 'numeric', 'gt:0', 'max:100000'],
            'metrados.*.perimetroM' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'metrados.*.areaM2' => ['nullable', 'numeric', 'min:0', 'max:100000000'],
            'metrados.*.volumenM3' => ['nullable', 'numeric', 'min:0', 'max:100000000'],
            'metrados.*.confianza' => ['nullable', 'numeric', 'min:0', 'max:100'],
            'metrados.*.incluido' => ['required', 'boolean'],
            'metrados.*.observacion' => ['nullable', 'string', 'max:1000'],
            'metrados.*.geometria' => ['nullable', 'array', 'size:4'],
            'metrados.*.geometria.*' => ['numeric', 'min:0', 'max:1000'],
        ]);

        DB::transaction(function () use ($id, $datos): void {
            DB::table('metrados_plano')->where('analisis_plano_id', $id)->delete();
            $this->insertarMetrados($id, $datos['metrados'], true);
            DB::table('analisis_planos')->where('id', $id)->update(['updated_at' => now()]);
        });

        return $this->show($id);
    }

    public function confirmar(int $id): JsonResponse
    {
        $analisis = $this->buscar($id);
        if (! $analisis) {
            return $this->error('Analisis de plano no encontrado.', 404);
        }
        if ($analisis->estado !== 'revision') {
            return $this->error('Este analisis no esta disponible para confirmacion.', 409);
        }

        $incluidos = DB::table('metrados_plano')
            ->where('analisis_plano_id', $id)
            ->where('incluido', true)
            ->get();
        if ($incluidos->isEmpty()) {
            throw ValidationException::withMessages(['metrados' => 'Incluye al menos un metrado antes de confirmar.']);
        }

        $sinMedida = $incluidos->first(fn (object $metrado): bool => max(
            (float) ($metrado->cantidad ?? 0),
            (float) ($metrado->perimetro_m ?? 0),
            (float) ($metrado->area_m2 ?? 0),
            (float) ($metrado->volumen_m3 ?? 0),
        ) <= 0);
        if ($sinMedida) {
            throw ValidationException::withMessages(['metrados' => "El metrado {$sinMedida->nombre} no tiene una cantidad valida."]);
        }

        DB::table('analisis_planos')->where('id', $id)->update([
            'estado' => 'confirmado',
            'confirmado_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->show($id);
    }

    public function generarPresupuesto(int $id): JsonResponse
    {
        $analisis = $this->buscar($id);
        if (! $analisis) {
            return $this->error('Analisis de plano no encontrado.', 404);
        }
        if (! in_array($analisis->estado, ['confirmado', 'presupuesto_generado'], true)) {
            return $this->error('Confirma los metrados antes de generar el presupuesto.', 409);
        }

        $existente = DB::table('presupuestos_planos')->where('analisis_plano_id', $id)->first();
        if ($existente) {
            return $this->show($id);
        }

        $metrados = DB::table('metrados_plano')
            ->where('analisis_plano_id', $id)
            ->orderBy('orden')
            ->get()
            ->all();
        $partidas = $this->presupuestos->partidas($metrados);
        if ($partidas === []) {
            return $this->error('Los metrados confirmados no permiten generar partidas. Revisa sus cantidades.', 422);
        }

        DB::transaction(function () use ($analisis, $partidas): void {
            $presupuestoId = DB::table('presupuestos_planos')->insertGetId([
                'analisis_plano_id' => $analisis->id,
                'obra_id' => $analisis->obra_id,
                'version' => $analisis->version,
                'estado' => 'borrador',
                'igv_pct' => 18,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            $this->insertarPartidas($presupuestoId, $partidas);
            DB::table('analisis_planos')->where('id', $analisis->id)->update([
                'estado' => 'presupuesto_generado',
                'updated_at' => now(),
            ]);
        });

        return $this->show($id);
    }

    public function actualizarPresupuesto(Request $request, int $id): JsonResponse
    {
        $presupuesto = DB::table('presupuestos_planos')->where('id', $id)->first();
        if (! $presupuesto) {
            return $this->error('Presupuesto no encontrado.', 404);
        }
        if ($presupuesto->estado === 'confirmado') {
            return $this->error('El presupuesto confirmado no se puede modificar. Genera una nueva version del plano.', 409);
        }

        $datos = $request->validate([
            'estado' => ['required', Rule::in(['borrador', 'confirmado'])],
            'gastosGeneralesPct' => ['required', 'numeric', 'min:0', 'max:100'],
            'utilidadPct' => ['required', 'numeric', 'min:0', 'max:100'],
            'igvPct' => ['required', 'numeric', 'min:0', 'max:100'],
            'partidas' => ['required', 'array', 'min:1', 'max:1000'],
            'partidas.*.metradoId' => ['nullable', 'integer', 'exists:metrados_plano,id'],
            'partidas.*.codigo' => ['required', 'string', 'max:30'],
            'partidas.*.categoria' => ['required', 'string', 'max:100'],
            'partidas.*.descripcion' => ['required', 'string', 'max:240'],
            'partidas.*.unidad' => ['required', 'string', 'max:20'],
            'partidas.*.metrado' => ['required', 'numeric', 'gt:0', 'max:100000000'],
            'partidas.*.precioUnitario' => ['required', 'numeric', 'min:0', 'max:100000000'],
            'partidas.*.observacion' => ['nullable', 'string', 'max:1000'],
        ]);

        $metradosReferenciados = collect($datos['partidas'])
            ->pluck('metradoId')
            ->filter(fn (mixed $metradoId): bool => $metradoId !== null)
            ->unique()
            ->values();
        if ($metradosReferenciados->isNotEmpty()) {
            $metradosDelAnalisis = DB::table('metrados_plano')
                ->where('analisis_plano_id', $presupuesto->analisis_plano_id)
                ->whereIn('id', $metradosReferenciados->all())
                ->count();
            if ($metradosDelAnalisis !== $metradosReferenciados->count()) {
                throw ValidationException::withMessages([
                    'partidas' => 'Una partida referencia un metrado que no pertenece a este analisis.',
                ]);
            }
        }

        if ($datos['estado'] === 'confirmado') {
            $sinPrecio = collect($datos['partidas'])->first(fn (array $partida): bool => (float) $partida['precioUnitario'] <= 0);
            if ($sinPrecio) {
                throw ValidationException::withMessages(['partidas' => 'Completa todos los precios unitarios antes de confirmar el presupuesto.']);
            }
        }

        $partidas = collect($datos['partidas'])->map(fn (array $partida, int $indice): array => [
            'metrado_plano_id' => $partida['metradoId'] ?? null,
            'codigo' => trim($partida['codigo']),
            'categoria' => trim($partida['categoria']),
            'descripcion' => trim($partida['descripcion']),
            'unidad' => trim($partida['unidad']),
            'metrado' => round((float) $partida['metrado'], 3),
            'precio_unitario' => round((float) $partida['precioUnitario'], 2),
            'subtotal' => round((float) $partida['metrado'] * (float) $partida['precioUnitario'], 2),
            'observacion' => $this->textoOpcional($partida['observacion'] ?? null),
            'orden' => $indice + 1,
        ])->all();
        $totales = $this->presupuestos->totales(
            $partidas,
            (float) $datos['gastosGeneralesPct'],
            (float) $datos['utilidadPct'],
            (float) $datos['igvPct'],
        );

        DB::transaction(function () use ($id, $datos, $partidas, $totales): void {
            DB::table('presupuestos_planos')->where('id', $id)->update([
                'estado' => $datos['estado'],
                'gastos_generales_pct' => $datos['gastosGeneralesPct'],
                'utilidad_pct' => $datos['utilidadPct'],
                'igv_pct' => $datos['igvPct'],
                ...$totales,
                'confirmado_at' => $datos['estado'] === 'confirmado' ? now() : null,
                'updated_at' => now(),
            ]);
            DB::table('partidas_presupuesto_plano')->where('presupuesto_plano_id', $id)->delete();
            $this->insertarPartidas($id, $partidas);
        });

        return $this->show((int) $presupuesto->analisis_plano_id);
    }

    public function archivo(int $id): Response|JsonResponse
    {
        $archivo = DB::table('analisis_planos')
            ->where('id', $id)
            ->whereNull('archived_at')
            ->select('archivo_nombre', 'mime_type', 'archivo_contenido')
            ->first();
        if (! $archivo) {
            return $this->error('Archivo de plano no encontrado.', 404);
        }

        $contenido = $this->contenidoBinario($archivo->archivo_contenido);

        return response($contenido, 200, [
            'Content-Type' => $archivo->mime_type,
            'Content-Length' => (string) strlen($contenido),
            'Content-Disposition' => 'inline; filename="'.str_replace('"', '', $archivo->archivo_nombre).'"',
            'Cache-Control' => 'private, max-age=300',
        ]);
    }

    public function archivar(int $id): JsonResponse
    {
        $actualizados = DB::table('analisis_planos')->where('id', $id)->whereNull('archived_at')->update([
            'archived_at' => now(),
            'updated_at' => now(),
        ]);
        if (! $actualizados) {
            return $this->error('Analisis de plano no encontrado.', 404);
        }

        return $this->ok(null, 'Analisis archivado. El plano, los metrados y el presupuesto se conservaron.');
    }

    private function ejecutarAnalisis(int $id, bool $creado = false): JsonResponse
    {
        $analisis = $this->buscar($id, true);
        try {
            $resultado = $this->gemini->analizar(
                $this->contenidoBinario($analisis->archivo_contenido),
                $analisis->mime_type,
                $analisis->escala,
                $analisis->medida_referencia_m === null ? null : (float) $analisis->medida_referencia_m,
                $analisis->descripcion_referencia,
            );

            DB::transaction(function () use ($id, $resultado): void {
                DB::table('metrados_plano')->where('analisis_plano_id', $id)->delete();
                $this->insertarMetrados($id, $resultado['metrados']);
                DB::table('analisis_planos')->where('id', $id)->update([
                    'estado' => 'revision',
                    'modelo_ia' => $resultado['modelo'],
                    'respuesta_ia' => json_encode($resultado['datos'], JSON_UNESCAPED_UNICODE),
                    'error_ia' => null,
                    'updated_at' => now(),
                ]);
            });
        } catch (Throwable $exception) {
            report($exception);
            DB::table('analisis_planos')->where('id', $id)->update([
                'estado' => 'error',
                'error_ia' => $exception->getMessage(),
                'updated_at' => now(),
            ]);

            return $this->error($exception->getMessage(), str_contains($exception->getMessage(), 'configurado') ? 503 : 502);
        }

        $respuesta = $this->show($id);
        return $creado
            ? response()->json($respuesta->getData(true), 201)
            : $respuesta;
    }

    private function validarReferencia(array $datos): void
    {
        if ($this->textoOpcional($datos['escala'] ?? null) === null && ! isset($datos['medidaReferenciaM'])) {
            throw ValidationException::withMessages([
                'escala' => 'Indica la escala del plano o una medida real de referencia.',
                'medidaReferenciaM' => 'Indica una medida real si el plano no tiene escala.',
            ]);
        }
    }

    private function insertarMetrados(int $analisisId, array $metrados, bool $editados = false): void
    {
        foreach ($metrados as $indice => $metrado) {
            DB::table('metrados_plano')->insert([
                'analisis_plano_id' => $analisisId,
                'tipo' => $metrado['tipo'],
                'nombre' => trim($metrado['nombre']),
                'largo_m' => $metrado['largo_m'] ?? $metrado['largoM'] ?? null,
                'ancho_m' => $metrado['ancho_m'] ?? $metrado['anchoM'] ?? null,
                'alto_m' => $metrado['alto_m'] ?? $metrado['altoM'] ?? null,
                'cantidad' => $metrado['cantidad'],
                'perimetro_m' => $metrado['perimetro_m'] ?? $metrado['perimetroM'] ?? null,
                'area_m2' => $metrado['area_m2'] ?? $metrado['areaM2'] ?? null,
                'volumen_m3' => $metrado['volumen_m3'] ?? $metrado['volumenM3'] ?? null,
                'confianza' => $metrado['confianza'] ?? null,
                'fuente' => $editados ? 'editado' : ($metrado['fuente'] ?? 'ia'),
                'incluido' => $metrado['incluido'] ?? true,
                'observacion' => $this->textoOpcional($metrado['observacion'] ?? null),
                'geometria' => isset($metrado['geometria']) ? json_encode($metrado['geometria']) : null,
                'orden' => $metrado['orden'] ?? $indice + 1,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    private function insertarPartidas(int $presupuestoId, array $partidas): void
    {
        foreach ($partidas as $partida) {
            DB::table('partidas_presupuesto_plano')->insert([
                'presupuesto_plano_id' => $presupuestoId,
                ...$partida,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    private function buscar(int $id, bool $conArchivo = false): ?object
    {
        $campos = [
            'analisis_planos.id', 'analisis_planos.obra_id', 'analisis_planos.nombre',
            'analisis_planos.archivo_nombre', 'analisis_planos.mime_type', 'analisis_planos.archivo_tamano',
            'analisis_planos.escala', 'analisis_planos.medida_referencia_m', 'analisis_planos.descripcion_referencia',
            'analisis_planos.estado', 'analisis_planos.modelo_ia', 'analisis_planos.respuesta_ia',
            'analisis_planos.error_ia', 'analisis_planos.version', 'analisis_planos.confirmado_at',
            'analisis_planos.created_at', 'analisis_planos.updated_at', 'obras.nombre as obra',
        ];
        if ($conArchivo) {
            $campos[] = 'analisis_planos.archivo_contenido';
        }

        return DB::table('analisis_planos')
            ->join('obras', 'obras.id', '=', 'analisis_planos.obra_id')
            ->where('analisis_planos.id', $id)
            ->whereNull('analisis_planos.archived_at')
            ->select($campos)
            ->first();
    }

    private function adjuntarRelaciones($analisis): void
    {
        $ids = $analisis->pluck('id');
        $metrados = DB::table('metrados_plano')->whereIn('analisis_plano_id', $ids)->orderBy('orden')->get()->groupBy('analisis_plano_id');
        $presupuestos = DB::table('presupuestos_planos')->whereIn('analisis_plano_id', $ids)->get()->keyBy('analisis_plano_id');
        $partidas = DB::table('partidas_presupuesto_plano')
            ->whereIn('presupuesto_plano_id', $presupuestos->pluck('id'))
            ->orderBy('orden')
            ->get()
            ->groupBy('presupuesto_plano_id');

        foreach ($analisis as $item) {
            $item->metrados = $metrados->get($item->id, collect());
            $item->presupuesto = $presupuestos->get($item->id);
            if ($item->presupuesto) {
                $item->presupuesto->partidas = $partidas->get($item->presupuesto->id, collect());
            }
        }
    }

    private function presentar(object $analisis): array
    {
        $respuestaIa = $this->jsonValor($analisis->respuesta_ia ?? null);

        return [
            'id' => (int) $analisis->id,
            'obraId' => (int) $analisis->obra_id,
            'obra' => $analisis->obra,
            'nombre' => $analisis->nombre,
            'archivoNombre' => $analisis->archivo_nombre,
            'mimeType' => $analisis->mime_type,
            'archivoTamano' => (int) $analisis->archivo_tamano,
            'escala' => $analisis->escala,
            'medidaReferenciaM' => $analisis->medida_referencia_m === null ? null : (float) $analisis->medida_referencia_m,
            'descripcionReferencia' => $analisis->descripcion_referencia,
            'estado' => $analisis->estado,
            'modeloIa' => $analisis->modelo_ia,
            'resumenIa' => $respuestaIa['resumen'] ?? null,
            'requiereRevision' => (bool) ($respuestaIa['requiereRevision'] ?? false),
            'advertencias' => $respuestaIa['advertencias'] ?? [],
            'errorIa' => $analisis->error_ia,
            'version' => (int) $analisis->version,
            'confirmadoEn' => $analisis->confirmado_at,
            'creadoEn' => $analisis->created_at,
            'actualizadoEn' => $analisis->updated_at,
            'metrados' => collect($analisis->metrados ?? [])->map(fn (object $metrado): array => [
                'id' => (int) $metrado->id,
                'tipo' => $metrado->tipo,
                'nombre' => $metrado->nombre,
                'largoM' => $this->floatNullable($metrado->largo_m),
                'anchoM' => $this->floatNullable($metrado->ancho_m),
                'altoM' => $this->floatNullable($metrado->alto_m),
                'cantidad' => (float) $metrado->cantidad,
                'perimetroM' => $this->floatNullable($metrado->perimetro_m),
                'areaM2' => $this->floatNullable($metrado->area_m2),
                'volumenM3' => $this->floatNullable($metrado->volumen_m3),
                'confianza' => $this->floatNullable($metrado->confianza),
                'fuente' => $metrado->fuente,
                'incluido' => (bool) $metrado->incluido,
                'observacion' => $metrado->observacion,
                'geometria' => $this->jsonValor($metrado->geometria),
            ])->values(),
            'presupuesto' => $this->presentarPresupuesto($analisis->presupuesto ?? null),
        ];
    }

    private function presentarPresupuesto(?object $presupuesto): ?array
    {
        if (! $presupuesto) {
            return null;
        }

        return [
            'id' => (int) $presupuesto->id,
            'version' => (int) $presupuesto->version,
            'estado' => $presupuesto->estado,
            'costoDirecto' => (float) $presupuesto->costo_directo,
            'gastosGeneralesPct' => (float) $presupuesto->gastos_generales_pct,
            'gastosGenerales' => (float) $presupuesto->gastos_generales,
            'utilidadPct' => (float) $presupuesto->utilidad_pct,
            'utilidad' => (float) $presupuesto->utilidad,
            'igvPct' => (float) $presupuesto->igv_pct,
            'igv' => (float) $presupuesto->igv,
            'total' => (float) $presupuesto->total,
            'confirmadoEn' => $presupuesto->confirmado_at,
            'partidas' => collect($presupuesto->partidas ?? [])->map(fn (object $partida): array => [
                'id' => (int) $partida->id,
                'metradoId' => $partida->metrado_plano_id === null ? null : (int) $partida->metrado_plano_id,
                'codigo' => $partida->codigo,
                'categoria' => $partida->categoria,
                'descripcion' => $partida->descripcion,
                'unidad' => $partida->unidad,
                'metrado' => (float) $partida->metrado,
                'precioUnitario' => (float) $partida->precio_unitario,
                'subtotal' => (float) $partida->subtotal,
                'observacion' => $partida->observacion,
            ])->values(),
        ];
    }

    private function contenidoBinario(mixed $contenido): string
    {
        if (is_resource($contenido)) {
            $valor = stream_get_contents($contenido);
            return $valor === false ? '' : $valor;
        }

        return (string) $contenido;
    }

    private function jsonValor(mixed $valor): array
    {
        if (is_array($valor)) {
            return $valor;
        }
        if (! is_string($valor) || $valor === '') {
            return [];
        }

        $decodificado = json_decode($valor, true);
        return is_array($decodificado) ? $decodificado : [];
    }

    private function floatNullable(mixed $valor): ?float
    {
        return $valor === null ? null : (float) $valor;
    }

    private function textoOpcional(mixed $valor): ?string
    {
        $texto = trim((string) $valor);
        return $texto === '' ? null : $texto;
    }
}

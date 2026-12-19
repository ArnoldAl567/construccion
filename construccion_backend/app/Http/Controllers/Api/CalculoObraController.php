<?php

namespace App\Http\Controllers\Api;

use App\Services\ServicioCalculoObra;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CalculoObraController extends ApiController
{
    public function __construct(private readonly ServicioCalculoObra $calculadora)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $consulta = DB::table('calculos_obra')
            ->leftJoin('obras', 'obras.id', '=', 'calculos_obra.obra_id')
            ->leftJoin('trabajos_adicionales', 'trabajos_adicionales.id', '=', 'calculos_obra.trabajo_adicional_id')
            ->whereNull('calculos_obra.archived_at')
            ->select(
                'calculos_obra.*',
                'obras.nombre as obra',
                'trabajos_adicionales.descripcion as trabajo_adicional',
            );

        if ($request->filled('obraId')) {
            $consulta->where('calculos_obra.obra_id', $request->integer('obraId'));
        }
        if ($request->filled('tipo')) {
            $consulta->where('calculos_obra.tipo', $request->string('tipo')->toString());
        }

        $registros = $consulta
            ->orderByDesc('calculos_obra.id')
            ->get();
        $materiales = DB::table('calculo_materiales')
            ->whereIn('calculo_obra_id', $registros->pluck('id'))
            ->orderBy('orden')
            ->get()
            ->groupBy('calculo_obra_id');

        return $this->ok($registros->map(
            fn (object $registro): array => $this->presentar($registro, $materiales->get($registro->id, collect())->all()),
        ));
    }

    public function simulate(Request $request): JsonResponse
    {
        $datos = $this->validatedData($request, false);

        return $this->ok($this->calculadora->calcular($datos['tipo'], $datos['parametros']));
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $this->validatedData($request);
        $resultado = $this->calculadora->calcular($datos['tipo'], $datos['parametros']);

        DB::transaction(function () use ($datos, $resultado): void {
            $id = DB::table('calculos_obra')->insertGetId($this->persistenceData($datos, $resultado, true));
            $this->guardarMateriales($id, $resultado['materiales']);
        });

        return $this->ok(null, 'Calculo guardado correctamente.', 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $registro = DB::table('calculos_obra')->where('id', $id)->whereNull('archived_at')->first();
        if (! $registro) {
            return $this->error('Calculo no encontrado.', 404);
        }

        $datos = $this->validatedData($request);
        $resultado = $this->calculadora->calcular($datos['tipo'], $datos['parametros']);
        DB::transaction(function () use ($id, $datos, $resultado): void {
            DB::table('calculos_obra')->where('id', $id)->update($this->persistenceData($datos, $resultado));
            DB::table('calculo_materiales')->where('calculo_obra_id', $id)->delete();
            $this->guardarMateriales($id, $resultado['materiales']);
        });

        return $this->ok(null, 'Calculo actualizado correctamente.');
    }

    public function destroy(int $id): JsonResponse
    {
        $actualizados = DB::table('calculos_obra')
            ->where('id', $id)
            ->whereNull('archived_at')
            ->update(['archived_at' => now(), 'updated_at' => now()]);
        if (! $actualizados) {
            return $this->error('Calculo no encontrado.', 404);
        }

        return $this->ok(null, 'Calculo archivado. La estimacion historica se conserva.');
    }

    private function validatedData(Request $request, bool $includeMetadata = true): array
    {
        $rules = [
            'tipo' => ['required', Rule::in(['asentado_ladrillo', 'tarrajeo'])],
            'parametros' => ['required', 'array'],
            'parametros.largoM' => ['required', 'numeric', 'gt:0', 'max:1000'],
            'parametros.altoM' => ['required', 'numeric', 'gt:0', 'max:100'],
            'parametros.areaVanosM2' => ['required', 'numeric', 'min:0'],
            'parametros.desperdicioPct' => ['required', 'numeric', 'min:0', 'max:30'],
            'parametros.proporcionArena' => ['required', 'numeric', 'min:1', 'max:12'],
            'parametros.precioArena' => ['nullable', 'numeric', 'min:0'],
            'parametros.precioCemento' => ['nullable', 'numeric', 'min:0'],
        ];

        if ($request->input('tipo') === 'asentado_ladrillo') {
            $rules = [
                ...$rules,
                'parametros.tipoLadrillo' => ['required', 'string', 'max:80'],
                'parametros.largoLadrilloCm' => ['required', 'numeric', 'gt:0', 'max:100'],
                'parametros.altoLadrilloCm' => ['required', 'numeric', 'gt:0', 'max:100'],
                'parametros.anchoLadrilloCm' => ['required', 'numeric', 'gt:0', 'max:100'],
                'parametros.juntaCm' => ['required', 'numeric', 'min:0.1', 'max:5'],
                'parametros.precioLadrillo' => ['nullable', 'numeric', 'min:0'],
            ];
        } else {
            $rules = [
                ...$rules,
                'parametros.caras' => ['required', 'integer', Rule::in([1, 2])],
                'parametros.espesorCm' => ['required', 'numeric', 'min:0.5', 'max:5'],
            ];
        }

        if ($includeMetadata) {
            $rules = [
                ...$rules,
                'nombre' => ['nullable', 'string', 'max:180'],
                'obraId' => ['nullable', 'integer', Rule::exists('obras', 'id')->whereNull('archived_at')],
                'trabajoAdicionalId' => ['nullable', 'integer', Rule::exists('trabajos_adicionales', 'id')->whereNull('archived_at')],
                'observacion' => ['nullable', 'string', 'max:1000'],
            ];
        }

        $datos = $request->validate($rules);
        $this->validarRelacionAdicional($datos);

        return $datos;
    }

    private function validarRelacionAdicional(array $datos): void
    {
        $adicionalId = $datos['trabajoAdicionalId'] ?? null;
        if (! $adicionalId) {
            return;
        }
        if (empty($datos['obraId'])) {
            throw ValidationException::withMessages([
                'obraId' => ['Selecciona la obra a la que pertenece el trabajo adicional.'],
            ]);
        }

        $coincide = DB::table('trabajos_adicionales')
            ->where('id', $adicionalId)
            ->where('obra_id', $datos['obraId'])
            ->whereNull('archived_at')
            ->exists();
        if (! $coincide) {
            throw ValidationException::withMessages([
                'trabajoAdicionalId' => ['El trabajo adicional no pertenece a la obra seleccionada.'],
            ]);
        }
    }

    private function persistenceData(array $datos, array $resultado, bool $new = false): array
    {
        $tipoEtiqueta = $resultado['tipoEtiqueta'];

        return [
            'obra_id' => $datos['obraId'] ?? null,
            'trabajo_adicional_id' => $datos['trabajoAdicionalId'] ?? null,
            'tipo' => $datos['tipo'],
            'nombre' => trim($datos['nombre'] ?? '') ?: "{$tipoEtiqueta} - ".now()->format('d/m/Y H:i'),
            'parametros' => json_encode($datos['parametros'], JSON_UNESCAPED_UNICODE),
            'resultados' => json_encode(collect($resultado)->except('materiales')->all(), JSON_UNESCAPED_UNICODE),
            'version_formula' => $resultado['versionFormula'],
            'costo_estimado' => $resultado['costoEstimado'],
            'observacion' => $datos['observacion'] ?? null,
            ...($new ? ['created_at' => now()] : []),
            'updated_at' => now(),
        ];
    }

    private function guardarMateriales(int $calculoId, array $materiales): void
    {
        foreach ($materiales as $orden => $material) {
            DB::table('calculo_materiales')->insert([
                'calculo_obra_id' => $calculoId,
                'material' => $material['material'],
                'unidad' => $material['unidad'],
                'cantidad' => $material['cantidad'],
                'precio_unitario' => $material['precioUnitario'],
                'costo_estimado' => $material['costoEstimado'],
                'orden' => $orden,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    private function presentar(object $registro, array $materiales): array
    {
        $resultado = json_decode($registro->resultados, true, flags: JSON_THROW_ON_ERROR);

        return [
            'id' => (int) $registro->id,
            'obraId' => $registro->obra_id ? (int) $registro->obra_id : null,
            'obra' => $registro->obra,
            'trabajoAdicionalId' => $registro->trabajo_adicional_id ? (int) $registro->trabajo_adicional_id : null,
            'trabajoAdicional' => $registro->trabajo_adicional,
            'tipo' => $registro->tipo,
            'tipoEtiqueta' => $resultado['tipoEtiqueta'],
            'nombre' => $registro->nombre,
            'parametros' => json_decode($registro->parametros, true, flags: JSON_THROW_ON_ERROR),
            'resultado' => [
                ...$resultado,
                'materiales' => array_map(fn (object $material): array => [
                    'material' => $material->material,
                    'unidad' => $material->unidad,
                    'cantidad' => (float) $material->cantidad,
                    'precioUnitario' => $material->precio_unitario === null ? null : (float) $material->precio_unitario,
                    'costoEstimado' => (float) $material->costo_estimado,
                ], $materiales),
            ],
            'costoEstimado' => (float) $registro->costo_estimado,
            'observacion' => $registro->observacion,
            'creadoEn' => $registro->created_at,
            'actualizadoEn' => $registro->updated_at,
        ];
    }
}

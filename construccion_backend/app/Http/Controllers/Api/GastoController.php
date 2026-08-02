<?php

namespace App\Http\Controllers\Api;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class GastoController extends ApiController
{
    public function index(): JsonResponse
    {
        $gastos = DB::table('gastos')
            ->join('categorias_gasto', 'categorias_gasto.id', '=', 'gastos.categoria_gasto_id')
            ->select('gastos.*', 'categorias_gasto.nombre as categoria')
            ->orderByDesc('gastos.fecha')
            ->get()
            ->map(fn ($gasto) => [
                'id' => $gasto->id,
                'obraId' => $gasto->obra_id,
                'categoriaGastoId' => (int) $gasto->categoria_gasto_id,
                'categoria' => $gasto->categoria,
                'descripcion' => $gasto->descripcion,
                'monto' => (float) $gasto->monto,
                'fecha' => $gasto->fecha,
                'estado' => $gasto->estado,
            ]);

        return $this->ok($gastos);
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $this->validar($request);
        DB::transaction(function () use ($datos): void {
            DB::table('gastos')->insert($this->datosPersistencia($datos, true));
            DB::table('obras')->where('id', $datos['obraId'])->increment('gastos_acumulados', $datos['monto']);
        });

        return $this->ok(null, 'Gasto registrado correctamente.', 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $gasto = DB::table('gastos')->where('id', $id)->first();
        if (! $gasto) {
            return $this->error('Gasto no encontrado.', 404);
        }
        if (Str::lower($gasto->estado) === 'pagado') {
            return $this->error('El gasto ya fue pagado y no puede modificarse. Registra un movimiento de correccion para conservar el historial.', 422);
        }
        $datos = $this->validar($request);
        DB::transaction(function () use ($datos, $gasto, $id): void {
            DB::table('obras')->where('id', $gasto->obra_id)->decrement('gastos_acumulados', $gasto->monto);
            DB::table('gastos')->where('id', $id)->update($this->datosPersistencia($datos));
            DB::table('obras')->where('id', $datos['obraId'])->increment('gastos_acumulados', $datos['monto']);
        });

        return $this->ok(null, 'Gasto actualizado correctamente.');
    }

    public function actualizarEstado(Request $request, int $id): JsonResponse
    {
        $gasto = DB::table('gastos')->where('id', $id)->first();
        if (! $gasto) {
            return $this->error('Gasto no encontrado.', 404);
        }
        $datos = $request->validate(['estado' => ['required', Rule::in(['pendiente', 'pagado'])]]);
        if (Str::lower($gasto->estado) === 'pagado' && $datos['estado'] !== 'pagado') {
            return $this->error('Un gasto pagado forma parte del historial y no puede volver a Pendiente.', 422);
        }
        DB::table('gastos')->where('id', $id)->update(['estado' => $datos['estado'], 'updated_at' => now()]);

        return $this->ok(null, 'Estado del gasto actualizado correctamente.');
    }

    public function destroy(int $id): JsonResponse
    {
        $gasto = DB::table('gastos')->where('id', $id)->first();
        if (! $gasto) {
            return $this->error('Gasto no encontrado.', 404);
        }
        if (Str::lower($gasto->estado) === 'pagado') {
            return $this->error('El gasto esta pagado y no puede eliminarse porque forma parte del historial financiero.', 409);
        }
        DB::transaction(function () use ($gasto, $id): void {
            DB::table('gastos')->where('id', $id)->delete();
            DB::table('obras')->where('id', $gasto->obra_id)->decrement('gastos_acumulados', $gasto->monto);
        });

        return $this->ok(null, 'Gasto eliminado correctamente.');
    }

    private function validar(Request $request): array
    {
        return $request->validate([
            'obraId' => ['required', 'exists:obras,id'],
            'categoriaGastoId' => ['required', 'integer', 'exists:categorias_gasto,id'],
            'descripcion' => ['required', 'string', 'max:240'],
            'monto' => ['required', 'numeric', 'min:0.01'],
            'fecha' => ['required', 'date'],
            'estado' => ['required', Rule::in(['pendiente', 'pagado'])],
        ]);
    }

    private function datosPersistencia(array $datos, bool $nuevo = false): array
    {
        return [
            'obra_id' => $datos['obraId'],
            'categoria_gasto_id' => $datos['categoriaGastoId'],
            'descripcion' => $datos['descripcion'],
            'monto' => $datos['monto'],
            'fecha' => $datos['fecha'],
            'estado' => $datos['estado'],
            ...($nuevo ? ['created_at' => now()] : []),
            'updated_at' => now(),
        ];
    }
}

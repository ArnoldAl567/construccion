<?php

namespace App\Http\Controllers\Api;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class GastoController extends ApiController
{
    public function index(Request $request): JsonResponse
    {
        $consulta = DB::table('gastos')
            ->join('categorias_gasto', 'categorias_gasto.id', '=', 'gastos.categoria_gasto_id')
            ->leftJoin('trabajos_adicionales', 'trabajos_adicionales.id', '=', 'gastos.trabajo_adicional_id')
            ->select('gastos.*', 'categorias_gasto.nombre as categoria', 'trabajos_adicionales.descripcion as trabajo_adicional');

        if ($request->filled('obraId')) {
            $consulta->where('gastos.obra_id', $request->integer('obraId'));
        }
        if ($request->filled('categoriaId')) {
            $consulta->where('gastos.categoria_gasto_id', $request->integer('categoriaId'));
        }
        if ($request->filled('estado')) {
            $consulta->whereRaw('LOWER(gastos.estado) = ?', [Str::lower($request->string('estado')->toString())]);
        }
        if ($request->filled('desde')) {
            $consulta->whereDate('gastos.fecha', '>=', $request->date('desde'));
        }
        if ($request->filled('hasta')) {
            $consulta->whereDate('gastos.fecha', '<=', $request->date('hasta'));
        }
        if ($request->filled('busqueda')) {
            $termino = '%'.Str::lower(trim($request->string('busqueda')->toString())).'%';
            $consulta->where(function ($filtro) use ($termino): void {
                $filtro->whereRaw('LOWER(gastos.descripcion) LIKE ?', [$termino])
                    ->orWhereRaw('LOWER(categorias_gasto.nombre) LIKE ?', [$termino]);
            });
        }

        $resumen = null;
        if ($request->boolean('paginar')) {
            $resumenConsulta = clone $consulta;
            $resumen = $resumenConsulta
                ->select([])
                ->selectRaw('COUNT(gastos.id) as total_registros')
                ->selectRaw('COALESCE(SUM(gastos.monto), 0) as monto_total')
                ->selectRaw("COALESCE(SUM(CASE WHEN LOWER(gastos.estado) = 'pagado' THEN gastos.monto ELSE 0 END), 0) as monto_pagado")
                ->selectRaw("COALESCE(SUM(CASE WHEN LOWER(gastos.estado) = 'pendiente' THEN gastos.monto ELSE 0 END), 0) as monto_pendiente")
                ->selectRaw("SUM(CASE WHEN LOWER(gastos.estado) = 'pagado' THEN 1 ELSE 0 END) as cantidad_pagados")
                ->selectRaw("SUM(CASE WHEN LOWER(gastos.estado) = 'pendiente' THEN 1 ELSE 0 END) as cantidad_pendientes")
                ->first();
        }

        $consulta->orderByDesc('gastos.fecha')->orderByDesc('gastos.id');
        if ($request->boolean('paginar')) {
            $pagina = $consulta->paginate($this->porPagina($request));
            $items = collect($pagina->items())->map(fn ($gasto) => $this->presentar($gasto));
            $datos = $this->listadoPaginado($pagina, $items);
            $datos['resumen'] = [
                'totalRegistros' => (int) $resumen->total_registros,
                'montoTotal' => (float) $resumen->monto_total,
                'montoPagado' => (float) $resumen->monto_pagado,
                'montoPendiente' => (float) $resumen->monto_pendiente,
                'cantidadPagados' => (int) $resumen->cantidad_pagados,
                'cantidadPendientes' => (int) $resumen->cantidad_pendientes,
            ];

            return $this->ok($datos);
        }

        $gastos = $consulta->get()->map(fn ($gasto) => $this->presentar($gasto));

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
        $datos = $request->validate([
            'obraId' => ['required', Rule::exists('obras', 'id')->whereNull('archived_at')],
            'categoriaGastoId' => [
                'required',
                'integer',
                Rule::exists('categorias_gasto', 'id')->whereNull('archived_at'),
            ],
            'descripcion' => ['required', 'string', 'max:240'],
            'monto' => ['required', 'numeric', 'min:0.01'],
            'fecha' => ['required', 'date'],
            'estado' => ['required', Rule::in(['pendiente', 'pagado'])],
            'trabajoAdicionalId' => ['nullable', 'integer', 'exists:trabajos_adicionales,id'],
        ]);

        if (! empty($datos['trabajoAdicionalId'])) {
            $adicionalValido = DB::table('trabajos_adicionales')
                ->where('id', $datos['trabajoAdicionalId'])
                ->where('obra_id', $datos['obraId'])
                ->whereNull('archived_at')
                ->whereRaw('LOWER(estado) = ?', ['aprobado'])
                ->exists();
            if (! $adicionalValido) {
                throw \Illuminate\Validation\ValidationException::withMessages([
                    'trabajoAdicionalId' => ['El adicional debe estar aprobado y pertenecer a la obra seleccionada.'],
                ]);
            }
        }

        return $datos;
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
            'trabajo_adicional_id' => $datos['trabajoAdicionalId'] ?? null,
            ...($nuevo ? ['created_at' => now()] : []),
            'updated_at' => now(),
        ];
    }

    private function presentar(object $gasto): array
    {
        return [
            'id' => $gasto->id,
            'obraId' => $gasto->obra_id,
            'categoriaGastoId' => (int) $gasto->categoria_gasto_id,
            'categoria' => $gasto->categoria,
            'descripcion' => $gasto->descripcion,
            'monto' => (float) $gasto->monto,
            'fecha' => $gasto->fecha,
            'estado' => $gasto->estado,
            'trabajoAdicionalId' => $gasto->trabajo_adicional_id
                ? (int) $gasto->trabajo_adicional_id
                : null,
            'trabajoAdicional' => $gasto->trabajo_adicional,
        ];
    }
}

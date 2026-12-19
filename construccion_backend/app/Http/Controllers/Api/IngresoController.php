<?php

namespace App\Http\Controllers\Api;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class IngresoController extends ApiController
{
    public function index(Request $request): JsonResponse
    {
        $consulta = DB::table('ingresos')
            ->join('clientes', 'clientes.id', '=', 'ingresos.cliente_id')
            ->join('tipos_ingreso', 'tipos_ingreso.id', '=', 'ingresos.tipo_ingreso_id')
            ->leftJoin('trabajos_adicionales', 'trabajos_adicionales.id', '=', 'ingresos.trabajo_adicional_id')
            ->select(
                'ingresos.*',
                'clientes.razon_social as cliente',
                'tipos_ingreso.nombre as tipo',
                'trabajos_adicionales.descripcion as trabajo_adicional',
            );

        if ($request->filled('obraId')) {
            $consulta->where('ingresos.obra_id', $request->integer('obraId'));
        }
        if ($request->filled('clienteId')) {
            $consulta->where('ingresos.cliente_id', $request->integer('clienteId'));
        }
        if ($request->filled('tipoIngresoId')) {
            $consulta->where('ingresos.tipo_ingreso_id', $request->integer('tipoIngresoId'));
        }
        if ($request->filled('estado')) {
            $consulta->whereRaw('LOWER(ingresos.estado) = ?', [Str::lower($request->string('estado')->toString())]);
        }
        if ($request->filled('desde')) {
            $consulta->whereDate('ingresos.fecha', '>=', $request->date('desde'));
        }
        if ($request->filled('hasta')) {
            $consulta->whereDate('ingresos.fecha', '<=', $request->date('hasta'));
        }
        if ($request->filled('busqueda')) {
            $termino = '%'.Str::lower(trim($request->string('busqueda')->toString())).'%';
            $consulta->where(function ($filtro) use ($termino): void {
                $filtro->whereRaw('LOWER(clientes.razon_social) LIKE ?', [$termino])
                    ->orWhereRaw('LOWER(tipos_ingreso.nombre) LIKE ?', [$termino])
                    ->orWhereRaw("LOWER(COALESCE(ingresos.observacion, '')) LIKE ?", [$termino]);
            });
        }

        $resumen = null;
        if ($request->boolean('paginar')) {
            $resumenConsulta = clone $consulta;
            $resumen = $resumenConsulta
                ->select([])
                ->selectRaw('COUNT(ingresos.id) as total_registros')
                ->selectRaw('COALESCE(SUM(ingresos.monto), 0) as monto_total')
                ->selectRaw("COALESCE(SUM(CASE WHEN LOWER(ingresos.estado) = 'pagado' THEN ingresos.monto ELSE 0 END), 0) as monto_pagado")
                ->selectRaw("COALESCE(SUM(CASE WHEN LOWER(ingresos.estado) = 'pendiente' THEN ingresos.monto ELSE 0 END), 0) as monto_pendiente")
                ->selectRaw("SUM(CASE WHEN LOWER(ingresos.estado) = 'pagado' THEN 1 ELSE 0 END) as cantidad_pagados")
                ->selectRaw("SUM(CASE WHEN LOWER(ingresos.estado) = 'pendiente' THEN 1 ELSE 0 END) as cantidad_pendientes")
                ->first();
        }

        $consulta->orderByDesc('ingresos.fecha')->orderByDesc('ingresos.id');
        if ($request->boolean('paginar')) {
            $pagina = $consulta->paginate($this->porPagina($request));
            $items = collect($pagina->items())->map(fn ($ingreso) => $this->presentar($ingreso));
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

        $ingresos = $consulta->get()->map(fn ($ingreso) => $this->presentar($ingreso));

        return $this->ok($ingresos);
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $this->validar($request);
        DB::transaction(function () use ($datos): void {
            DB::table('ingresos')->insert($this->datosPersistencia($datos, true));
            $this->sincronizarIngresosObra((int) $datos['obraId']);
        });

        return $this->ok(null, 'Ingreso registrado correctamente.', 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $ingreso = DB::table('ingresos')->where('id', $id)->first();
        if (! $ingreso) {
            return $this->error('Ingreso no encontrado.', 404);
        }
        if (Str::lower($ingreso->estado) === 'pagado') {
            return $this->error('El ingreso ya fue pagado y no puede modificarse. Registra un movimiento de correccion para conservar el historial.', 422);
        }
        $datos = $this->validar($request);
        DB::transaction(function () use ($datos, $ingreso, $id): void {
            DB::table('ingresos')->where('id', $id)->update($this->datosPersistencia($datos));
            $this->sincronizarIngresosObra((int) $ingreso->obra_id);
            if ((int) $ingreso->obra_id !== (int) $datos['obraId']) {
                $this->sincronizarIngresosObra((int) $datos['obraId']);
            }
        });

        return $this->ok(null, 'Ingreso actualizado correctamente.');
    }

    public function actualizarEstado(Request $request, int $id): JsonResponse
    {
        $ingreso = DB::table('ingresos')->where('id', $id)->first();
        if (! $ingreso) {
            return $this->error('Ingreso no encontrado.', 404);
        }
        $datos = $request->validate(['estado' => ['required', Rule::in(['pendiente', 'pagado'])]]);
        if (Str::lower($ingreso->estado) === 'pagado' && $datos['estado'] !== 'pagado') {
            return $this->error('Un ingreso pagado forma parte del historial y no puede volver a Pendiente.', 422);
        }
        DB::transaction(function () use ($id, $datos, $ingreso): void {
            DB::table('ingresos')->where('id', $id)->update(['estado' => $datos['estado'], 'updated_at' => now()]);
            $this->sincronizarIngresosObra((int) $ingreso->obra_id);
        });

        return $this->ok(null, 'Estado del ingreso actualizado correctamente.');
    }

    public function destroy(int $id): JsonResponse
    {
        $ingreso = DB::table('ingresos')->where('id', $id)->first();
        if (! $ingreso) {
            return $this->error('Ingreso no encontrado.', 404);
        }
        if (Str::lower($ingreso->estado) === 'pagado') {
            return $this->error('El ingreso esta pagado y no puede eliminarse porque forma parte del historial financiero.', 409);
        }
        DB::transaction(function () use ($ingreso, $id): void {
            DB::table('ingresos')->where('id', $id)->delete();
            $this->sincronizarIngresosObra((int) $ingreso->obra_id);
        });

        return $this->ok(null, 'Ingreso eliminado correctamente.');
    }

    private function validar(Request $request): array
    {
        $datos = $request->validate([
            'obraId' => ['required', 'integer', Rule::exists('obras', 'id')->whereNull('archived_at')],
            'clienteId' => ['required', 'integer', Rule::exists('clientes', 'id')->whereNull('archived_at')],
            'tipoIngresoId' => [
                'required',
                'integer',
                Rule::exists('tipos_ingreso', 'id')->whereNull('archived_at'),
            ],
            'monto' => ['required', 'numeric', 'min:0.01'],
            'fecha' => ['required', 'date'],
            'estado' => ['required', Rule::in(['pendiente', 'pagado'])],
            'observacion' => ['nullable', 'string', 'max:500'],
            'trabajoAdicionalId' => ['nullable', 'integer', 'exists:trabajos_adicionales,id'],
        ]);
        $clienteAsociado = DB::table('obra_cliente')
            ->where('obra_id', $datos['obraId'])
            ->where('cliente_id', $datos['clienteId'])
            ->exists();
        if (! $clienteAsociado) {
            throw ValidationException::withMessages([
                'clienteId' => ['El cliente seleccionado no esta asociado a la obra.'],
            ]);
        }
        if (! empty($datos['trabajoAdicionalId'])) {
            $adicionalValido = DB::table('trabajos_adicionales')
                ->where('id', $datos['trabajoAdicionalId'])
                ->where('obra_id', $datos['obraId'])
                ->where('cliente_id', $datos['clienteId'])
                ->whereNull('archived_at')
                ->whereRaw('LOWER(estado) = ?', ['aprobado'])
                ->exists();
            if (! $adicionalValido) {
                throw ValidationException::withMessages([
                    'trabajoAdicionalId' => ['El adicional debe estar aprobado y pertenecer a la obra y al cliente seleccionados.'],
                ]);
            }
        }

        return $datos;
    }

    private function datosPersistencia(array $datos, bool $nuevo = false): array
    {
        return [
            'obra_id' => $datos['obraId'],
            'cliente_id' => $datos['clienteId'],
            'tipo_ingreso_id' => $datos['tipoIngresoId'],
            'monto' => $datos['monto'],
            'fecha' => $datos['fecha'],
            'estado' => $datos['estado'],
            'observacion' => $datos['observacion'] ?? null,
            'trabajo_adicional_id' => $datos['trabajoAdicionalId'] ?? null,
            ...($nuevo ? ['created_at' => now()] : []),
            'updated_at' => now(),
        ];
    }

    private function presentar(object $ingreso): array
    {
        return [
            'id' => $ingreso->id,
            'obraId' => $ingreso->obra_id,
            'clienteId' => (int) $ingreso->cliente_id,
            'cliente' => $ingreso->cliente,
            'tipoIngresoId' => (int) $ingreso->tipo_ingreso_id,
            'tipo' => $ingreso->tipo,
            'monto' => (float) $ingreso->monto,
            'fecha' => $ingreso->fecha,
            'estado' => $ingreso->estado,
            'observacion' => $ingreso->observacion,
            'trabajoAdicionalId' => $ingreso->trabajo_adicional_id
                ? (int) $ingreso->trabajo_adicional_id
                : null,
            'trabajoAdicional' => $ingreso->trabajo_adicional,
        ];
    }

    private function sincronizarIngresosObra(int $obraId): void
    {
        $totalRecibido = DB::table('ingresos')
            ->where('obra_id', $obraId)
            ->whereRaw('LOWER(estado) = ?', ['pagado'])
            ->sum('monto');

        DB::table('obras')->where('id', $obraId)->update([
            'ingresos_recibidos' => $totalRecibido,
            'updated_at' => now(),
        ]);
    }
}

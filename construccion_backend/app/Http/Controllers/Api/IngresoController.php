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
    public function index(): JsonResponse
    {
        $ingresos = DB::table('ingresos')
            ->join('clientes', 'clientes.id', '=', 'ingresos.cliente_id')
            ->join('tipos_ingreso', 'tipos_ingreso.id', '=', 'ingresos.tipo_ingreso_id')
            ->select('ingresos.*', 'clientes.razon_social as cliente', 'tipos_ingreso.nombre as tipo')
            ->orderByDesc('ingresos.fecha')
            ->get()
            ->map(fn ($ingreso) => [
                'id' => $ingreso->id,
                'obraId' => $ingreso->obra_id,
                'clienteId' => (int) $ingreso->cliente_id,
                'cliente' => $ingreso->cliente,
                'tipoIngresoId' => (int) $ingreso->tipo_ingreso_id,
                'tipo' => $ingreso->tipo,
                'monto' => (float) $ingreso->monto,
                'fecha' => $ingreso->fecha,
                'estado' => $ingreso->estado,
            ]);

        return $this->ok($ingresos);
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $this->validar($request);
        DB::transaction(function () use ($datos): void {
            DB::table('ingresos')->insert($this->datosPersistencia($datos, true));
            DB::table('obras')->where('id', $datos['obraId'])->increment('ingresos_recibidos', $datos['monto']);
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
            DB::table('obras')->where('id', $ingreso->obra_id)->decrement('ingresos_recibidos', $ingreso->monto);
            DB::table('ingresos')->where('id', $id)->update($this->datosPersistencia($datos));
            DB::table('obras')->where('id', $datos['obraId'])->increment('ingresos_recibidos', $datos['monto']);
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
        DB::table('ingresos')->where('id', $id)->update(['estado' => $datos['estado'], 'updated_at' => now()]);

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
            DB::table('obras')->where('id', $ingreso->obra_id)->decrement('ingresos_recibidos', $ingreso->monto);
        });

        return $this->ok(null, 'Ingreso eliminado correctamente.');
    }

    private function validar(Request $request): array
    {
        $datos = $request->validate([
            'obraId' => ['required', 'integer', 'exists:obras,id'],
            'clienteId' => ['required', 'integer', 'exists:clientes,id'],
            'tipoIngresoId' => ['required', 'integer', 'exists:tipos_ingreso,id'],
            'monto' => ['required', 'numeric', 'min:0'],
            'fecha' => ['required', 'date'],
            'estado' => ['required', Rule::in(['pendiente', 'pagado'])],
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
            ...($nuevo ? ['created_at' => now()] : []),
            'updated_at' => now(),
        ];
    }
}

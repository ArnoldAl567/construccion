<?php

namespace App\Http\Controllers\Api;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class TrabajoAdicionalController extends ApiController
{
    public function index(Request $request): JsonResponse
    {
        $cobros = DB::table('ingresos')
            ->whereNotNull('trabajo_adicional_id')
            ->whereRaw('LOWER(estado) = ?', ['pagado'])
            ->selectRaw('trabajo_adicional_id, SUM(monto) as total')
            ->groupBy('trabajo_adicional_id')
            ->pluck('total', 'trabajo_adicional_id');
        $costos = DB::table('gastos')
            ->whereNotNull('trabajo_adicional_id')
            ->selectRaw('trabajo_adicional_id, SUM(monto) as total')
            ->groupBy('trabajo_adicional_id')
            ->pluck('total', 'trabajo_adicional_id');

        $registros = DB::table('trabajos_adicionales')
            ->join('clientes', 'clientes.id', '=', 'trabajos_adicionales.cliente_id')
            ->whereNull('trabajos_adicionales.archived_at')
            ->when(
                $request->filled('obraId'),
                fn ($consulta) => $consulta->where('trabajos_adicionales.obra_id', $request->integer('obraId')),
            )
            ->select('trabajos_adicionales.*', 'clientes.razon_social as cliente')
            ->orderByDesc('trabajos_adicionales.fecha_solicitud')
            ->orderByDesc('trabajos_adicionales.id')
            ->get()
            ->map(function (object $item) use ($cobros, $costos): array {
                $cobrado = (float) ($cobros->get($item->id) ?? 0);
                $costo = (float) ($costos->get($item->id) ?? 0);
                $monto = (float) $item->monto;

                return [
                    'id' => (int) $item->id,
                    'obraId' => (int) $item->obra_id,
                    'clienteId' => (int) $item->cliente_id,
                    'cliente' => $item->cliente,
                    'descripcion' => $item->descripcion,
                    'monto' => $monto,
                    'cobrado' => $cobrado,
                    'saldo' => max(0, $monto - $cobrado),
                    'costos' => $costo,
                    'resultado' => $monto - $costo,
                    'fechaSolicitud' => $item->fecha_solicitud,
                    'fechaAprobacion' => $item->fecha_aprobacion,
                    'estado' => $item->estado,
                    'observacion' => $item->observacion,
                ];
            });

        return $this->ok($registros);
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $this->validateData($request);

        DB::table('trabajos_adicionales')->insert($this->persistenceData($datos, true));

        return $this->ok(null, 'Trabajo adicional registrado correctamente.', 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        $registro = DB::table('trabajos_adicionales')
            ->where('id', $id)
            ->whereNull('archived_at')
            ->first();
        if (! $registro) {
            return $this->error('Trabajo adicional no encontrado.', 404);
        }
        if ($this->hasPaidHistory($id)) {
            return $this->error('El adicional tiene movimientos pagados y no puede modificarse. Archivalo y registra una correccion para conservar la trazabilidad.', 422);
        }

        $datos = $this->validateData($request);
        DB::table('trabajos_adicionales')->where('id', $id)->update($this->persistenceData($datos));

        return $this->ok(null, 'Trabajo adicional actualizado correctamente.');
    }

    public function destroy(int $id): JsonResponse
    {
        $registro = DB::table('trabajos_adicionales')
            ->where('id', $id)
            ->whereNull('archived_at')
            ->first();
        if (! $registro) {
            return $this->error('Trabajo adicional no encontrado.', 404);
        }

        DB::table('trabajos_adicionales')->where('id', $id)->update([
            'archived_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Trabajo adicional archivado correctamente. Su informacion financiera se conserva.');
    }

    private function validateData(Request $request): array
    {
        $datos = $request->validate([
            'obraId' => ['required', 'integer', Rule::exists('obras', 'id')->whereNull('archived_at')],
            'clienteId' => ['required', 'integer', Rule::exists('clientes', 'id')->whereNull('archived_at')],
            'descripcion' => ['required', 'string', 'max:240'],
            'monto' => ['required', 'numeric', 'min:0.01'],
            'fechaSolicitud' => ['required', 'date'],
            'fechaAprobacion' => ['nullable', 'date', 'after_or_equal:fechaSolicitud', 'required_if:estado,aprobado'],
            'estado' => ['required', Rule::in(['pendiente', 'aprobado', 'rechazado'])],
            'observacion' => ['nullable', 'string', 'max:1000'],
        ]);

        $asociado = DB::table('obra_cliente')
            ->where('obra_id', $datos['obraId'])
            ->where('cliente_id', $datos['clienteId'])
            ->exists();
        if (! $asociado) {
            throw ValidationException::withMessages([
                'clienteId' => ['El cliente seleccionado no esta asociado a la obra.'],
            ]);
        }

        return $datos;
    }

    private function persistenceData(array $datos, bool $new = false): array
    {
        return [
            'obra_id' => $datos['obraId'],
            'cliente_id' => $datos['clienteId'],
            'descripcion' => trim($datos['descripcion']),
            'monto' => $datos['monto'],
            'fecha_solicitud' => $datos['fechaSolicitud'],
            'fecha_aprobacion' => $datos['estado'] === 'aprobado' ? $datos['fechaAprobacion'] : null,
            'estado' => $datos['estado'],
            'observacion' => $datos['observacion'] ?? null,
            ...($new ? ['created_at' => now()] : []),
            'updated_at' => now(),
        ];
    }

    private function hasPaidHistory(int $id): bool
    {
        return DB::table('ingresos')
            ->where('trabajo_adicional_id', $id)
            ->whereRaw('LOWER(estado) = ?', ['pagado'])
            ->exists()
            || DB::table('gastos')
                ->where('trabajo_adicional_id', $id)
                ->whereRaw('LOWER(estado) = ?', ['pagado'])
                ->exists();
    }
}

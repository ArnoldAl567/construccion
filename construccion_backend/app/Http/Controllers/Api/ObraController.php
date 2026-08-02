<?php

namespace App\Http\Controllers\Api;

use App\Services\ServicioFinanciero;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ObraController extends ApiController
{
    public function __construct(private readonly ServicioFinanciero $finanzas) {}

    public function obras(): JsonResponse
    {
        $totales = $this->finanzas->totalesPorObra();
        $clientesPorObra = DB::table('obra_cliente')
            ->join('clientes', 'clientes.id', '=', 'obra_cliente.cliente_id')
            ->select(
                'obra_cliente.obra_id',
                'clientes.id',
                'clientes.razon_social as nombre',
                'clientes.estado',
            )
            ->orderBy('clientes.apellidos')
            ->orderBy('clientes.nombres')
            ->get()
            ->groupBy('obra_id');
        $trabajadoresPorObra = DB::table('obra_trabajador')
            ->join('trabajadores', 'trabajadores.id', '=', 'obra_trabajador.trabajador_id')
            ->join('cargos', 'cargos.id', '=', 'trabajadores.cargo_id')
            ->select(
                'obra_trabajador.obra_id',
                'trabajadores.id',
                'trabajadores.nombres',
                'trabajadores.apellidos',
                'trabajadores.estado',
                'cargos.nombre as cargo',
            )
            ->orderBy('trabajadores.apellidos')
            ->orderBy('trabajadores.nombres')
            ->get()
            ->groupBy('obra_id');

        $obras = DB::table('obras')
            ->leftJoin('clientes as cliente_principal', 'cliente_principal.id', '=', 'obras.cliente_principal_id')
            ->join('usuarios', 'usuarios.id', '=', 'obras.responsable_id')
            ->select(
                'obras.*',
                'cliente_principal.razon_social as cliente_principal',
                'usuarios.nombre as responsable',
            )
            ->orderBy('obras.codigo')
            ->get()
            ->map(function ($obra) use ($totales, $clientesPorObra, $trabajadoresPorObra) {
                $ingresos = $this->finanzas->totalObra($totales['ingresos'], (int) $obra->id);
                $gastos = $this->finanzas->totalObra($totales['gastos'], (int) $obra->id)
                    + $this->finanzas->totalObra($totales['planillas'], (int) $obra->id);
                $clientes = $clientesPorObra->get($obra->id, collect())
                    ->map(fn ($cliente) => [
                        'id' => (int) $cliente->id,
                        'nombre' => $cliente->nombre,
                        'estado' => $cliente->estado,
                        'esPrincipal' => (int) $cliente->id === (int) $obra->cliente_principal_id,
                    ])
                    ->values();
                $trabajadores = $trabajadoresPorObra->get($obra->id, collect())
                    ->map(fn ($trabajador) => [
                        'id' => (int) $trabajador->id,
                        'nombre' => trim($trabajador->nombres.' '.$trabajador->apellidos),
                        'cargo' => $trabajador->cargo,
                        'estado' => $trabajador->estado,
                    ])
                    ->values();

                return [
                    'id' => $obra->id,
                    'codigo' => $obra->codigo,
                    'nombre' => $obra->nombre,
                    'clientePrincipalId' => $obra->cliente_principal_id
                        ? (int) $obra->cliente_principal_id
                        : null,
                    'clienteIds' => $clientes->pluck('id')->all(),
                    'clientes' => $clientes,
                    'trabajadorIds' => $trabajadores->pluck('id')->all(),
                    'trabajadores' => $trabajadores,
                    'cliente' => $obra->cliente_principal ?? 'Sin cliente principal',
                    'responsable' => $obra->responsable,
                    'ubicacion' => $obra->ubicacion,
                    'presupuesto' => (float) $obra->presupuesto_aprobado,
                    'ingresos' => $ingresos,
                    'gastos' => $gastos,
                    'avance' => (int) $obra->porcentaje_avance,
                    'estado' => $obra->estado,
                    'fechaInicio' => $obra->fecha_inicio,
                    'fechaFin' => $obra->fecha_fin_estimada,
                    'imagen' => $obra->imagen_portada,
                ];
            });

        return $this->ok($obras);
    }

    public function crearObra(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'codigo' => ['required', 'string', 'max:30', 'unique:obras,codigo'],
            'nombre' => ['required', 'string', 'max:180'],
            'clientePrincipalId' => ['nullable', 'integer', 'exists:clientes,id'],
            'ubicacion' => ['required', 'string', 'max:220'],
            'presupuesto' => ['required', 'numeric', 'min:0'],
            'avance' => ['required', 'integer', 'min:0', 'max:100'],
            'estado' => ['required', Rule::in(['en_ejecucion', 'finalizada'])],
            'fechaInicio' => ['required', 'date'],
            'fechaFin' => ['required', 'date', 'after_or_equal:fechaInicio'],
        ]);

        $responsableId = DB::table('usuarios')->where('activo', true)->orderBy('id')->value('id');
        if (! $responsableId) {
            return $this->error('No existe un usuario activo para asignar internamente la obra.', 422);
        }

        return DB::transaction(function () use ($datos, $responsableId): JsonResponse {
            $obraId = DB::table('obras')->insertGetId([
                'codigo' => $datos['codigo'],
                'nombre' => $datos['nombre'],
                'cliente_principal_id' => $datos['clientePrincipalId'] ?? null,
                'responsable_id' => $responsableId,
                'ubicacion' => $datos['ubicacion'],
                'presupuesto_aprobado' => $datos['presupuesto'],
                'ingresos_recibidos' => 0,
                'gastos_acumulados' => 0,
                'porcentaje_avance' => $datos['avance'],
                'estado' => $datos['estado'],
                'fecha_inicio' => $datos['fechaInicio'],
                'fecha_fin_estimada' => $datos['fechaFin'],
                'imagen_portada' => 'https://images.unsplash.com/photo-1503387762-592deb58ef4e?w=900&h=520&fit=crop&auto=format',
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            if (! empty($datos['clientePrincipalId'])) {
                DB::table('obra_cliente')->insert([
                    'obra_id' => $obraId,
                    'cliente_id' => $datos['clientePrincipalId'],
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            return $this->ok(null, 'Obra creada correctamente.', 201);
        });
    }

    public function actualizarObra(Request $request, int $id): JsonResponse
    {
        if (! DB::table('obras')->where('id', $id)->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $datos = $request->validate([
            'codigo' => ['required', 'string', 'max:30', Rule::unique('obras', 'codigo')->ignore($id)],
            'nombre' => ['required', 'string', 'max:180'],
            'clientePrincipalId' => ['nullable', 'integer', 'exists:clientes,id'],
            'ubicacion' => ['required', 'string', 'max:220'],
            'presupuesto' => ['required', 'numeric', 'min:0'],
            'avance' => ['required', 'integer', 'min:0', 'max:100'],
            'estado' => ['required', Rule::in(['en_ejecucion', 'finalizada'])],
            'fechaInicio' => ['required', 'date'],
            'fechaFin' => ['required', 'date', 'after_or_equal:fechaInicio'],
        ]);

        DB::transaction(function () use ($datos, $id): void {
            DB::table('obras')->where('id', $id)->update([
                'codigo' => $datos['codigo'],
                'nombre' => $datos['nombre'],
                'cliente_principal_id' => $datos['clientePrincipalId'] ?? null,
                'ubicacion' => $datos['ubicacion'],
                'presupuesto_aprobado' => $datos['presupuesto'],
                'porcentaje_avance' => $datos['avance'],
                'estado' => $datos['estado'],
                'fecha_inicio' => $datos['fechaInicio'],
                'fecha_fin_estimada' => $datos['fechaFin'],
                'updated_at' => now(),
            ]);

            if (! empty($datos['clientePrincipalId'])) {
                DB::table('obra_cliente')->insertOrIgnore([
                    'obra_id' => $id,
                    'cliente_id' => $datos['clientePrincipalId'],
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        });

        return $this->ok(null, 'Obra actualizada correctamente.');
    }

    public function actualizarClientesObra(Request $request, int $id): JsonResponse
    {
        if (! DB::table('obras')->where('id', $id)->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $datos = $request->validate([
            'clienteIds' => ['present', 'array'],
            'clienteIds.*' => ['integer', 'distinct', 'exists:clientes,id'],
            'clientePrincipalId' => ['nullable', 'integer', 'exists:clientes,id'],
        ]);

        $clienteIds = collect($datos['clienteIds'] ?? [])
            ->map(fn ($clienteId) => (int) $clienteId)
            ->unique()
            ->values();
        $clientePrincipalId = isset($datos['clientePrincipalId'])
            ? (int) $datos['clientePrincipalId']
            : null;

        if ($clientePrincipalId && ! $clienteIds->contains($clientePrincipalId)) {
            throw ValidationException::withMessages([
                'clientePrincipalId' => ['El cliente principal debe estar incluido entre los clientes asociados.'],
            ]);
        }

        $clientesActuales = DB::table('obra_cliente')
            ->where('obra_id', $id)
            ->pluck('cliente_id')
            ->map(fn ($clienteId) => (int) $clienteId);
        $clientesNuevos = $clienteIds->diff($clientesActuales);
        $clienteInactivo = DB::table('clientes')
            ->whereIn('id', $clientesNuevos)
            ->where('estado', 'inactivo')
            ->value('razon_social');

        if ($clienteInactivo) {
            throw ValidationException::withMessages([
                'clienteIds' => ["El cliente {$clienteInactivo} esta inactivo y no puede asignarse a una obra."],
            ]);
        }

        $clientesConIngresos = DB::table('ingresos')
            ->join('clientes', 'clientes.id', '=', 'ingresos.cliente_id')
            ->where('ingresos.obra_id', $id)
            ->when(
                $clienteIds->isNotEmpty(),
                fn ($consulta) => $consulta->whereNotIn('ingresos.cliente_id', $clienteIds->all()),
            )
            ->pluck('clientes.razon_social')
            ->unique()
            ->values();

        if ($clientesConIngresos->isNotEmpty()) {
            throw ValidationException::withMessages([
                'clienteIds' => [
                    'No puedes retirar clientes con ingresos registrados: '.$clientesConIngresos->join(', ').'.',
                ],
            ]);
        }

        DB::transaction(function () use ($id, $clienteIds, $clientePrincipalId): void {
            DB::table('obra_cliente')
                ->where('obra_id', $id)
                ->when(
                    $clienteIds->isNotEmpty(),
                    fn ($consulta) => $consulta->whereNotIn('cliente_id', $clienteIds->all()),
                )
                ->delete();

            foreach ($clienteIds as $clienteId) {
                DB::table('obra_cliente')->insertOrIgnore([
                    'obra_id' => $id,
                    'cliente_id' => $clienteId,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            DB::table('obras')->where('id', $id)->update([
                'cliente_principal_id' => $clientePrincipalId,
                'updated_at' => now(),
            ]);
        });

        return $this->ok(null, 'Clientes de la obra actualizados correctamente.');
    }

    public function actualizarTrabajadoresObra(Request $request, int $id): JsonResponse
    {
        if (! DB::table('obras')->where('id', $id)->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $datos = $request->validate([
            'trabajadorIds' => ['present', 'array'],
            'trabajadorIds.*' => ['integer', 'distinct', 'exists:trabajadores,id'],
        ]);

        $trabajadorIds = collect($datos['trabajadorIds'] ?? [])
            ->map(fn ($trabajadorId) => (int) $trabajadorId)
            ->unique()
            ->values();
        $trabajadoresActuales = DB::table('obra_trabajador')
            ->where('obra_id', $id)
            ->pluck('trabajador_id')
            ->map(fn ($trabajadorId) => (int) $trabajadorId);
        $trabajadoresNuevos = $trabajadorIds->diff($trabajadoresActuales);
        $trabajadorInactivo = DB::table('trabajadores')
            ->whereIn('id', $trabajadoresNuevos)
            ->where('estado', 'inactivo')
            ->first(['nombres', 'apellidos']);

        if ($trabajadorInactivo) {
            $nombreTrabajadorInactivo = trim($trabajadorInactivo->nombres.' '.$trabajadorInactivo->apellidos);
            throw ValidationException::withMessages([
                'trabajadorIds' => ["{$nombreTrabajadorInactivo} esta inactivo y no puede asignarse a una obra."],
            ]);
        }

        $trabajadoresRetirados = $trabajadoresActuales->diff($trabajadorIds);
        $trabajadoresEnPlanillasPendientes = DB::table('planilla_detalles')
            ->join('planillas', 'planillas.id', '=', 'planilla_detalles.planilla_id')
            ->join('trabajadores', 'trabajadores.id', '=', 'planilla_detalles.trabajador_id')
            ->where('planillas.obra_id', $id)
            ->whereIn('planilla_detalles.trabajador_id', $trabajadoresRetirados)
            ->whereRaw('LOWER(planillas.estado) = ?', ['pendiente'])
            ->get(['trabajadores.nombres', 'trabajadores.apellidos'])
            ->map(fn ($trabajador) => trim($trabajador->nombres.' '.$trabajador->apellidos))
            ->unique()
            ->values();

        if ($trabajadoresEnPlanillasPendientes->isNotEmpty()) {
            throw ValidationException::withMessages([
                'trabajadorIds' => [
                    'No puedes retirar trabajadores incluidos en planillas pendientes: '
                    .$trabajadoresEnPlanillasPendientes->join(', ').'.',
                ],
            ]);
        }

        DB::transaction(function () use ($id, $trabajadorIds): void {
            DB::table('obra_trabajador')
                ->where('obra_id', $id)
                ->when(
                    $trabajadorIds->isNotEmpty(),
                    fn ($consulta) => $consulta->whereNotIn('trabajador_id', $trabajadorIds->all()),
                )
                ->delete();

            foreach ($trabajadorIds as $trabajadorId) {
                DB::table('obra_trabajador')->insertOrIgnore([
                    'obra_id' => $id,
                    'trabajador_id' => $trabajadorId,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        });

        return $this->ok(null, 'Trabajadores de la obra actualizados correctamente.');
    }

    public function actualizarEstadoObra(Request $request, int $id): JsonResponse
    {
        if (! DB::table('obras')->where('id', $id)->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $datos = $request->validate([
            'estado' => ['required', Rule::in(['en_ejecucion', 'finalizada'])],
        ]);

        DB::table('obras')->where('id', $id)->update([
            'estado' => $datos['estado'],
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Estado de la obra actualizado correctamente.');
    }

    public function eliminarObra(int $id): JsonResponse
    {
        if (! DB::table('obras')->where('id', $id)->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $relaciones = [
            'planillas' => DB::table('planillas')->where('obra_id', $id)->count(),
            'gastos' => DB::table('gastos')->where('obra_id', $id)->count(),
            'ingresos' => DB::table('ingresos')->where('obra_id', $id)->count(),
        ];

        if (array_sum($relaciones) > 0) {
            return $this->error('Esta obra tiene planillas, gastos o ingresos asociados y no puede eliminarse. Marquela como Finalizada para conservar su historial.', 409);
        }

        DB::table('obras')->where('id', $id)->delete();

        return $this->ok(null, 'Obra eliminada correctamente.');
    }
}

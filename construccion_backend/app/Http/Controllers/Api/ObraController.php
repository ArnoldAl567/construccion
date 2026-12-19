<?php

namespace App\Http\Controllers\Api;

use App\Services\ServicioFinanciero;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ObraController extends ApiController
{
    public function __construct(private readonly ServicioFinanciero $finanzas) {}

    public function obras(Request $request): JsonResponse
    {
        $totales = $this->finanzas->totalesPorObra();
        $consulta = DB::table('obras')
            ->leftJoin('clientes as cliente_principal', 'cliente_principal.id', '=', 'obras.cliente_principal_id')
            ->join('usuarios', 'usuarios.id', '=', 'obras.responsable_id')
            ->whereNull('obras.archived_at')
            ->select(
                'obras.*',
                'cliente_principal.razon_social as cliente_principal',
                'usuarios.nombre as responsable',
            );

        if ($request->filled('estado')) {
            $consulta->where('obras.estado', $request->string('estado')->toString());
        }
        if ($request->filled('clienteId')) {
            $clienteId = $request->integer('clienteId');
            $consulta->where(function ($filtro) use ($clienteId): void {
                $filtro->where('obras.cliente_principal_id', $clienteId)
                    ->orWhereExists(function ($subconsulta) use ($clienteId): void {
                        $subconsulta->selectRaw('1')
                            ->from('obra_cliente')
                            ->whereColumn('obra_cliente.obra_id', 'obras.id')
                            ->where('obra_cliente.cliente_id', $clienteId);
                    });
            });
        }
        if ($request->filled('desde')) {
            $consulta->whereDate('obras.fecha_inicio', '>=', $request->date('desde'));
        }
        if ($request->filled('hasta')) {
            $consulta->whereDate('obras.fecha_inicio', '<=', $request->date('hasta'));
        }
        if ($request->filled('busqueda')) {
            $termino = '%'.strtolower(trim($request->string('busqueda')->toString())).'%';
            $consulta->where(function ($filtro) use ($termino): void {
                $filtro->whereRaw('LOWER(obras.codigo) LIKE ?', [$termino])
                    ->orWhereRaw('LOWER(obras.nombre) LIKE ?', [$termino])
                    ->orWhereRaw('LOWER(obras.ubicacion) LIKE ?', [$termino])
                    ->orWhereRaw('LOWER(COALESCE(cliente_principal.razon_social, ?)) LIKE ?', ['', $termino]);
            });
        }

        match ($request->string('orden', 'nombre')->toString()) {
            'avance' => $this->finanzas->ordenarObrasPorAvance($consulta),
            'presupuesto' => $consulta->orderByDesc('obras.presupuesto_aprobado'),
            'recientes' => $consulta->orderByDesc('obras.id'),
            default => $consulta->orderBy('obras.nombre'),
        };
        $consulta->orderBy('obras.id');

        $pagina = null;
        $obras = $request->boolean('paginar')
            ? collect(($pagina = $consulta->paginate($this->porPagina($request)))->items())
            : $consulta->get();
        $obraIds = $obras->pluck('id')->all();
        $clientesPorObra = DB::table('obra_cliente')
            ->join('clientes', 'clientes.id', '=', 'obra_cliente.cliente_id')
            ->select('obra_cliente.obra_id', 'clientes.id', 'clientes.razon_social as nombre', 'clientes.estado')
            ->whereIn('obra_cliente.obra_id', $obraIds)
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
            ->whereIn('obra_trabajador.obra_id', $obraIds)
            ->orderBy('trabajadores.apellidos')
            ->orderBy('trabajadores.nombres')
            ->get()
            ->groupBy('obra_id');

        $items = $obras->map(function ($obra) use ($totales, $clientesPorObra, $trabajadoresPorObra) {
                $resumenFinanciero = $this->finanzas->resumenObra($obra, $totales);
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
                    'presupuesto' => $resumenFinanciero['presupuesto'],
                    'adicionalesAprobados' => $resumenFinanciero['adicionalesAprobados'],
                    'contratoActualizado' => $resumenFinanciero['contratoActualizado'],
                    'ingresos' => $resumenFinanciero['ingresosRecibidos'],
                    'ingresosPendientes' => $resumenFinanciero['ingresosPendientes'],
                    'saldoPorCobrar' => $resumenFinanciero['saldoPorCobrar'],
                    'excedenteCobrado' => $resumenFinanciero['excedenteCobrado'],
                    'porcentajeCobrado' => $resumenFinanciero['porcentajeCobrado'],
                    'gastos' => $resumenFinanciero['costosAcumulados'],
                    'costosPagados' => $resumenFinanciero['costosPagados'],
                    'resultadoContractual' => $resumenFinanciero['resultadoContractual'],
                    'flujoDisponible' => $resumenFinanciero['flujoDisponible'],
                    'avance' => $resumenFinanciero['avance'],
                    'estado' => $obra->estado,
                    'fechaInicio' => $obra->fecha_inicio,
                    'fechaFin' => $obra->fecha_fin_estimada,
                    'imagen' => $obra->imagen_portada,
                ];
            })->values();

        return $this->ok($pagina ? $this->listadoPaginado($pagina, $items) : $items);
    }

    public function crearObra(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'codigo' => ['nullable', 'string', 'max:30', 'unique:obras,codigo'],
            'nombre' => ['required', 'string', 'max:180'],
            'clientePrincipalId' => [
                'nullable',
                'integer',
                Rule::exists('clientes', 'id')->whereNull('archived_at'),
            ],
            'ubicacion' => ['nullable', 'string', 'max:220'],
            'presupuesto' => ['nullable', 'numeric', 'min:0'],
            'estado' => ['sometimes', 'required', Rule::in(['en_ejecucion', 'finalizada'])],
            'fechaInicio' => ['required', 'date'],
            'fechaFin' => ['required', 'date', 'after_or_equal:fechaInicio'],
        ]);

        $responsableId = DB::table('usuarios')->where('activo', true)->orderBy('id')->value('id');
        if (! $responsableId) {
            return $this->error('No existe un usuario activo para asignar internamente la obra.', 422);
        }

        return DB::transaction(function () use ($datos, $responsableId): JsonResponse {
            $obraId = DB::table('obras')->insertGetId([
                'codigo' => $datos['codigo'] ?? 'OBR-'.Str::ulid(),
                'nombre' => $datos['nombre'],
                'cliente_principal_id' => $datos['clientePrincipalId'] ?? null,
                'responsable_id' => $responsableId,
                'ubicacion' => $datos['ubicacion'] ?? '',
                'presupuesto_aprobado' => $datos['presupuesto'] ?? 0,
                'ingresos_recibidos' => 0,
                'gastos_acumulados' => 0,
                'estado' => $datos['estado'] ?? 'en_ejecucion',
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
        if (! DB::table('obras')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $datos = $request->validate([
            'codigo' => ['sometimes', 'required', 'string', 'max:30', Rule::unique('obras', 'codigo')->ignore($id)],
            'nombre' => ['required', 'string', 'max:180'],
            'clientePrincipalId' => [
                'nullable',
                'integer',
                Rule::exists('clientes', 'id')->whereNull('archived_at'),
            ],
            'ubicacion' => ['nullable', 'string', 'max:220'],
            'presupuesto' => ['nullable', 'numeric', 'min:0'],
            'estado' => ['sometimes', 'required', Rule::in(['en_ejecucion', 'finalizada'])],
            'fechaInicio' => ['required', 'date'],
            'fechaFin' => ['required', 'date', 'after_or_equal:fechaInicio'],
        ]);

        DB::transaction(function () use ($datos, $id): void {
            DB::table('obras')->where('id', $id)->update([
                ...array_intersect_key($datos, ['codigo' => true, 'estado' => true]),
                'nombre' => $datos['nombre'],
                'cliente_principal_id' => $datos['clientePrincipalId'] ?? null,
                ...(array_key_exists('ubicacion', $datos) ? ['ubicacion' => $datos['ubicacion'] ?? ''] : []),
                ...(array_key_exists('presupuesto', $datos) ? ['presupuesto_aprobado' => $datos['presupuesto'] ?? 0] : []),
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
        if (! DB::table('obras')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $datos = $request->validate([
            'clienteIds' => ['present', 'array'],
            'clienteIds.*' => [
                'integer',
                'distinct',
                Rule::exists('clientes', 'id')->whereNull('archived_at'),
            ],
            'clientePrincipalId' => [
                'nullable',
                'integer',
                Rule::exists('clientes', 'id')->whereNull('archived_at'),
            ],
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
        if (! DB::table('obras')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $datos = $request->validate([
            'trabajadorIds' => ['present', 'array'],
            'trabajadorIds.*' => [
                'integer',
                'distinct',
                Rule::exists('trabajadores', 'id')->whereNull('archived_at'),
            ],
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
        if (! DB::table('obras')->where('id', $id)->whereNull('archived_at')->exists()) {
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
        if (! DB::table('obras')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }
        DB::table('obras')->where('id', $id)->update([
            'estado' => 'finalizada',
            'archived_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Obra archivada correctamente. Sus planillas, gastos e ingresos se conservan.');
    }
}

<?php

namespace App\Http\Controllers\Api;

use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class PlanillaController extends ApiController
{
    public function planillas(Request $request): JsonResponse
    {
        $consulta = DB::table('planillas')
            ->join('obras', 'obras.id', '=', 'planillas.obra_id')
            ->select('planillas.*', 'obras.nombre as obra');

        if ($request->filled('obraId')) {
            $consulta->where('planillas.obra_id', $request->integer('obraId'));
        }
        if ($request->filled('estado')) {
            $estado = Str::lower($request->string('estado')->toString());
            $consulta->whereRaw('LOWER(planillas.estado) = ?', [$estado === 'pagado' ? 'pagada' : $estado]);
        }
        if ($request->filled('desde')) {
            $consulta->whereDate('planillas.fecha_inicio', '>=', $request->date('desde'));
        }
        if ($request->filled('hasta')) {
            $consulta->whereDate('planillas.fecha_fin', '<=', $request->date('hasta'));
        }
        if ($request->filled('busqueda')) {
            $termino = '%'.Str::lower(trim($request->string('busqueda')->toString())).'%';
            $consulta->where(function ($filtro) use ($termino): void {
                $filtro->whereRaw('LOWER(planillas.periodo) LIKE ?', [$termino])
                    ->orWhereRaw('LOWER(obras.nombre) LIKE ?', [$termino]);
            });
        }

        $resumen = null;
        if ($request->boolean('paginar')) {
            $resumenConsulta = clone $consulta;
            $resumen = $resumenConsulta
                ->select([])
                ->selectRaw('COUNT(planillas.id) as total_registros')
                ->selectRaw('COALESCE(SUM(planillas.total), 0) as monto_total')
                ->selectRaw("SUM(CASE WHEN LOWER(planillas.estado) IN ('pagada', 'pagado') THEN 1 ELSE 0 END) as pagadas")
                ->selectRaw("SUM(CASE WHEN LOWER(planillas.estado) NOT IN ('pagada', 'pagado') THEN 1 ELSE 0 END) as pendientes")
                ->first();
        }

        $consulta->orderByDesc('planillas.fecha_inicio')->orderByDesc('planillas.id');
        $pagina = null;
        $planillas = $request->boolean('paginar')
            ? collect(($pagina = $consulta->paginate($this->porPagina($request)))->items())
            : $consulta->get();
        $detallesPorPlanilla = $this->detallesPorPlanilla($planillas->pluck('id')->all());
        $items = $planillas->map(fn ($planilla) => $this->presentarPlanilla($planilla, $detallesPorPlanilla));

        if (! $pagina) {
            return $this->ok($items->values());
        }

        $datos = $this->listadoPaginado($pagina, $items);
        $datos['resumen'] = [
            'totalRegistros' => (int) $resumen->total_registros,
            'montoTotal' => (float) $resumen->monto_total,
            'pagadas' => (int) $resumen->pagadas,
            'pendientes' => (int) $resumen->pendientes,
        ];

        return $this->ok($datos);
    }

    public function detallePlanilla(int $id): JsonResponse
    {
        $planilla = DB::table('planillas')
            ->join('obras', 'obras.id', '=', 'planillas.obra_id')
            ->select('planillas.*', 'obras.nombre as obra')
            ->where('planillas.id', $id)
            ->first();

        if (! $planilla) {
            return $this->error('Planilla no encontrada.', 404);
        }

        $detalles = DB::table('planilla_detalles')
            ->join('trabajadores', 'trabajadores.id', '=', 'planilla_detalles.trabajador_id')
            ->join('cargos', 'cargos.id', '=', 'trabajadores.cargo_id')
            ->select('planilla_detalles.*', 'trabajadores.nombres', 'trabajadores.apellidos', 'cargos.codigo as cargo')
            ->where('planilla_detalles.planilla_id', $id)
            ->orderBy('trabajadores.apellidos')
            ->orderBy('trabajadores.nombres')
            ->get()
            ->map(fn ($detalle) => [
                'trabajadorId' => $detalle->trabajador_id,
                'trabajador' => trim($detalle->nombres.' '.$detalle->apellidos),
                'cargo' => $detalle->cargo,
                'diasTrabajados' => (float) $detalle->dias_trabajados,
                'horasExtras' => (float) ($detalle->horas_extras ?? 0),
                'sueldoBase' => (float) $detalle->sueldo_base,
                'pagoHorasExtras' => (float) ($detalle->pago_horas_extras ?? 0),
                'subtotal' => (float) $detalle->subtotal,
            ]);

        return $this->ok([
            'planilla' => [
                'id' => $planilla->id,
                'periodo' => $planilla->periodo,
                'obraId' => $planilla->obra_id,
                'obra' => $planilla->obra,
                'trabajadores' => (int) $planilla->trabajadores,
                'total' => (float) $planilla->total,
                'estado' => $this->estadoPlanilla($planilla->estado),
                'fechaInicio' => (string) $planilla->fecha_inicio,
                'fechaFin' => (string) $planilla->fecha_fin,
            ],
            'detalles' => $detalles,
        ]);
    }

    public function actualizarEstadoPlanilla(Request $request, int $id): JsonResponse
    {
        return DB::transaction(function () use ($request, $id): JsonResponse {
            $planilla = DB::table('planillas')->where('id', $id)->lockForUpdate()->first();
            if (! $planilla) {
                return $this->error('Planilla no encontrada.', 404);
            }

            $datos = $request->validate([
                'estado' => ['required', Rule::in(['Pendiente', 'Pagada'])],
            ]);

            if ($this->estadoPlanilla($planilla->estado) === 'Pagada' && $datos['estado'] !== 'Pagada') {
                return $this->error(
                    'Una planilla pagada forma parte del historial y no puede volver a Pendiente.',
                    422,
                );
            }

            DB::table('planillas')->where('id', $id)->update([
                'estado' => $datos['estado'],
                'updated_at' => now(),
            ]);

            return $this->ok(null, 'Estado de planilla actualizado correctamente.');
        }, 3);
    }

    public function crearPlanilla(Request $request): JsonResponse
    {
        $calculada = $this->calcularPlanillaDesdeRequest($request);
        if ($calculada instanceof JsonResponse) {
            return $calculada;
        }

        DB::transaction(function () use ($calculada): void {
            $planillaId = DB::table('planillas')->insertGetId([
                'periodo' => $calculada['periodo'],
                'obra_id' => $calculada['datos']['obraId'],
                'trabajadores' => count($calculada['detalles']),
                'total' => $calculada['total'],
                'estado' => 'Pendiente',
                'fecha_inicio' => $calculada['inicio']->toDateString(),
                'fecha_fin' => $calculada['fin']->toDateString(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            foreach ($calculada['detalles'] as $detalle) {
                DB::table('planilla_detalles')->insert([
                    ...$detalle,
                    'planilla_id' => $planillaId,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            $this->sincronizarPeriodosPlanillasObra((int) $calculada['datos']['obraId']);
        });

        return $this->ok(null, 'Planilla semanal generada correctamente.', 201);
    }

    public function actualizarPlanilla(Request $request, int $id): JsonResponse
    {
        $planilla = DB::table('planillas')->where('id', $id)->first();
        if (! $planilla) {
            return $this->error('Planilla no encontrada.', 404);
        }

        if ($this->estadoPlanilla($planilla->estado) !== 'Pendiente') {
            return $this->error('Solo se pueden editar planillas pendientes.', 422);
        }

        $calculada = $this->calcularPlanillaDesdeRequest($request, $id);
        if ($calculada instanceof JsonResponse) {
            return $calculada;
        }

        DB::transaction(function () use ($id, $calculada, $planilla): void {
            DB::table('planillas')->where('id', $id)->update([
                'periodo' => $calculada['periodo'],
                'obra_id' => $calculada['datos']['obraId'],
                'trabajadores' => count($calculada['detalles']),
                'total' => $calculada['total'],
                'fecha_inicio' => $calculada['inicio']->toDateString(),
                'fecha_fin' => $calculada['fin']->toDateString(),
                'updated_at' => now(),
            ]);

            DB::table('planilla_detalles')->where('planilla_id', $id)->delete();
            foreach ($calculada['detalles'] as $detalle) {
                DB::table('planilla_detalles')->insert([
                    ...$detalle,
                    'planilla_id' => $id,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            $obraAnteriorId = (int) $planilla->obra_id;
            $obraNuevaId = (int) $calculada['datos']['obraId'];
            $this->sincronizarPeriodosPlanillasObra($obraNuevaId);
            if ($obraAnteriorId !== $obraNuevaId) {
                $this->sincronizarPeriodosPlanillasObra($obraAnteriorId);
            }
        });

        return $this->ok(null, 'Planilla actualizada correctamente.');
    }

    public function eliminarPlanilla(int $id): JsonResponse
    {
        return DB::transaction(function () use ($id): JsonResponse {
            $planilla = DB::table('planillas')->where('id', $id)->lockForUpdate()->first();
            if (! $planilla) {
                return $this->error('Planilla no encontrada.', 404);
            }

            if ($this->estadoPlanilla($planilla->estado) !== 'Pendiente') {
                return $this->error('Solo se pueden eliminar planillas pendientes.', 422);
            }

            DB::table('planillas')->where('id', $id)->delete();
            $this->sincronizarPeriodosPlanillasObra((int) $planilla->obra_id);

            return $this->ok(null, 'Planilla eliminada correctamente.');
        }, 3);
    }

    private function calcularPlanillaDesdeRequest(Request $request, ?int $planillaIgnoradaId = null): array|JsonResponse
    {
        $datos = $request->validate([
            'obraId' => ['required', Rule::exists('obras', 'id')->whereNull('archived_at')],
            'fechaInicio' => ['required', 'date'],
            'fechaFin' => ['required', 'date', 'after_or_equal:fechaInicio'],
            'detalles' => ['required', 'array', 'min:1'],
            'detalles.*.trabajadorId' => [
                'required',
                'distinct',
                Rule::exists('trabajadores', 'id')->whereNull('archived_at'),
            ],
            'detalles.*.diasTrabajados' => ['required', 'numeric', 'min:0', 'max:8'],
            'detalles.*.horasExtras' => ['nullable', 'numeric', 'min:0', 'max:72'],
        ]);

        $inicio = Carbon::parse($datos['fechaInicio'])->startOfDay();
        $fin = Carbon::parse($datos['fechaFin'])->startOfDay();
        $diasPeriodo = $inicio->diffInDays($fin) + 1;
        if ($diasPeriodo > 8) {
            return $this->error('Una planilla semanal no puede abarcar mas de 8 dias.', 422);
        }
        $planillaEnConflicto = DB::table('planillas')
            ->where('obra_id', $datos['obraId'])
            ->whereDate('fecha_inicio', '<=', $fin->toDateString())
            ->whereDate('fecha_fin', '>=', $inicio->toDateString())
            ->when($planillaIgnoradaId, fn ($consulta) => $consulta->where('id', '<>', $planillaIgnoradaId))
            ->orderBy('fecha_inicio')
            ->first(['periodo']);

        if ($planillaEnConflicto) {
            return $this->error(
                "El rango seleccionado ya fue utilizado en la planilla {$planillaEnConflicto->periodo}. Selecciona otras fechas.",
                422,
            );
        }

        foreach ($datos['detalles'] as $detalle) {
            if ((float) $detalle['diasTrabajados'] <= 0 && (float) ($detalle['horasExtras'] ?? 0) <= 0) {
                return $this->error('Cada trabajador incluido debe tener dias trabajados u horas extras.', 422);
            }
            if ((float) $detalle['diasTrabajados'] > $diasPeriodo) {
                return $this->error(
                    "Los dias trabajados no pueden superar los {$diasPeriodo} dias del periodo seleccionado.",
                    422,
                );
            }
        }

        $trabajadorIds = collect($datos['detalles'])
            ->pluck('trabajadorId')
            ->map(fn ($trabajadorId) => (int) $trabajadorId)
            ->values();
        $trabajadoresAsignados = DB::table('obra_trabajador')
            ->where('obra_id', $datos['obraId'])
            ->whereIn('trabajador_id', $trabajadorIds)
            ->pluck('trabajador_id')
            ->map(fn ($trabajadorId) => (int) $trabajadorId);
        $trabajadoresNoAsignados = $trabajadorIds->diff($trabajadoresAsignados);

        if ($trabajadoresNoAsignados->isNotEmpty()) {
            $nombres = DB::table('trabajadores')
                ->whereIn('id', $trabajadoresNoAsignados)
                ->get(['nombres', 'apellidos'])
                ->map(fn ($trabajador) => trim($trabajador->nombres.' '.$trabajador->apellidos))
                ->join(', ');

            return $this->error(
                "Solo puedes incluir trabajadores asignados a la obra. Revisa: {$nombres}.",
                422,
            );
        }

        $trabajadores = DB::table('trabajadores')
            ->whereIn('id', $trabajadorIds)
            ->whereNull('archived_at')
            ->where('estado', 'activo')
            ->get()
            ->keyBy('id');

        if ($trabajadores->count() !== count($datos['detalles'])) {
            return $this->error('Solo se pueden incluir trabajadores activos en la planilla.', 422);
        }

        $conflictoJornadas = $this->validarJornadasTrabajadores(
            $datos['detalles'],
            $inicio,
            $fin,
            $planillaIgnoradaId,
        );
        if ($conflictoJornadas) {
            return $conflictoJornadas;
        }

        $total = 0;
        $detalles = [];

        foreach ($datos['detalles'] as $detalle) {
            $trabajador = $trabajadores[(int) $detalle['trabajadorId']];
            $diasTrabajados = (float) $detalle['diasTrabajados'];
            $horasExtras = (float) ($detalle['horasExtras'] ?? 0);
            $pagoHorasExtras = round((((float) $trabajador->sueldo) / 6 / 8) * $horasExtras, 2);
            $subtotal = round(((((float) $trabajador->sueldo) / 6) * $diasTrabajados) + $pagoHorasExtras, 2);
            $total += $subtotal;
            $detalles[] = [
                'trabajador_id' => $trabajador->id,
                'dias_trabajados' => $diasTrabajados,
                'horas_extras' => $horasExtras,
                'sueldo_base' => $trabajador->sueldo,
                'pago_horas_extras' => $pagoHorasExtras,
                'subtotal' => $subtotal,
            ];
        }

        return [
            'datos' => $datos,
            'inicio' => $inicio,
            'fin' => $fin,
            'periodo' => $this->periodoPlanilla($inicio, $fin, $this->numeroSemanaPlanillaObra((int) $datos['obraId'], $inicio)),
            'total' => $total,
            'detalles' => $detalles,
        ];
    }

    private function validarJornadasTrabajadores(
        array $detalles,
        Carbon $inicio,
        Carbon $fin,
        ?int $planillaIgnoradaId,
    ): ?JsonResponse {
        foreach ($detalles as $detalle) {
            $diasSolicitados = (float) $detalle['diasTrabajados'];
            if ($diasSolicitados <= 0) {
                continue;
            }

            $jornadasExistentes = DB::table('planilla_detalles')
                ->join('planillas', 'planillas.id', '=', 'planilla_detalles.planilla_id')
                ->where('planilla_detalles.trabajador_id', $detalle['trabajadorId'])
                ->whereDate('planillas.fecha_inicio', '<=', $fin->toDateString())
                ->whereDate('planillas.fecha_fin', '>=', $inicio->toDateString())
                ->when(
                    $planillaIgnoradaId,
                    fn ($consulta) => $consulta->where('planillas.id', '<>', $planillaIgnoradaId),
                )
                ->get([
                    'planillas.fecha_inicio',
                    'planillas.fecha_fin',
                    'planilla_detalles.dias_trabajados',
                ]);

            if ($jornadasExistentes->isEmpty()) {
                continue;
            }

            $inicioConjunto = $jornadasExistentes
                ->map(fn ($jornada) => Carbon::parse($jornada->fecha_inicio)->startOfDay())
                ->push($inicio)
                ->sortBy(fn (Carbon $fecha) => $fecha->getTimestamp())
                ->first();
            $finConjunto = $jornadasExistentes
                ->map(fn ($jornada) => Carbon::parse($jornada->fecha_fin)->startOfDay())
                ->push($fin)
                ->sortByDesc(fn (Carbon $fecha) => $fecha->getTimestamp())
                ->first();
            $diasDisponibles = $inicioConjunto->diffInDays($finConjunto) + 1;
            $diasYaAsignados = (float) $jornadasExistentes->sum('dias_trabajados');
            $diasTotales = $diasYaAsignados + $diasSolicitados;

            if ($diasTotales <= $diasDisponibles) {
                continue;
            }

            $trabajador = DB::table('trabajadores')
                ->where('id', $detalle['trabajadorId'])
                ->first(['nombres', 'apellidos']);
            $nombre = $trabajador
                ? trim($trabajador->nombres.' '.$trabajador->apellidos)
                : 'El trabajador seleccionado';

            return $this->error(
                "{$nombre} ya tiene {$diasYaAsignados} dias asignados en otras obras dentro de un periodo coincidente. "
                ."Solo dispone de {$diasDisponibles} dias entre "
                .$inicioConjunto->format('d/m/Y').' y '.$finConjunto->format('d/m/Y').'.',
                422,
            );
        }

        return null;
    }

    private function sincronizarPeriodosPlanillasObra(int $obraId): void
    {
        $planillas = DB::table('planillas')
            ->where('obra_id', $obraId)
            ->orderBy('fecha_inicio')
            ->orderBy('id')
            ->get(['id', 'fecha_inicio', 'fecha_fin']);

        if ($planillas->isEmpty()) {
            return;
        }

        $fechaBase = Carbon::parse($planillas->first()->fecha_inicio)->startOfDay();

        $planillas->each(function ($planilla) use ($fechaBase): void {
            $inicio = Carbon::parse($planilla->fecha_inicio)->startOfDay();
            $fin = Carbon::parse($planilla->fecha_fin)->startOfDay();

            DB::table('planillas')->where('id', $planilla->id)->update([
                'periodo' => $this->periodoPlanilla(
                    $inicio,
                    $fin,
                    $this->numeroSemanaDesdeInicio($fechaBase, $inicio),
                ),
                'updated_at' => now(),
            ]);
        });
    }

    private function detallesPorPlanilla(array $planillaIds)
    {
        if ($planillaIds === []) {
            return collect();
        }

        return DB::table('planilla_detalles')
            ->join('trabajadores', 'trabajadores.id', '=', 'planilla_detalles.trabajador_id')
            ->join('cargos', 'cargos.id', '=', 'trabajadores.cargo_id')
            ->select(
                'planilla_detalles.*',
                'trabajadores.nombres',
                'trabajadores.apellidos',
                'cargos.codigo as cargo',
            )
            ->whereIn('planilla_detalles.planilla_id', $planillaIds)
            ->orderBy('trabajadores.apellidos')
            ->orderBy('trabajadores.nombres')
            ->get()
            ->groupBy('planilla_id');
    }

    private function presentarPlanilla(object $planilla, $detallesPorPlanilla): array
    {
        return [
            'id' => $planilla->id,
            'periodo' => $planilla->periodo,
            'obraId' => $planilla->obra_id,
            'obra' => $planilla->obra,
            'trabajadores' => (int) $planilla->trabajadores,
            'total' => (float) $planilla->total,
            'estado' => $this->estadoPlanilla($planilla->estado),
            'fechaInicio' => (string) $planilla->fecha_inicio,
            'fechaFin' => (string) $planilla->fecha_fin,
            'detalles' => collect($detallesPorPlanilla->get($planilla->id, []))
                ->map(fn ($detalle) => [
                    'trabajadorId' => $detalle->trabajador_id,
                    'trabajador' => trim($detalle->nombres.' '.$detalle->apellidos),
                    'cargo' => $detalle->cargo,
                    'diasTrabajados' => (float) $detalle->dias_trabajados,
                    'horasExtras' => (float) ($detalle->horas_extras ?? 0),
                    'sueldoBase' => (float) $detalle->sueldo_base,
                    'pagoHorasExtras' => (float) ($detalle->pago_horas_extras ?? 0),
                    'subtotal' => (float) $detalle->subtotal,
                ])
                ->values(),
        ];
    }

    private function numeroSemanaPlanillaObra(int $obraId, Carbon $inicio): int
    {
        $primerInicio = DB::table('planillas')
            ->where('obra_id', $obraId)
            ->min('fecha_inicio');

        if (! $primerInicio) {
            return 1;
        }

        $fechaBase = Carbon::parse($primerInicio)->startOfDay();
        if ($inicio->lessThan($fechaBase)) {
            $fechaBase = $inicio->copy()->startOfDay();
        }

        return $this->numeroSemanaDesdeInicio($fechaBase, $inicio);
    }

    private function numeroSemanaDesdeInicio(Carbon $fechaBase, Carbon $inicio): int
    {
        $diasTranscurridos = max(0, $fechaBase->diffInDays($inicio, false));

        return (int) floor($diasTranscurridos / 7) + 1;
    }

    private function periodoPlanilla(Carbon $inicio, Carbon $fin, int $numeroSemana): string
    {
        $meses = [
            1 => 'Ene',
            2 => 'Feb',
            3 => 'Mar',
            4 => 'Abr',
            5 => 'May',
            6 => 'Jun',
            7 => 'Jul',
            8 => 'Ago',
            9 => 'Sep',
            10 => 'Oct',
            11 => 'Nov',
            12 => 'Dic',
        ];

        $mes = $meses[(int) $fin->format('n')];

        return 'Semana '.$numeroSemana.' - '.$inicio->format('d').'-'.$fin->format('d').' '.$mes.' '.$fin->format('Y');
    }

    private function estadoPlanilla(string $estado): string
    {
        return in_array(Str::lower($estado), ['pagada', 'pagado', 'aprobada', 'aprobado'], true) ? 'Pagada' : 'Pendiente';
    }
}

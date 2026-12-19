<?php

namespace App\Http\Controllers\Api;

use App\Services\ServicioFinanciero;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class ReportesController extends ApiController
{
    public function __construct(private readonly ServicioFinanciero $finanzas) {}

    public function dashboard(): JsonResponse
    {
        $obras = DB::table('obras')
            ->leftJoin('clientes', 'clientes.id', '=', 'obras.cliente_principal_id')
            ->join('usuarios', 'usuarios.id', '=', 'obras.responsable_id')
            ->whereNull('obras.archived_at')
            ->select('obras.*', 'clientes.razon_social as cliente', 'usuarios.nombre as responsable')
            ->get();
        $totales = $this->finanzas->totalesPorObra();
        $obraIds = $obras->pluck('id');
        $presupuestoBase = (float) $obras->sum('presupuesto_aprobado');
        $adicionales = (float) $totales['adicionalesAprobados']->only($obraIds->all())->sum();
        $presupuesto = $presupuestoBase + $adicionales;
        $ingresos = (float) $totales['ingresos']->only($obraIds->all())->sum();
        $gastos = (float) $totales['gastos']->only($obraIds->all())->sum()
            + (float) $totales['planillas']->only($obraIds->all())->sum();
        $ganancia = $presupuesto - $gastos;
        $resumenObras = $obras->map(function ($obra) use ($totales): array {
            $finanzas = $this->finanzas->resumenObra($obra, $totales);

            return [
                'id' => (int) $obra->id,
                'codigo' => $obra->codigo,
                'nombre' => $obra->nombre,
                'clientePrincipalId' => $obra->cliente_principal_id ? (int) $obra->cliente_principal_id : null,
                'clienteIds' => [],
                'clientes' => [],
                'trabajadorIds' => [],
                'trabajadores' => [],
                'cliente' => $obra->cliente ?? 'Sin cliente principal',
                'responsable' => $obra->responsable,
                'ubicacion' => $obra->ubicacion,
                'presupuesto' => $finanzas['presupuesto'],
                'adicionalesAprobados' => $finanzas['adicionalesAprobados'],
                'avance' => $finanzas['avance'],
                'contratoActualizado' => $finanzas['contratoActualizado'],
                'ingresos' => $finanzas['ingresosRecibidos'],
                'ingresosPendientes' => $finanzas['ingresosPendientes'],
                'gastos' => $finanzas['costosAcumulados'],
                'resultadoContractual' => $finanzas['resultadoContractual'],
                'saldoPorCobrar' => $finanzas['saldoPorCobrar'],
                'excedenteCobrado' => $finanzas['excedenteCobrado'],
                'porcentajeCobrado' => $finanzas['porcentajeCobrado'],
                'costosPagados' => $finanzas['costosPagados'],
                'flujoDisponible' => $finanzas['flujoDisponible'],
                'estado' => $obra->estado,
                'fechaInicio' => (string) $obra->fecha_inicio,
                'fechaFin' => (string) $obra->fecha_fin_estimada,
                'imagen' => $obra->imagen_portada,
            ];
        });
        $gastosPendientes = (float) DB::table('gastos')
            ->join('obras', 'obras.id', '=', 'gastos.obra_id')
            ->whereNull('obras.archived_at')
            ->whereRaw('LOWER(gastos.estado) = ?', ['pendiente'])
            ->sum('gastos.monto');
        $planillasPendientesConsulta = DB::table('planillas')
            ->join('obras', 'obras.id', '=', 'planillas.obra_id')
            ->whereNull('obras.archived_at')
            ->whereRaw('LOWER(planillas.estado) = ?', ['pendiente']);
        $planillasPendientes = (float) (clone $planillasPendientesConsulta)->sum('planillas.total');
        $proximaPlanilla = (clone $planillasPendientesConsulta)
            ->select('planillas.periodo', 'planillas.total')
            ->orderBy('planillas.fecha_inicio')
            ->orderBy('planillas.id')
            ->first();

        return $this->ok([
            'obrasActivas' => $obras->where('estado', 'en_ejecucion')->count(),
            'obrasFinalizadas' => $obras->where('estado', 'finalizada')->count(),
            'obrasRetrasadas' => $obras->where('estado', 'retrasada')->count(),
            'presupuesto' => $presupuesto,
            'presupuestoBase' => $presupuestoBase,
            'adicionalesAprobados' => $adicionales,
            'ingresos' => $ingresos,
            'gastos' => $gastos,
            'ganancia' => $ganancia,
            'margen' => $presupuesto > 0 ? round(($ganancia / $presupuesto) * 100, 1) : 0,
            'trabajadoresActivos' => DB::table('trabajadores')
                ->whereNull('archived_at')
                ->where('estado', 'activo')
                ->count(),
            'avance' => round((float) $resumenObras->where('presupuesto', '>', 0)->avg('avance'), 1),
            'obrasRegistradas' => $obras->count(),
            'obrasConPerdida' => $resumenObras->where('resultadoContractual', '<', 0)->count(),
            'saldoPorCobrar' => (float) $resumenObras->sum('saldoPorCobrar'),
            'obrasPorCobrar' => $resumenObras->where('saldoPorCobrar', '>', 0)->count(),
            'cuentasPorPagar' => $gastosPendientes + $planillasPendientes,
            'compromisosPendientes' => DB::table('gastos')
                ->join('obras', 'obras.id', '=', 'gastos.obra_id')
                ->whereNull('obras.archived_at')
                ->whereRaw('LOWER(gastos.estado) = ?', ['pendiente'])
                ->count()
                + (clone $planillasPendientesConsulta)->count(),
            'proximaPlanilla' => $proximaPlanilla ? [
                'periodo' => $proximaPlanilla->periodo,
                'total' => (float) $proximaPlanilla->total,
            ] : null,
            'obrasRecientes' => $resumenObras->sortByDesc('id')->take(5)->values(),
            'rentabilidadObras' => $resumenObras->map(fn (array $obra): array => [
                'nombre' => $obra['nombre'],
                'margen' => $obra['contratoActualizado'] > 0
                    ? round(($obra['resultadoContractual'] / $obra['contratoActualizado']) * 100)
                    : 0,
            ])->sortByDesc('margen')->values(),
        ]);
    }

    public function alertas(): JsonResponse
    {
        $alertas = collect();
        $totales = $this->finanzas->totalesPorObra();

        DB::table('obras')->whereNull('archived_at')->orderBy('nombre')->get()->each(function ($obra) use ($alertas, $totales): void {
            $costos = $this->finanzas->totalObra($totales['gastos'], $obra->id)
                + $this->finanzas->totalObra($totales['planillas'], $obra->id);
            $disponible = (float) $obra->presupuesto_aprobado;

            if ($costos > $disponible) {
                $alertas->push([
                    'tipo' => 'danger',
                    'texto' => sprintf(
                        '%s supera su presupuesto contractual en S/ %s.',
                        $obra->nombre,
                        number_format($costos - $disponible, 2, '.', ','),
                    ),
                    'tiempo' => 'calculada ahora',
                ]);
            }
        });

        $this->agregarAlertasPendientes($alertas, 'ingresos', 'fecha', 'Ingreso pendiente', 30, 'warning');
        $this->agregarAlertasPendientes($alertas, 'gastos', 'fecha', 'Gasto pendiente', 30, 'warning');
        $this->agregarAlertasPendientes($alertas, 'planillas', 'fecha_fin', 'Planilla pendiente', 7, 'info', ['Pendiente']);

        if ($alertas->isEmpty()) {
            $alertas->push([
                'tipo' => 'success',
                'texto' => 'No hay alertas financieras u operativas pendientes.',
                'tiempo' => 'calculada ahora',
            ]);
        }

        return $this->ok($alertas->take(12)->values());
    }

    public function flujoCaja(): JsonResponse
    {
        $fechas = collect([
            $this->ultimaFechaDeObrasActivas('ingresos', 'fecha'),
            $this->ultimaFechaDeObrasActivas('gastos', 'fecha'),
            $this->ultimaFechaDeObrasActivas('planillas', 'fecha_fin'),
        ])->filter();
        $fechaFinal = $fechas->isNotEmpty()
            ? Carbon::parse($fechas->sortDesc()->first())->startOfMonth()
            : now()->startOfMonth();
        $fechaInicial = $fechaFinal->copy()->subMonths(5)->startOfMonth();
        $hasta = $fechaFinal->copy()->endOfMonth()->toDateString();

        $ingresos = DB::table('ingresos')
            ->join('obras', 'obras.id', '=', 'ingresos.obra_id')
            ->whereNull('obras.archived_at')
            ->whereRaw('LOWER(ingresos.estado) = ?', ['pagado'])
            ->whereBetween('fecha', [$fechaInicial->toDateString(), $hasta])
            ->get(['ingresos.fecha', 'ingresos.monto']);
        $gastos = DB::table('gastos')
            ->join('obras', 'obras.id', '=', 'gastos.obra_id')
            ->whereNull('obras.archived_at')
            ->whereRaw('LOWER(gastos.estado) = ?', ['pagado'])
            ->whereBetween('fecha', [$fechaInicial->toDateString(), $hasta])
            ->get(['gastos.fecha', 'gastos.monto']);
        $planillas = DB::table('planillas')
            ->join('obras', 'obras.id', '=', 'planillas.obra_id')
            ->whereNull('obras.archived_at')
            ->whereRaw('LOWER(planillas.estado) = ?', ['pagada'])
            ->whereBetween('fecha_fin', [$fechaInicial->toDateString(), $hasta])
            ->get(['planillas.fecha_fin', 'planillas.total']);

        $etiquetas = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
        $puntos = collect(range(0, 5))->map(function (int $indice) use ($fechaInicial, $ingresos, $gastos, $planillas, $etiquetas): array {
            $mes = $fechaInicial->copy()->addMonths($indice);
            $clave = $mes->format('Y-m');
            $totalIngresos = $ingresos->filter(fn ($item) => Carbon::parse($item->fecha)->format('Y-m') === $clave)->sum('monto');
            $totalGastos = $gastos->filter(fn ($item) => Carbon::parse($item->fecha)->format('Y-m') === $clave)->sum('monto')
                + $planillas->filter(fn ($item) => Carbon::parse($item->fecha_fin)->format('Y-m') === $clave)->sum('total');

            return [
                'etiqueta' => $etiquetas[$mes->month - 1],
                'valorA' => (float) $totalIngresos,
                'valorB' => (float) $totalGastos,
            ];
        });

        return $this->ok($puntos);
    }

    private function ultimaFechaDeObrasActivas(string $tabla, string $columna): ?string
    {
        return DB::table($tabla)
            ->join('obras', 'obras.id', '=', $tabla.'.obra_id')
            ->whereNull('obras.archived_at')
            ->max($tabla.'.'.$columna);
    }

    private function agregarAlertasPendientes(
        $alertas,
        string $tabla,
        string $columnaFecha,
        string $prefijo,
        int $diasMinimos,
        string $tipo,
        array $estados = ['pendiente'],
    ): void {
        DB::table($tabla)
            ->join('obras', 'obras.id', '=', $tabla.'.obra_id')
            ->whereNull('obras.archived_at')
            ->whereIn(DB::raw('LOWER('.$tabla.'.estado)'), array_map('strtolower', $estados))
            ->where($tabla.'.'.$columnaFecha, '<=', now()->subDays($diasMinimos)->toDateString())
            ->select($tabla.'.id', $tabla.'.'.$columnaFecha.' as fecha', 'obras.nombre as obra')
            ->orderBy($tabla.'.'.$columnaFecha)
            ->limit(4)
            ->get()
            ->each(function ($registro) use ($alertas, $prefijo, $tipo): void {
                $dias = max(0, Carbon::parse($registro->fecha)->startOfDay()->diffInDays(now()->startOfDay()));
                $alertas->push([
                    'tipo' => $tipo,
                    'texto' => "{$prefijo} en {$registro->obra} desde hace {$dias} dias.",
                    'tiempo' => "hace {$dias} dias",
                ]);
            });
    }
}

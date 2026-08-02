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
        $obras = DB::table('obras')->get();
        $totales = $this->finanzas->totalesPorObra();
        $presupuesto = (float) $obras->sum('presupuesto_aprobado');
        $ingresos = (float) $totales['ingresos']->sum();
        $gastos = (float) $totales['gastos']->sum() + (float) $totales['planillas']->sum();
        $ganancia = $presupuesto + $ingresos - $gastos;
        $baseMargen = $presupuesto + $ingresos;

        return $this->ok([
            'obrasActivas' => $obras->where('estado', 'en_ejecucion')->count(),
            'obrasFinalizadas' => $obras->where('estado', 'finalizada')->count(),
            'obrasRetrasadas' => $obras->where('estado', 'retrasada')->count(),
            'presupuesto' => $presupuesto,
            'ingresos' => $ingresos,
            'gastos' => $gastos,
            'ganancia' => $ganancia,
            'margen' => $baseMargen > 0 ? round(($ganancia / $baseMargen) * 100, 1) : 0,
            'trabajadoresActivos' => DB::table('trabajadores')->where('estado', 'activo')->count(),
            'avance' => round((float) $obras->avg('porcentaje_avance'), 1),
        ]);
    }

    public function alertas(): JsonResponse
    {
        $alertas = collect();
        $totales = $this->finanzas->totalesPorObra();

        DB::table('obras')->orderBy('nombre')->get()->each(function ($obra) use ($alertas, $totales): void {
            $ingresos = $this->finanzas->totalObra($totales['ingresos'], $obra->id);
            $costos = $this->finanzas->totalObra($totales['gastos'], $obra->id)
                + $this->finanzas->totalObra($totales['planillas'], $obra->id);
            $disponible = (float) $obra->presupuesto_aprobado + $ingresos;

            if ($costos > $disponible) {
                $alertas->push([
                    'tipo' => 'danger',
                    'texto' => sprintf(
                        '%s supera su presupuesto e ingresos en S/ %s.',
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
            DB::table('ingresos')->max('fecha'),
            DB::table('gastos')->max('fecha'),
            DB::table('planillas')->max('fecha_fin'),
        ])->filter();
        $fechaFinal = $fechas->isNotEmpty()
            ? Carbon::parse($fechas->sortDesc()->first())->startOfMonth()
            : now()->startOfMonth();
        $fechaInicial = $fechaFinal->copy()->subMonths(5)->startOfMonth();
        $hasta = $fechaFinal->copy()->endOfMonth()->toDateString();

        $ingresos = DB::table('ingresos')
            ->whereRaw('LOWER(estado) = ?', ['pagado'])
            ->whereBetween('fecha', [$fechaInicial->toDateString(), $hasta])
            ->get(['fecha', 'monto']);
        $gastos = DB::table('gastos')
            ->whereRaw('LOWER(estado) = ?', ['pagado'])
            ->whereBetween('fecha', [$fechaInicial->toDateString(), $hasta])
            ->get(['fecha', 'monto']);
        $planillas = DB::table('planillas')
            ->whereRaw('LOWER(estado) = ?', ['pagada'])
            ->whereBetween('fecha_fin', [$fechaInicial->toDateString(), $hasta])
            ->get(['fecha_fin', 'total']);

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

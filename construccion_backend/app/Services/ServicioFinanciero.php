<?php

namespace App\Services;

use Illuminate\Database\Query\Builder;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class ServicioFinanciero
{
    /**
     * @return array{
     *   ingresos: Collection,
     *   ingresosPendientes: Collection,
     *   gastos: Collection,
     *   gastosPagados: Collection,
     *   planillas: Collection,
     *   planillasPagadas: Collection,
     *   adicionalesAprobados: Collection
     * }
     */
    public function totalesPorObra(): array
    {
        return [
            'ingresos' => DB::table('ingresos')
                ->whereRaw('LOWER(estado) = ?', ['pagado'])
                ->selectRaw('obra_id, SUM(monto) as total')
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
            'ingresosPendientes' => DB::table('ingresos')
                ->whereRaw('LOWER(estado) = ?', ['pendiente'])
                ->selectRaw('obra_id, SUM(monto) as total')
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
            'gastos' => DB::table('gastos')
                ->selectRaw('obra_id, SUM(monto) as total')
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
            'gastosPagados' => DB::table('gastos')
                ->whereRaw('LOWER(estado) = ?', ['pagado'])
                ->selectRaw('obra_id, SUM(monto) as total')
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
            'planillas' => $this->consultaTotalPlanillas()->pluck('total', 'obra_id'),
            'planillasPagadas' => DB::table('planillas')
                ->whereIn(DB::raw('LOWER(estado)'), ['pagada', 'pagado'])
                ->selectRaw('obra_id, SUM(total) as total')
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
            'adicionalesAprobados' => DB::table('trabajos_adicionales')
                ->whereRaw('LOWER(estado) = ?', ['aprobado'])
                ->selectRaw('obra_id, SUM(monto) as total')
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
        ];
    }

    public function ordenarObrasPorAvance(Builder $consulta): Builder
    {
        return $consulta
            ->leftJoinSub($this->consultaTotalPlanillas(), 'total_planillas', 'total_planillas.obra_id', '=', 'obras.id')
            ->orderByRaw('COALESCE(100.0 * total_planillas.total / NULLIF(obras.presupuesto_aprobado, 0), 0) DESC');
    }

    private function consultaTotalPlanillas(): Builder
    {
        return DB::table('planillas')->selectRaw('obra_id, SUM(total) as total')->groupBy('obra_id');
    }

    /**
     * El presupuesto es el valor del contrato, no una entrada de caja.
     *
     * @return array{
     *   presupuesto: float,
     *   avance: float,
     *   adicionalesAprobados: float,
     *   contratoActualizado: float,
     *   ingresosRecibidos: float,
     *   ingresosPendientes: float,
     *   saldoPorCobrar: float,
     *   excedenteCobrado: float,
     *   porcentajeCobrado: float,
     *   costosAcumulados: float,
     *   costosPagados: float,
     *   resultadoContractual: float,
     *   flujoDisponible: float
     * }
     */
    public function resumenObra(object $obra, array $totales): array
    {
        $obraId = (int) $obra->id;
        $presupuesto = (float) $obra->presupuesto_aprobado;
        $adicionalesAprobados = $this->totalObra($totales['adicionalesAprobados'], $obraId);
        $contratoActualizado = $presupuesto + $adicionalesAprobados;
        $ingresosRecibidos = $this->totalObra($totales['ingresos'], $obraId);
        $ingresosPendientes = $this->totalObra($totales['ingresosPendientes'], $obraId);
        $totalPlanillas = $this->totalObra($totales['planillas'], $obraId);
        $costosAcumulados = $this->totalObra($totales['gastos'], $obraId) + $totalPlanillas;
        $costosPagados = $this->totalObra($totales['gastosPagados'], $obraId)
            + $this->totalObra($totales['planillasPagadas'], $obraId);

        return [
            'presupuesto' => $presupuesto,
            'avance' => $presupuesto > 0 ? round(($totalPlanillas / $presupuesto) * 100, 1) : 0.0,
            'adicionalesAprobados' => $adicionalesAprobados,
            'contratoActualizado' => $contratoActualizado,
            'ingresosRecibidos' => $ingresosRecibidos,
            'ingresosPendientes' => $ingresosPendientes,
            'saldoPorCobrar' => max(0, $contratoActualizado - $ingresosRecibidos),
            'excedenteCobrado' => max(0, $ingresosRecibidos - $contratoActualizado),
            'porcentajeCobrado' => $contratoActualizado > 0
                ? round(($ingresosRecibidos / $contratoActualizado) * 100, 1)
                : 0,
            'costosAcumulados' => $costosAcumulados,
            'costosPagados' => $costosPagados,
            'resultadoContractual' => $contratoActualizado - $costosAcumulados,
            'flujoDisponible' => $ingresosRecibidos - $costosPagados,
        ];
    }

    public function totalObra(Collection $totales, int $obraId): float
    {
        return (float) ($totales->get($obraId) ?? 0);
    }
}

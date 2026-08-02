<?php

namespace App\Services;

use Illuminate\Support\Collection;
use Illuminate\Support\Facades\DB;

class ServicioFinanciero
{
    /**
     * @return array{ingresos: Collection, gastos: Collection, planillas: Collection}
     */
    public function totalesPorObra(): array
    {
        return [
            'ingresos' => DB::table('ingresos')
                ->selectRaw('obra_id, SUM(monto) as total')
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
            'gastos' => DB::table('gastos')
                ->selectRaw('obra_id, SUM(monto) as total')
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
            'planillas' => DB::table('planillas')
                ->selectRaw('obra_id, SUM(total) as total')
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
        ];
    }

    public function totalObra(Collection $totales, int $obraId): float
    {
        return (float) ($totales->get($obraId) ?? 0);
    }
}

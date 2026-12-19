<?php

namespace App\Http\Controllers\Api;

use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class ArchivoController extends ApiController
{
    private const RESOURCES = [
        'obras' => ['table' => 'obras', 'label' => 'Obra'],
        'trabajadores' => ['table' => 'trabajadores', 'label' => 'Trabajador'],
        'clientes' => ['table' => 'clientes', 'label' => 'Cliente'],
        'cargos' => ['table' => 'cargos', 'label' => 'Cargo'],
        'categorias-gasto' => ['table' => 'categorias_gasto', 'label' => 'Categoria de gasto'],
        'tipos-ingreso' => ['table' => 'tipos_ingreso', 'label' => 'Tipo de ingreso'],
        'trabajos-adicionales' => ['table' => 'trabajos_adicionales', 'label' => 'Trabajo adicional'],
        'calculos-obra' => ['table' => 'calculos_obra', 'label' => 'Calculo de obra'],
        'analisis-planos' => ['table' => 'analisis_planos', 'label' => 'Analisis de plano'],
    ];

    public function index(): JsonResponse
    {
        $registros = collect();

        foreach (self::RESOURCES as $type => $resource) {
            $items = DB::table($resource['table'])
                ->whereNotNull('archived_at')
                ->orderByDesc('archived_at')
                ->get()
                ->map(fn (object $item) => [
                    'id' => (int) $item->id,
                    'tipo' => $type,
                    'tipoEtiqueta' => $resource['label'],
                    'nombre' => $this->name($type, $item),
                    'archivadoEn' => $item->archived_at,
                    'referencias' => $this->referenceCount($type, (int) $item->id),
                ]);

            $registros = $registros->concat($items);
        }

        return $this->ok($registros->sortByDesc('archivadoEn')->values());
    }

    public function restore(string $type, int $id): JsonResponse
    {
        $resource = self::RESOURCES[$type] ?? null;
        if (! $resource) {
            return $this->error('Tipo de archivo no valido.', 404);
        }

        $record = DB::table($resource['table'])
            ->where('id', $id)
            ->whereNotNull('archived_at')
            ->first();

        if (! $record) {
            return $this->error('Registro archivado no encontrado.', 404);
        }

        DB::table($resource['table'])->where('id', $id)->update([
            'archived_at' => null,
            'updated_at' => now(),
        ]);

        $mensaje = match ($type) {
            'trabajos-adicionales' => 'Trabajo adicional restaurado correctamente con su estado contractual anterior.',
            'calculos-obra', 'analisis-planos' => "{$resource['label']} restaurado correctamente con todo su historial.",
            default => "{$resource['label']} restaurado correctamente. Se conserva sin activar hasta que decidas cambiar su estado.",
        };

        return $this->ok(null, $mensaje);
    }

    private function name(string $type, object $item): string
    {
        return match ($type) {
            'trabajadores' => trim($item->nombres.' '.$item->apellidos),
            'clientes' => trim(($item->nombres ?? '').' '.($item->apellidos ?? '')) ?: ($item->razon_social ?? 'Cliente archivado'),
            default => $item->nombre,
        };
    }

    private function referenceCount(string $type, int $id): int
    {
        return match ($type) {
            'obras' => DB::table('planillas')->where('obra_id', $id)->count()
                + DB::table('gastos')->where('obra_id', $id)->count()
                + DB::table('ingresos')->where('obra_id', $id)->count(),
            'trabajadores' => DB::table('planilla_detalles')->where('trabajador_id', $id)->count(),
            'clientes' => DB::table('obra_cliente')->where('cliente_id', $id)->count()
                + DB::table('ingresos')->where('cliente_id', $id)->count(),
            'cargos' => DB::table('trabajadores')->where('cargo_id', $id)->count(),
            'categorias-gasto' => DB::table('gastos')->where('categoria_gasto_id', $id)->count(),
            'tipos-ingreso' => DB::table('ingresos')->where('tipo_ingreso_id', $id)->count(),
            'trabajos-adicionales' => DB::table('ingresos')->where('trabajo_adicional_id', $id)->count()
                + DB::table('gastos')->where('trabajo_adicional_id', $id)->count(),
            'calculos-obra' => DB::table('calculo_materiales')->where('calculo_obra_id', $id)->count(),
            'analisis-planos' => DB::table('metrados_plano')->where('analisis_plano_id', $id)->count()
                + DB::table('presupuestos_planos')->where('analisis_plano_id', $id)->count(),
            default => 0,
        };
    }
}

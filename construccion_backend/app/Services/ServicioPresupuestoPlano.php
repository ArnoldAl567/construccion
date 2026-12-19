<?php

namespace App\Services;

class ServicioPresupuestoPlano
{
    public function partidas(array $metrados): array
    {
        $partidas = [];
        foreach ($metrados as $metrado) {
            if (! (bool) $metrado->incluido) {
                continue;
            }

            $nombre = trim((string) $metrado->nombre);
            $tipo = (string) $metrado->tipo;
            $area = (float) ($metrado->area_m2 ?? 0);
            $perimetro = (float) ($metrado->perimetro_m ?? 0);
            $alto = (float) ($metrado->alto_m ?? 0);
            $cantidad = (float) ($metrado->cantidad ?? 1);

            if ($tipo === 'ambiente') {
                $this->agregar($partidas, $metrado->id, 'Arquitectura', "Acabado de piso - {$nombre}", 'm2', $area);
                $this->agregar($partidas, $metrado->id, 'Arquitectura', "Cielo raso - {$nombre}", 'm2', $area);
                $this->agregar($partidas, $metrado->id, 'Revestimientos', "Tarrajeo interior - {$nombre}", 'm2', $perimetro * $alto);
                continue;
            }

            if ($tipo === 'muro') {
                $this->agregar($partidas, $metrado->id, 'Albanileria', "Muro de albanileria - {$nombre}", 'm2', $area);
                $this->agregar($partidas, $metrado->id, 'Revestimientos', "Tarrajeo de muro a dos caras - {$nombre}", 'm2', $area * 2);
                continue;
            }

            if ($tipo === 'piso') {
                $this->agregar($partidas, $metrado->id, 'Arquitectura', "Acabado de piso - {$nombre}", 'm2', $area);
                continue;
            }

            if ($tipo === 'techo') {
                $this->agregar($partidas, $metrado->id, 'Coberturas', "Cobertura o cielo raso - {$nombre}", 'm2', $area);
                continue;
            }

            if (in_array($tipo, ['puerta', 'ventana'], true)) {
                $categoria = $tipo === 'puerta' ? 'Carpinteria' : 'Carpinteria y vidrios';
                $this->agregar($partidas, $metrado->id, $categoria, "Suministro e instalacion de {$nombre}", 'und', $cantidad);
                continue;
            }

            $unidad = $area > 0 ? 'm2' : ($perimetro > 0 ? 'm' : 'und');
            $valor = $area > 0 ? $area : ($perimetro > 0 ? $perimetro : $cantidad);
            $this->agregar($partidas, $metrado->id, 'Otros', $nombre, $unidad, $valor);
        }

        foreach ($partidas as $indice => &$partida) {
            $partida['codigo'] = sprintf('%02d.%02d', intdiv($indice, 99) + 1, ($indice % 99) + 1);
            $partida['orden'] = $indice + 1;
        }

        return $partidas;
    }

    public function totales(array $partidas, float $gastosGeneralesPct, float $utilidadPct, float $igvPct): array
    {
        $costoDirecto = round(array_reduce(
            $partidas,
            fn (float $total, array $partida): float => $total + round((float) $partida['metrado'] * (float) $partida['precio_unitario'], 2),
            0,
        ), 2);
        $gastosGenerales = round($costoDirecto * $gastosGeneralesPct / 100, 2);
        $utilidad = round($costoDirecto * $utilidadPct / 100, 2);
        $baseIgv = $costoDirecto + $gastosGenerales + $utilidad;
        $igv = round($baseIgv * $igvPct / 100, 2);

        return [
            'costo_directo' => $costoDirecto,
            'gastos_generales' => $gastosGenerales,
            'utilidad' => $utilidad,
            'igv' => $igv,
            'total' => round($baseIgv + $igv, 2),
        ];
    }

    private function agregar(array &$partidas, int $metradoId, string $categoria, string $descripcion, string $unidad, float $metrado): void
    {
        if ($metrado <= 0) {
            return;
        }

        $partidas[] = [
            'metrado_plano_id' => $metradoId,
            'codigo' => '',
            'categoria' => $categoria,
            'descripcion' => $descripcion,
            'unidad' => $unidad,
            'metrado' => round($metrado, 3),
            'precio_unitario' => 0,
            'subtotal' => 0,
            'observacion' => 'Precio unitario pendiente de validacion.',
            'orden' => 0,
        ];
    }
}

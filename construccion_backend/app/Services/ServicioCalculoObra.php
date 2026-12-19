<?php

namespace App\Services;

use Illuminate\Validation\ValidationException;

class ServicioCalculoObra
{
    public const VERSION = '1.0';

    private const FACTOR_VOLUMEN_SECO = 1.33;
    private const DENSIDAD_CEMENTO_KG_M3 = 1440;
    private const PESO_BOLSA_CEMENTO_KG = 42.5;

    public function calcular(string $tipo, array $parametros): array
    {
        return match ($tipo) {
            'asentado_ladrillo' => $this->calcularAsentado($parametros),
            'tarrajeo' => $this->calcularTarrajeo($parametros),
            default => throw ValidationException::withMessages([
                'tipo' => ['El tipo de calculo seleccionado no esta disponible.'],
            ]),
        };
    }

    private function calcularAsentado(array $p): array
    {
        [$areaBruta, $areaNeta] = $this->areas($p);
        $desperdicio = (float) $p['desperdicioPct'] / 100;
        $largo = (float) $p['largoLadrilloCm'] / 100;
        $alto = (float) $p['altoLadrilloCm'] / 100;
        $ancho = (float) $p['anchoLadrilloCm'] / 100;
        $junta = (float) $p['juntaCm'] / 100;
        $proporcionArena = (float) $p['proporcionArena'];

        $rendimiento = 1 / (($largo + $junta) * ($alto + $junta));
        $ladrillosBase = $areaNeta * $rendimiento;
        $ladrillos = (int) ceil($ladrillosBase * (1 + $desperdicio));
        $volumenMuro = $areaNeta * $ancho;
        $volumenLadrillos = $ladrillosBase * $largo * $alto * $ancho;
        $volumenMortero = max(0, $volumenMuro - $volumenLadrillos) * (1 + $desperdicio);
        [$arena, $cemento] = $this->dosificacionMortero($volumenMortero, $proporcionArena);

        $materiales = [
            $this->material('Ladrillo', 'und', $ladrillos, $p['precioLadrillo'] ?? null),
            $this->material('Arena gruesa', 'm3', $arena, $p['precioArena'] ?? null),
            $this->material('Cemento', 'bolsa', $cemento, $p['precioCemento'] ?? null),
        ];

        return [
            'tipo' => 'asentado_ladrillo',
            'tipoEtiqueta' => 'Asentado de ladrillo',
            'versionFormula' => self::VERSION,
            'areaBruta' => $this->redondear($areaBruta, 2),
            'areaNeta' => $this->redondear($areaNeta, 2),
            'areaTrabajo' => $this->redondear($areaNeta, 2),
            'volumenMortero' => $this->redondear($volumenMortero, 3),
            'rendimientoLadrillosM2' => $this->redondear($rendimiento, 2),
            'descripcionFormula' => "Mortero 1:{$this->numeroEtiqueta($proporcionArena)} y bolsa de cemento de 42.5 kg",
            'materiales' => $materiales,
            'costoEstimado' => $this->costoTotal($materiales),
        ];
    }

    private function calcularTarrajeo(array $p): array
    {
        [$areaBruta, $areaNetaUnaCara] = $this->areas($p);
        $caras = (int) $p['caras'];
        $areaTrabajo = $areaNetaUnaCara * $caras;
        $espesor = (float) $p['espesorCm'] / 100;
        $desperdicio = (float) $p['desperdicioPct'] / 100;
        $proporcionArena = (float) $p['proporcionArena'];
        $volumenMortero = $areaTrabajo * $espesor * (1 + $desperdicio);
        [$arena, $cemento] = $this->dosificacionMortero($volumenMortero, $proporcionArena);

        $materiales = [
            $this->material('Arena fina', 'm3', $arena, $p['precioArena'] ?? null),
            $this->material('Cemento', 'bolsa', $cemento, $p['precioCemento'] ?? null),
        ];

        return [
            'tipo' => 'tarrajeo',
            'tipoEtiqueta' => 'Tarrajeo',
            'versionFormula' => self::VERSION,
            'areaBruta' => $this->redondear($areaBruta, 2),
            'areaNeta' => $this->redondear($areaNetaUnaCara, 2),
            'areaTrabajo' => $this->redondear($areaTrabajo, 2),
            'volumenMortero' => $this->redondear($volumenMortero, 3),
            'rendimientoLadrillosM2' => null,
            'descripcionFormula' => "Tarrajeo de {$this->numeroEtiqueta((float) $p['espesorCm'])} cm, mortero 1:{$this->numeroEtiqueta($proporcionArena)}",
            'materiales' => $materiales,
            'costoEstimado' => $this->costoTotal($materiales),
        ];
    }

    private function areas(array $parametros): array
    {
        $areaBruta = (float) $parametros['largoM'] * (float) $parametros['altoM'];
        $vanos = (float) $parametros['areaVanosM2'];
        if ($vanos >= $areaBruta) {
            throw ValidationException::withMessages([
                'parametros.areaVanosM2' => ['El area de vanos debe ser menor que el area total del muro.'],
            ]);
        }

        return [$areaBruta, $areaBruta - $vanos];
    }

    private function dosificacionMortero(float $volumenHumedo, float $proporcionArena): array
    {
        $volumenSeco = $volumenHumedo * self::FACTOR_VOLUMEN_SECO;
        $partes = 1 + $proporcionArena;
        $volumenCemento = $volumenSeco / $partes;
        $volumenArena = $volumenSeco * $proporcionArena / $partes;
        $bolsasCemento = (int) ceil(
            $volumenCemento * self::DENSIDAD_CEMENTO_KG_M3 / self::PESO_BOLSA_CEMENTO_KG,
        );

        return [$this->redondear($volumenArena, 3), $bolsasCemento];
    }

    private function material(string $nombre, string $unidad, float|int $cantidad, mixed $precio): array
    {
        $precioUnitario = is_numeric($precio) && (float) $precio > 0 ? (float) $precio : null;
        $cantidadNormalizada = $unidad === 'm3' ? $this->redondear((float) $cantidad, 3) : (int) $cantidad;

        return [
            'material' => $nombre,
            'unidad' => $unidad,
            'cantidad' => $cantidadNormalizada,
            'precioUnitario' => $precioUnitario,
            'costoEstimado' => $precioUnitario === null
                ? 0
                : $this->redondear($cantidadNormalizada * $precioUnitario, 2),
        ];
    }

    private function costoTotal(array $materiales): float
    {
        return $this->redondear(array_sum(array_column($materiales, 'costoEstimado')), 2);
    }

    private function redondear(float $valor, int $decimales): float
    {
        return round($valor, $decimales);
    }

    private function numeroEtiqueta(float $valor): string
    {
        return rtrim(rtrim(number_format($valor, 2, '.', ''), '0'), '.');
    }
}

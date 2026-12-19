<?php

namespace App\Services;

use Illuminate\Http\Client\ConnectionException;
use Illuminate\Support\Facades\Http;
use RuntimeException;

class ServicioGeminiPlano
{
    public function analizar(
        string $contenido,
        string $mimeType,
        ?string $escala,
        ?float $medidaReferencia,
        ?string $descripcionReferencia,
    ): array {
        $apiKey = trim((string) config('services.gemini.key'));
        if ($apiKey === '') {
            throw new RuntimeException('Gemini no esta configurado. Agrega GEMINI_API_KEY en el servidor.');
        }

        $modelo = (string) config('services.gemini.model', 'gemini-3.5-flash');
        $url = rtrim((string) config('services.gemini.url', 'https://generativelanguage.googleapis.com/v1beta'), '/')
            ."/models/{$modelo}:generateContent";

        try {
            $respuesta = Http::timeout((int) config('services.gemini.timeout', 120))
                ->connectTimeout(15)
                ->retry(2, 1200, throw: false)
                ->withHeaders(['x-goog-api-key' => $apiKey])
                ->post($url, [
                    'contents' => [[
                        'parts' => [
                            ['inline_data' => ['mime_type' => $mimeType, 'data' => base64_encode($contenido)]],
                            ['text' => $this->prompt($escala, $medidaReferencia, $descripcionReferencia)],
                        ],
                    ]],
                    'generationConfig' => [
                        'temperature' => 0.1,
                        'responseMimeType' => 'application/json',
                        'responseSchema' => $this->schema(),
                    ],
                ]);
        } catch (ConnectionException $exception) {
            throw new RuntimeException('No se pudo conectar con Gemini. Intenta nuevamente.', previous: $exception);
        }

        if (! $respuesta->successful()) {
            $mensaje = $respuesta->json('error.message') ?: 'Gemini no pudo analizar el plano.';
            throw new RuntimeException((string) $mensaje);
        }

        $texto = $respuesta->json('candidates.0.content.parts.0.text');
        if (! is_string($texto) || trim($texto) === '') {
            throw new RuntimeException('Gemini no devolvio metrados verificables para este archivo.');
        }

        $datos = json_decode($this->limpiarJson($texto), true);
        if (! is_array($datos) || ! isset($datos['elementos']) || ! is_array($datos['elementos'])) {
            throw new RuntimeException('La respuesta de Gemini no tiene el formato esperado.');
        }

        return [
            'modelo' => $modelo,
            'datos' => $datos,
            'metrados' => $this->normalizarMetrados($datos['elementos']),
        ];
    }

    private function prompt(?string $escala, ?float $medidaReferencia, ?string $descripcionReferencia): string
    {
        $referencia = $escala
            ? "Escala declarada por el usuario: {$escala}."
            : "Medida real de referencia: {$medidaReferencia} m para ".($descripcionReferencia ?: 'el elemento indicado por el usuario').'.';

        return <<<PROMPT
Actua como metrador de arquitectura. Analiza este plano para preparar una revision humana previa a un presupuesto de construccion en Peru.
{$referencia}

Reglas obligatorias:
- Extrae solo medidas visibles o calculables con evidencia en el plano. No inventes dimensiones, materiales, precios ni partidas estructurales.
- Identifica ambientes, muros, pisos, techos, puertas, ventanas y otros elementos medibles.
- Usa metros, metros cuadrados y metros cubicos. Si un dato no se puede determinar, devuelve null.
- Para cada elemento incluye una confianza de 0 a 100 y explica cualquier duda en observacion.
- La geometria es opcional. Si es visible, usa una caja normalizada [yMin, xMin, yMax, xMax] entre 0 y 1000.
- Marca requiereRevision=true si hay texto ilegible, falta escala, existen cotas contradictorias o la confianza global es menor de 80.
- Resume advertencias concretas. La respuesta sera corregida y confirmada por un profesional antes de calcular costos.
PROMPT;
    }

    private function schema(): array
    {
        $numeroNullable = ['type' => 'number', 'nullable' => true];

        return [
            'type' => 'object',
            'properties' => [
                'resumen' => ['type' => 'string'],
                'requiereRevision' => ['type' => 'boolean'],
                'advertencias' => ['type' => 'array', 'items' => ['type' => 'string']],
                'elementos' => [
                    'type' => 'array',
                    'items' => [
                        'type' => 'object',
                        'properties' => [
                            'tipo' => ['type' => 'string', 'enum' => ['ambiente', 'muro', 'piso', 'techo', 'puerta', 'ventana', 'otro']],
                            'nombre' => ['type' => 'string'],
                            'largoM' => $numeroNullable,
                            'anchoM' => $numeroNullable,
                            'altoM' => $numeroNullable,
                            'cantidad' => ['type' => 'number'],
                            'perimetroM' => $numeroNullable,
                            'areaM2' => $numeroNullable,
                            'volumenM3' => $numeroNullable,
                            'confianza' => ['type' => 'number'],
                            'observacion' => ['type' => 'string', 'nullable' => true],
                            'caja' => [
                                'type' => 'array',
                                'nullable' => true,
                                'items' => ['type' => 'number'],
                            ],
                        ],
                        'required' => ['tipo', 'nombre', 'cantidad', 'confianza'],
                    ],
                ],
            ],
            'required' => ['resumen', 'requiereRevision', 'advertencias', 'elementos'],
        ];
    }

    private function normalizarMetrados(array $elementos): array
    {
        $tipos = ['ambiente', 'muro', 'piso', 'techo', 'puerta', 'ventana', 'otro'];
        $resultado = [];

        foreach ($elementos as $indice => $elemento) {
            if (! is_array($elemento) || trim((string) ($elemento['nombre'] ?? '')) === '') {
                continue;
            }

            $tipo = in_array($elemento['tipo'] ?? '', $tipos, true) ? $elemento['tipo'] : 'otro';
            $largo = $this->numero($elemento['largoM'] ?? null);
            $ancho = $this->numero($elemento['anchoM'] ?? null);
            $alto = $this->numero($elemento['altoM'] ?? null);
            $cantidad = max(0.001, $this->numero($elemento['cantidad'] ?? 1) ?? 1);
            $perimetro = $this->numero($elemento['perimetroM'] ?? null);
            $area = $this->numero($elemento['areaM2'] ?? null);
            $volumen = $this->numero($elemento['volumenM3'] ?? null);

            if ($perimetro === null && $largo !== null && $ancho !== null && in_array($tipo, ['ambiente', 'piso', 'techo'], true)) {
                $perimetro = 2 * ($largo + $ancho);
            }
            if ($area === null && $largo !== null && $ancho !== null) {
                $area = $largo * $ancho;
            }
            if ($area === null && $largo !== null && $alto !== null && $tipo === 'muro') {
                $area = $largo * $alto;
            }
            if ($volumen === null && $largo !== null && $ancho !== null && $alto !== null && $tipo === 'otro') {
                $volumen = $largo * $ancho * $alto;
            }

            $resultado[] = [
                'tipo' => $tipo,
                'nombre' => trim((string) $elemento['nombre']),
                'largo_m' => $largo,
                'ancho_m' => $ancho,
                'alto_m' => $alto,
                'cantidad' => round($cantidad, 3),
                'perimetro_m' => $this->redondear($perimetro),
                'area_m2' => $this->redondear($area),
                'volumen_m3' => $this->redondear($volumen),
                'confianza' => min(100, max(0, $this->numero($elemento['confianza'] ?? 0) ?? 0)),
                'fuente' => 'ia',
                'incluido' => true,
                'observacion' => $this->textoOpcional($elemento['observacion'] ?? null),
                'geometria' => $this->caja($elemento['caja'] ?? null),
                'orden' => $indice + 1,
            ];
        }

        if ($resultado === []) {
            throw new RuntimeException('No se detectaron elementos medibles. Revisa la calidad del plano o la referencia de escala.');
        }

        return $resultado;
    }

    private function limpiarJson(string $texto): string
    {
        return trim(preg_replace('/^```(?:json)?|```$/m', '', trim($texto)) ?? $texto);
    }

    private function numero(mixed $valor): ?float
    {
        return is_numeric($valor) && (float) $valor >= 0 ? (float) $valor : null;
    }

    private function redondear(?float $valor): ?float
    {
        return $valor === null ? null : round($valor, 3);
    }

    private function textoOpcional(mixed $valor): ?string
    {
        $texto = trim((string) $valor);
        return $texto === '' ? null : $texto;
    }

    private function caja(mixed $valor): ?array
    {
        if (! is_array($valor) || count($valor) !== 4) {
            return null;
        }

        return array_map(fn (mixed $coordenada): float => min(1000, max(0, (float) $coordenada)), array_values($valor));
    }
}

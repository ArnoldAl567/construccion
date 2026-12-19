<?php

use App\Http\Middleware\AutenticarApiToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->withoutMiddleware(AutenticarApiToken::class);
    config([
        'services.gemini.key' => 'clave-prueba',
        'services.gemini.model' => 'gemini-prueba',
        'services.gemini.url' => 'https://gemini.test/v1beta',
    ]);

    $usuarioId = DB::table('usuarios')->insertGetId([
        'nombre' => 'Administrador de metrados',
        'usuario' => 'admin.metrados',
        'email' => 'metrados@example.com',
        'password' => bcrypt('secreto'),
        'cargo' => 'Administrador',
        'activo' => true,
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $this->obraId = DB::table('obras')->insertGetId([
        'codigo' => 'OBR-PLANO-001',
        'nombre' => 'Vivienda de prueba',
        'responsable_id' => $usuarioId,
        'ubicacion' => 'Lima',
        'presupuesto_aprobado' => 80000,
        'ingresos_recibidos' => 0,
        'gastos_acumulados' => 0,
        'porcentaje_avance' => 0,
        'estado' => 'en_ejecucion',
        'fecha_inicio' => '2026-08-01',
        'fecha_fin_estimada' => '2026-12-31',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
});

function respuestaGeminiPlano(): array
{
    return [
        'candidates' => [[
            'content' => [
                'parts' => [[
                    'text' => json_encode([
                        'resumen' => 'Plano arquitectonico de una vivienda.',
                        'requiereRevision' => true,
                        'advertencias' => ['Confirmar la altura del dormitorio.'],
                        'elementos' => [[
                            'tipo' => 'ambiente',
                            'nombre' => 'Dormitorio principal',
                            'largoM' => 4,
                            'anchoM' => 3,
                            'altoM' => 2.4,
                            'cantidad' => 1,
                            'perimetroM' => null,
                            'areaM2' => null,
                            'volumenM3' => null,
                            'confianza' => 76,
                            'observacion' => 'Altura tomada de la nota general.',
                            'caja' => [100, 120, 480, 560],
                        ]],
                    ]),
                ]],
            ],
        ]],
    ];
}

it('analiza y conserva el plano con metrados editables sin inventar precios', function (): void {
    Http::fake(['https://gemini.test/*' => Http::response(respuestaGeminiPlano())]);

    $respuesta = $this->post('/api/v1/analisis-planos', [
        'obraId' => $this->obraId,
        'nombre' => 'Plano arquitectura v1',
        'archivo' => UploadedFile::fake()->createWithContent('plano.png', 'contenido-imagen-de-prueba'),
        'escala' => '1:50',
    ])->assertCreated()
        ->assertJsonPath('datos.estado', 'revision')
        ->assertJsonPath('datos.metrados.0.areaM2', 12)
        ->assertJsonPath('datos.metrados.0.perimetroM', 14)
        ->assertJsonPath('datos.requiereRevision', true)
        ->assertJsonPath('datos.modeloIa', 'gemini-prueba');

    $id = (int) $respuesta->json('datos.id');
    expect(DB::table('analisis_planos')->where('id', $id)->value('archivo_contenido'))->not->toBeNull()
        ->and(DB::table('metrados_plano')->where('analisis_plano_id', $id)->count())->toBe(1)
        ->and(DB::table('presupuestos_planos')->count())->toBe(0);

    Http::assertSent(fn ($request): bool => $request->hasHeader('x-goog-api-key', 'clave-prueba')
        && str_contains($request->url(), 'gemini-prueba:generateContent'));

    $this->get("/api/v1/analisis-planos/{$id}/archivo")
        ->assertOk()
        ->assertHeader('content-type', 'image/png');
});

it('permite corregir, confirmar y generar un presupuesto con precios validados por el usuario', function (): void {
    Http::fake(['https://gemini.test/*' => Http::response(respuestaGeminiPlano())]);
    $id = (int) $this->post('/api/v1/analisis-planos', [
        'obraId' => $this->obraId,
        'nombre' => 'Plano corregible',
        'archivo' => UploadedFile::fake()->createWithContent('plano.pdf', '%PDF-1.4 prueba'),
        'medidaReferenciaM' => 4,
        'descripcionReferencia' => 'Ancho exterior del frente',
    ])->assertCreated()->json('datos.id');

    $this->putJson("/api/v1/analisis-planos/{$id}/metrados", [
        'metrados' => [[
            'tipo' => 'ambiente',
            'nombre' => 'Dormitorio validado',
            'largoM' => 4,
            'anchoM' => 3.2,
            'altoM' => 2.5,
            'cantidad' => 1,
            'perimetroM' => 14.4,
            'areaM2' => 12.8,
            'volumenM3' => null,
            'confianza' => 100,
            'incluido' => true,
            'observacion' => 'Medidas verificadas en campo.',
            'geometria' => [100, 120, 480, 560],
        ]],
    ])->assertOk()->assertJsonPath('datos.metrados.0.fuente', 'editado');

    $this->postJson("/api/v1/analisis-planos/{$id}/confirmar")
        ->assertOk()
        ->assertJsonPath('datos.estado', 'confirmado');

    $presupuesto = $this->postJson("/api/v1/analisis-planos/{$id}/presupuesto")
        ->assertOk()
        ->assertJsonPath('datos.estado', 'presupuesto_generado')
        ->assertJsonPath('datos.presupuesto.estado', 'borrador')
        ->assertJsonPath('datos.presupuesto.total', 0)
        ->assertJsonCount(3, 'datos.presupuesto.partidas');

    $presupuestoId = (int) $presupuesto->json('datos.presupuesto.id');
    $partidas = collect($presupuesto->json('datos.presupuesto.partidas'))->map(fn (array $partida, int $indice): array => [
        'metradoId' => $partida['metradoId'],
        'codigo' => $partida['codigo'],
        'categoria' => $partida['categoria'],
        'descripcion' => $partida['descripcion'],
        'unidad' => $partida['unidad'],
        'metrado' => $partida['metrado'],
        'precioUnitario' => 30 + ($indice * 10),
        'observacion' => null,
    ])->all();

    $otroAnalisisId = DB::table('analisis_planos')->insertGetId([
        'obra_id' => $this->obraId,
        'nombre' => 'Otro plano',
        'archivo_nombre' => 'otro.png',
        'mime_type' => 'image/png',
        'archivo_tamano' => 4,
        'archivo_contenido' => 'otro',
        'estado' => 'revision',
        'version' => 1,
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $metradoAjenoId = DB::table('metrados_plano')->insertGetId([
        'analisis_plano_id' => $otroAnalisisId,
        'tipo' => 'ambiente',
        'nombre' => 'Metrado ajeno',
        'cantidad' => 1,
        'fuente' => 'editado',
        'incluido' => true,
        'orden' => 1,
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $partidasConMetradoAjeno = $partidas;
    $partidasConMetradoAjeno[0]['metradoId'] = $metradoAjenoId;

    $this->putJson("/api/v1/presupuestos-planos/{$presupuestoId}", [
        'estado' => 'borrador',
        'gastosGeneralesPct' => 10,
        'utilidadPct' => 8,
        'igvPct' => 18,
        'partidas' => $partidasConMetradoAjeno,
    ])->assertUnprocessable()
        ->assertJsonValidationErrors('partidas');

    $this->putJson("/api/v1/presupuestos-planos/{$presupuestoId}", [
        'estado' => 'confirmado',
        'gastosGeneralesPct' => 10,
        'utilidadPct' => 8,
        'igvPct' => 18,
        'partidas' => $partidas,
    ])->assertOk()
        ->assertJsonPath('datos.presupuesto.estado', 'confirmado');

    expect((float) DB::table('presupuestos_planos')->where('id', $presupuestoId)->value('total'))->toBeGreaterThan(0);
});

it('conserva el registro y muestra un error real cuando Gemini no esta configurado', function (): void {
    config(['services.gemini.key' => '']);

    $this->post('/api/v1/analisis-planos', [
        'obraId' => $this->obraId,
        'nombre' => 'Plano sin configuracion',
        'archivo' => UploadedFile::fake()->createWithContent('plano.png', 'contenido'),
        'escala' => '1:100',
    ])->assertStatus(503)
        ->assertJsonPath('exito', false);

    expect(DB::table('analisis_planos')->value('estado'))->toBe('error')
        ->and(DB::table('analisis_planos')->value('error_ia'))->toContain('GEMINI_API_KEY');
    $this->getJson('/api/v1/analisis-planos')
        ->assertOk()
        ->assertJsonPath('datos.0.estado', 'error');
});

it('archiva y restaura el plano con todos sus metrados', function (): void {
    Http::fake(['https://gemini.test/*' => Http::response(respuestaGeminiPlano())]);
    $id = (int) $this->post('/api/v1/analisis-planos', [
        'obraId' => $this->obraId,
        'nombre' => 'Plano para archivo',
        'archivo' => UploadedFile::fake()->createWithContent('plano.png', 'contenido'),
        'escala' => '1:50',
    ])->assertCreated()->json('datos.id');

    $this->deleteJson("/api/v1/analisis-planos/{$id}")
        ->assertOk();

    $this->getJson('/api/v1/analisis-planos')
        ->assertOk()
        ->assertJsonCount(0, 'datos');
    $this->getJson('/api/v1/archivo')
        ->assertOk()
        ->assertJsonPath('datos.0.tipo', 'analisis-planos')
        ->assertJsonPath('datos.0.referencias', 1);

    $this->patchJson("/api/v1/archivo/analisis-planos/{$id}/restaurar")
        ->assertOk();
    $this->getJson('/api/v1/analisis-planos')
        ->assertOk()
        ->assertJsonPath('datos.0.nombre', 'Plano para archivo');
});

<?php

use App\Http\Middleware\AutenticarApiToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->withoutMiddleware(AutenticarApiToken::class);

    $usuarioId = DB::table('usuarios')->insertGetId([
        'nombre' => 'Administrador calculos',
        'usuario' => 'admin.calculos',
        'email' => 'calculos@example.com',
        'password' => bcrypt('secreto'),
        'cargo' => 'Administrador',
        'activo' => true,
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $this->obraId = DB::table('obras')->insertGetId([
        'codigo' => 'OBR-CAL-001',
        'nombre' => 'Obra de prueba de calculos',
        'responsable_id' => $usuarioId,
        'ubicacion' => 'Lima',
        'presupuesto_aprobado' => 50000,
        'ingresos_recibidos' => 0,
        'gastos_acumulados' => 0,
        'porcentaje_avance' => 10,
        'estado' => 'en_ejecucion',
        'fecha_inicio' => '2026-08-01',
        'fecha_fin_estimada' => '2026-12-31',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
});

function parametrosAsentado(array $cambios = []): array
{
    return [
        'tipoLadrillo' => 'King Kong 18 huecos',
        'largoM' => 10,
        'altoM' => 2.5,
        'areaVanosM2' => 3,
        'desperdicioPct' => 5,
        'proporcionArena' => 5,
        'largoLadrilloCm' => 24,
        'altoLadrilloCm' => 9,
        'anchoLadrilloCm' => 13,
        'juntaCm' => 1.5,
        'precioLadrillo' => 1.2,
        'precioArena' => 80,
        'precioCemento' => 32,
        ...$cambios,
    ];
}

it('simula asentado de ladrillo con desglose de materiales sin guardar datos', function (): void {
    expect(Schema::hasTable('calculos_obra'))->toBeTrue()
        ->and(Schema::hasTable('calculo_materiales'))->toBeTrue();

    $respuesta = $this->postJson('/api/v1/calculos-obra/simular', [
        'tipo' => 'asentado_ladrillo',
        'parametros' => parametrosAsentado(),
    ])->assertOk()
        ->assertJsonPath('datos.tipo', 'asentado_ladrillo')
        ->assertJsonPath('datos.areaBruta', 25)
        ->assertJsonPath('datos.areaNeta', 22)
        ->assertJsonPath('datos.materiales.0.material', 'Ladrillo')
        ->assertJsonPath('datos.materiales.1.material', 'Arena gruesa')
        ->assertJsonPath('datos.materiales.2.material', 'Cemento');

    expect($respuesta->json('datos.materiales.0.cantidad'))->toBeGreaterThan(800)
        ->and($respuesta->json('datos.materiales.1.cantidad'))->toBeGreaterThan(0)
        ->and($respuesta->json('datos.materiales.2.cantidad'))->toBeGreaterThan(0)
        ->and(DB::table('calculos_obra')->count())->toBe(0);
});

it('guarda, actualiza y archiva un calculo preservando su detalle', function (): void {
    $datos = [
        'obraId' => $this->obraId,
        'trabajoAdicionalId' => null,
        'tipo' => 'asentado_ladrillo',
        'nombre' => 'Muro del primer piso',
        'parametros' => parametrosAsentado(),
        'observacion' => 'Estimacion inicial',
    ];

    $this->postJson('/api/v1/calculos-obra', $datos)->assertCreated();
    $id = (int) DB::table('calculos_obra')->value('id');

    $this->getJson('/api/v1/calculos-obra')
        ->assertOk()
        ->assertJsonPath('datos.0.nombre', 'Muro del primer piso')
        ->assertJsonPath('datos.0.obraId', $this->obraId)
        ->assertJsonCount(3, 'datos.0.resultado.materiales');
    expect(DB::table('calculo_materiales')->where('calculo_obra_id', $id)->count())->toBe(3);

    $datos['nombre'] = 'Muro actualizado';
    $datos['parametros'] = parametrosAsentado(['largoM' => 12]);
    $this->putJson("/api/v1/calculos-obra/{$id}", $datos)->assertOk();
    expect(DB::table('calculos_obra')->where('id', $id)->value('nombre'))->toBe('Muro actualizado')
        ->and(DB::table('calculo_materiales')->where('calculo_obra_id', $id)->count())->toBe(3);

    $this->deleteJson("/api/v1/calculos-obra/{$id}")->assertOk();
    expect(DB::table('calculos_obra')->where('id', $id)->value('archived_at'))->not->toBeNull()
        ->and(DB::table('calculo_materiales')->where('calculo_obra_id', $id)->count())->toBe(3);
    $this->getJson('/api/v1/calculos-obra')->assertJsonCount(0, 'datos');

    $this->getJson('/api/v1/archivo')
        ->assertOk()
        ->assertJsonPath('datos.0.tipo', 'calculos-obra')
        ->assertJsonPath('datos.0.referencias', 3);
    $this->patchJson("/api/v1/archivo/calculos-obra/{$id}/restaurar")->assertOk();
    expect(DB::table('calculos_obra')->where('id', $id)->value('archived_at'))->toBeNull();
    $this->getJson('/api/v1/calculos-obra')->assertJsonCount(1, 'datos');
});

it('calcula tarrajeo y rechaza vanos que consumen toda el area', function (): void {
    $this->postJson('/api/v1/calculos-obra/simular', [
        'tipo' => 'tarrajeo',
        'parametros' => [
            'largoM' => 8,
            'altoM' => 2.5,
            'areaVanosM2' => 2,
            'caras' => 2,
            'espesorCm' => 1.5,
            'desperdicioPct' => 5,
            'proporcionArena' => 5,
            'precioArena' => null,
            'precioCemento' => null,
        ],
    ])->assertOk()
        ->assertJsonPath('datos.areaNeta', 18)
        ->assertJsonPath('datos.areaTrabajo', 36)
        ->assertJsonPath('datos.materiales.0.material', 'Arena fina')
        ->assertJsonCount(2, 'datos.materiales');

    $this->postJson('/api/v1/calculos-obra/simular', [
        'tipo' => 'asentado_ladrillo',
        'parametros' => parametrosAsentado(['areaVanosM2' => 25]),
    ])->assertUnprocessable()
        ->assertJsonValidationErrors('parametros.areaVanosM2');
});

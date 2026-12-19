<?php

use App\Http\Middleware\AutenticarApiToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->withoutMiddleware(AutenticarApiToken::class);

    DB::table('usuarios')->insert([
        'nombre' => 'Usuario de prueba',
        'usuario' => 'formulario.obras',
        'email' => 'formulario-obras@example.com',
        'password' => bcrypt('secreto'),
        'cargo' => 'Administrador',
        'activo' => true,
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->datosObra = [
        'nombre' => 'Obra nueva',
        'fechaInicio' => '2026-07-01',
        'fechaFin' => '2026-12-31',
    ];
});

it('crea obras activas con codigos unicos sin exigir ubicacion ni presupuesto', function (): void {
    $this->postJson('/api/v1/obras', $this->datosObra)->assertCreated();
    $this->postJson('/api/v1/obras', [
        ...$this->datosObra,
        'nombre' => 'Otra obra nueva',
        'ubicacion' => null,
        'presupuesto' => null,
    ])->assertCreated();

    $obras = DB::table('obras')->whereIn('nombre', ['Obra nueva', 'Otra obra nueva'])->get();
    expect($obras)->toHaveCount(2)
        ->and($obras->pluck('codigo')->unique())->toHaveCount(2);

    foreach ($obras as $obra) {
        expect($obra->codigo)->toMatch('/^OBR-[0-9A-Z]{26}$/')
            ->and($obra->estado)->toBe('en_ejecucion')
            ->and($obra->ubicacion)->toBe('')
            ->and((float) $obra->presupuesto_aprobado)->toBe(0.0);
    }
});

it('permite agregar el presupuesto despues sin cambiar el codigo ni reactivar la obra', function (): void {
    $this->postJson('/api/v1/obras', $this->datosObra)->assertCreated();
    $obra = DB::table('obras')->where('nombre', $this->datosObra['nombre'])->first();

    $this->patchJson("/api/v1/obras/{$obra->id}/estado", ['estado' => 'finalizada'])->assertOk();
    $this->putJson("/api/v1/obras/{$obra->id}", [
        ...$this->datosObra,
        'ubicacion' => null,
        'presupuesto' => 50000.50,
    ])->assertOk();

    $this->assertDatabaseHas('obras', [
        'id' => $obra->id,
        'codigo' => $obra->codigo,
        'estado' => 'finalizada',
        'ubicacion' => '',
        'presupuesto_aprobado' => 50000.50,
    ]);
});

it('calcula y ordena el avance con las planillas de cada obra, sin usar el avance histórico', function (): void {
    $this->postJson('/api/v1/obras', [
        ...$this->datosObra,
        'presupuesto' => 50000,
        'avance' => 80,
    ])->assertCreated();
    $this->postJson('/api/v1/obras', [
        ...$this->datosObra,
        'nombre' => 'Obra sin presupuesto',
    ])->assertCreated();

    $obraId = DB::table('obras')->where('nombre', 'Obra nueva')->value('id');
    $sinPresupuestoId = DB::table('obras')->where('nombre', 'Obra sin presupuesto')->value('id');
    $this->assertDatabaseHas('obras', ['id' => $obraId, 'porcentaje_avance' => 0]);
    DB::table('obras')->where('id', $sinPresupuestoId)->update(['porcentaje_avance' => 99]);

    $planilla = [
        'periodo' => 'Semana 1',
        'trabajadores' => 1,
        'fecha_inicio' => '2026-07-01',
        'fecha_fin' => '2026-07-04',
        'created_at' => now(),
        'updated_at' => now(),
    ];
    DB::table('planillas')->insert([
        [...$planilla, 'obra_id' => $obraId, 'estado' => 'pagada', 'total' => 12500],
        [
            ...$planilla,
            'periodo' => 'Semana 2',
            'fecha_inicio' => '2026-07-06',
            'fecha_fin' => '2026-07-11',
            'obra_id' => $obraId,
            'estado' => 'pendiente',
            'total' => 2500,
        ],
        [...$planilla, 'obra_id' => $sinPresupuestoId, 'estado' => 'pendiente', 'total' => 80000],
    ]);

    $this->getJson('/api/v1/obras?orden=avance&paginar=1&porPagina=1')
        ->assertOk()
        ->assertJsonPath('datos.items.0.id', $obraId)
        ->assertJsonPath('datos.items.0.avance', 30);
    $this->getJson('/api/v1/obras?orden=avance&paginar=1&porPagina=1&page=2')
        ->assertOk()
        ->assertJsonPath('datos.items.0.id', $sinPresupuestoId)
        ->assertJsonPath('datos.items.0.avance', 0);
    $this->getJson('/api/v1/dashboard/resumen')
        ->assertOk()
        ->assertJsonPath('datos.avance', 30)
        ->assertJsonPath('datos.obrasRecientes.1.avance', 30);

    $this->putJson("/api/v1/obras/{$obraId}", [
        ...$this->datosObra,
        'presupuesto' => 10000,
    ])->assertOk();
    $this->getJson('/api/v1/obras?orden=avance')
        ->assertOk()
        ->assertJsonPath('datos.0.avance', 150);
});

<?php

use App\Http\Middleware\AutenticarApiToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->withoutMiddleware(AutenticarApiToken::class);

    $this->cargoId = DB::table('cargos')->insertGetId([
        'codigo' => 'operario_prueba',
        'nombre' => 'Operario de prueba',
        'sueldo' => 900,
        'estado' => 'activo',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $this->trabajadorId = DB::table('trabajadores')->insertGetId([
        'nombres' => 'Mario',
        'apellidos' => 'Ramos Soto',
        'dni' => '74859612',
        'cargo_id' => $this->cargoId,
        'sueldo' => 900,
        'estado' => 'activo',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $this->trabajadorNoAsignadoId = DB::table('trabajadores')->insertGetId([
        'nombres' => 'Lucia',
        'apellidos' => 'Vega Leon',
        'dni' => '78451236',
        'cargo_id' => $this->cargoId,
        'sueldo' => 900,
        'estado' => 'activo',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $usuarioId = DB::table('usuarios')->insertGetId([
        'nombre' => 'Usuario de prueba',
        'usuario' => 'usuario.obra.trabajadores',
        'email' => 'obra-trabajadores@example.com',
        'password' => bcrypt('secreto'),
        'cargo' => 'Administrador',
        'activo' => true,
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $crearObra = function (string $codigo, string $nombre) use ($usuarioId): int {
        return DB::table('obras')->insertGetId([
            'codigo' => $codigo,
            'nombre' => $nombre,
            'cliente_principal_id' => null,
            'responsable_id' => $usuarioId,
            'ubicacion' => 'Lima',
            'presupuesto_aprobado' => 100000,
            'ingresos_recibidos' => 0,
            'gastos_acumulados' => 0,
            'porcentaje_avance' => 10,
            'estado' => 'en_ejecucion',
            'fecha_inicio' => '2026-07-01',
            'fecha_fin_estimada' => '2026-12-31',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    };

    $this->obraUnoId = $crearObra('OBR-TRA-001', 'Obra uno');
    $this->obraDosId = $crearObra('OBR-TRA-002', 'Obra dos');
    $this->obraTresId = $crearObra('OBR-TRA-003', 'Obra tres');
});

it('asigna un trabajador a varias obras sin fechas de ingreso ni salida', function (): void {
    expect(Schema::hasTable('obra_trabajador'))->toBeTrue()
        ->and(Schema::hasColumn('obra_trabajador', 'fecha_ingreso'))->toBeFalse()
        ->and(Schema::hasColumn('obra_trabajador', 'fecha_salida'))->toBeFalse();

    $this->putJson("/api/v1/obras/{$this->obraUnoId}/trabajadores", [
        'trabajadorIds' => [$this->trabajadorId],
    ])->assertOk();
    $this->putJson("/api/v1/obras/{$this->obraDosId}/trabajadores", [
        'trabajadorIds' => [$this->trabajadorId],
    ])->assertOk();

    $this->assertDatabaseHas('obra_trabajador', [
        'obra_id' => $this->obraUnoId,
        'trabajador_id' => $this->trabajadorId,
    ]);
    $this->assertDatabaseHas('obra_trabajador', [
        'obra_id' => $this->obraDosId,
        'trabajador_id' => $this->trabajadorId,
    ]);

    $this->getJson('/api/v1/obras')
        ->assertOk()
        ->assertJsonFragment([
            'id' => $this->trabajadorId,
            'nombre' => 'Mario Ramos Soto',
            'cargo' => 'Operario de prueba',
            'estado' => 'activo',
        ]);
});

it('solo incluye trabajadores asignados a la obra en una planilla', function (): void {
    $this->putJson("/api/v1/obras/{$this->obraUnoId}/trabajadores", [
        'trabajadorIds' => [$this->trabajadorId],
    ])->assertOk();

    $this->postJson('/api/v1/planillas', [
        'obraId' => $this->obraUnoId,
        'fechaInicio' => '2026-07-20',
        'fechaFin' => '2026-07-25',
        'detalles' => [[
            'trabajadorId' => $this->trabajadorNoAsignadoId,
            'diasTrabajados' => 1,
            'horasExtras' => 0,
        ]],
    ])
        ->assertUnprocessable()
        ->assertJsonFragment([
            'mensaje' => 'Solo puedes incluir trabajadores asignados a la obra. Revisa: Lucia Vega Leon.',
        ]);
});

it('reparte jornadas entre obras y evita superar los dias disponibles', function (): void {
    foreach ([$this->obraUnoId, $this->obraDosId, $this->obraTresId] as $obraId) {
        $this->putJson("/api/v1/obras/{$obraId}/trabajadores", [
            'trabajadorIds' => [$this->trabajadorId],
        ])->assertOk();
    }

    $planilla = fn (int $obraId, float $dias) => [
        'obraId' => $obraId,
        'fechaInicio' => '2026-07-20',
        'fechaFin' => '2026-07-25',
        'detalles' => [[
            'trabajadorId' => $this->trabajadorId,
            'diasTrabajados' => $dias,
            'horasExtras' => 0,
        ]],
    ];

    $this->postJson('/api/v1/planillas', $planilla($this->obraUnoId, 3))->assertCreated();
    $this->postJson('/api/v1/planillas', $planilla($this->obraDosId, 3))->assertCreated();
    $this->postJson('/api/v1/planillas', $planilla($this->obraTresId, 1))
        ->assertUnprocessable()
        ->assertJsonFragment([
            'mensaje' => 'Mario Ramos Soto ya tiene 6 dias asignados en otras obras dentro de un periodo coincidente. Solo dispone de 6 dias entre 20/07/2026 y 25/07/2026.',
        ]);
});

it('no retira una asignacion usada por una planilla pendiente', function (): void {
    $this->putJson("/api/v1/obras/{$this->obraUnoId}/trabajadores", [
        'trabajadorIds' => [$this->trabajadorId],
    ])->assertOk();
    $this->postJson('/api/v1/planillas', [
        'obraId' => $this->obraUnoId,
        'fechaInicio' => '2026-07-20',
        'fechaFin' => '2026-07-25',
        'detalles' => [[
            'trabajadorId' => $this->trabajadorId,
            'diasTrabajados' => 3,
            'horasExtras' => 0,
        ]],
    ])->assertCreated();

    $this->putJson("/api/v1/obras/{$this->obraUnoId}/trabajadores", [
        'trabajadorIds' => [],
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('trabajadorIds');

    $this->assertDatabaseHas('obra_trabajador', [
        'obra_id' => $this->obraUnoId,
        'trabajador_id' => $this->trabajadorId,
    ]);
});

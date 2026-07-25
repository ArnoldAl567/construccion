<?php

use App\Http\Middleware\AutenticarApiToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->withoutMiddleware(AutenticarApiToken::class);

    $crearCliente = function (string $nombres, string $apellidos): int {
        return DB::table('clientes')->insertGetId([
            'razon_social' => "{$nombres} {$apellidos}",
            'nombres' => $nombres,
            'apellidos' => $apellidos,
            'ruc' => null,
            'contacto' => null,
            'telefono' => '999111222',
            'email' => null,
            'direccion' => null,
            'estado' => 'activo',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    };

    $this->clientePrincipalId = $crearCliente('Ana', 'Torres');
    $this->clienteSecundarioId = $crearCliente('Luis', 'Ramos');
    $this->clienteAjenoId = $crearCliente('Maria', 'Salas');

    $usuarioId = DB::table('usuarios')->insertGetId([
        'nombre' => 'Usuario de prueba',
        'usuario' => 'usuario.obra.clientes',
        'email' => 'obra-clientes@example.com',
        'password' => bcrypt('secreto'),
        'cargo' => 'Administrador',
        'activo' => true,
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->obraId = DB::table('obras')->insertGetId([
        'codigo' => 'OBR-CLI-001',
        'nombre' => 'Obra con varios clientes',
        'cliente_principal_id' => $this->clientePrincipalId,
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
    DB::table('obra_cliente')->insert([
        'obra_id' => $this->obraId,
        'cliente_id' => $this->clientePrincipalId,
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->tipoIngresoId = DB::table('tipos_ingreso')->where('nombre', 'Valorizacion')->value('id');
});

it('administra varios clientes y un principal opcional por obra', function (): void {
    expect(Schema::hasTable('obra_cliente'))->toBeTrue()
        ->and(Schema::hasColumn('obras', 'cliente_principal_id'))->toBeTrue()
        ->and(Schema::hasColumn('obras', 'cliente_id'))->toBeFalse();

    $this->putJson("/api/v1/obras/{$this->obraId}/clientes", [
        'clienteIds' => [$this->clientePrincipalId, $this->clienteSecundarioId],
        'clientePrincipalId' => $this->clienteSecundarioId,
    ])->assertOk();

    $this->assertDatabaseHas('obra_cliente', [
        'obra_id' => $this->obraId,
        'cliente_id' => $this->clientePrincipalId,
    ]);
    $this->assertDatabaseHas('obra_cliente', [
        'obra_id' => $this->obraId,
        'cliente_id' => $this->clienteSecundarioId,
    ]);
    $this->assertDatabaseHas('obras', [
        'id' => $this->obraId,
        'cliente_principal_id' => $this->clienteSecundarioId,
    ]);

    $this->getJson('/api/v1/obras')
        ->assertOk()
        ->assertJsonFragment([
            'clientePrincipalId' => $this->clienteSecundarioId,
            'cliente' => 'Luis Ramos',
        ])
        ->assertJsonFragment([
            'id' => $this->clientePrincipalId,
            'nombre' => 'Ana Torres',
            'esPrincipal' => false,
        ])
        ->assertJsonFragment([
            'id' => $this->clienteSecundarioId,
            'nombre' => 'Luis Ramos',
            'esPrincipal' => true,
        ]);

    $this->putJson("/api/v1/obras/{$this->obraId}/clientes", [
        'clienteIds' => [$this->clientePrincipalId, $this->clienteSecundarioId],
        'clientePrincipalId' => null,
    ])->assertOk();

    $this->assertDatabaseHas('obras', [
        'id' => $this->obraId,
        'cliente_principal_id' => null,
    ]);
});

it('solo permite ingresos de clientes asociados a la obra', function (): void {
    $ingreso = [
        'obraId' => $this->obraId,
        'clienteId' => $this->clienteAjenoId,
        'tipoIngresoId' => $this->tipoIngresoId,
        'monto' => 1200,
        'fecha' => '2026-07-24',
        'estado' => 'pendiente',
    ];

    $this->postJson('/api/v1/ingresos', $ingreso)
        ->assertUnprocessable()
        ->assertJsonValidationErrors('clienteId');

    $this->putJson("/api/v1/obras/{$this->obraId}/clientes", [
        'clienteIds' => [$this->clientePrincipalId, $this->clienteAjenoId],
        'clientePrincipalId' => $this->clientePrincipalId,
    ])->assertOk();

    $this->postJson('/api/v1/ingresos', $ingreso)->assertCreated();
    $this->assertDatabaseHas('ingresos', [
        'obra_id' => $this->obraId,
        'cliente_id' => $this->clienteAjenoId,
    ]);

    $this->putJson("/api/v1/obras/{$this->obraId}/clientes", [
        'clienteIds' => [$this->clientePrincipalId],
        'clientePrincipalId' => $this->clientePrincipalId,
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('clienteIds');

    $this->assertDatabaseHas('obra_cliente', [
        'obra_id' => $this->obraId,
        'cliente_id' => $this->clienteAjenoId,
    ]);
});

it('exige que el cliente principal forme parte de la obra', function (): void {
    $this->putJson("/api/v1/obras/{$this->obraId}/clientes", [
        'clienteIds' => [$this->clientePrincipalId],
        'clientePrincipalId' => $this->clienteSecundarioId,
    ])
        ->assertUnprocessable()
        ->assertJsonValidationErrors('clientePrincipalId');
});

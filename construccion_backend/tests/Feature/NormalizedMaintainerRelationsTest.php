<?php

use App\Http\Middleware\AutenticarApiToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->withoutMiddleware(AutenticarApiToken::class);

    $this->clienteId = DB::table('clientes')->insertGetId([
        'razon_social' => 'Ana Torres',
        'nombres' => 'Ana',
        'apellidos' => 'Torres',
        'ruc' => null,
        'contacto' => null,
        'telefono' => '999111222',
        'email' => null,
        'direccion' => 'Lima',
        'estado' => 'activo',
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $usuarioId = DB::table('usuarios')->insertGetId([
        'nombre' => 'Usuario de prueba',
        'usuario' => 'usuario.relaciones',
        'email' => 'relaciones@example.com',
        'password' => bcrypt('secreto'),
        'cargo' => 'Administrador',
        'activo' => true,
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->obraId = DB::table('obras')->insertGetId([
        'codigo' => 'OBR-REL-001',
        'nombre' => 'Obra relaciones',
        'cliente_principal_id' => $this->clienteId,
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
        'cliente_id' => $this->clienteId,
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->cargoId = DB::table('cargos')->where('codigo', 'operario')->value('id');
    $this->categoriaId = DB::table('categorias_gasto')->where('nombre', 'Servicios')->value('id');
    $this->tipoIngresoId = DB::table('tipos_ingreso')->where('nombre', 'Valorizacion')->value('id');
});

it('guarda las relaciones de mantenedores mediante claves foraneas', function (): void {
    expect(Schema::hasColumn('trabajadores', 'cargo_id'))->toBeTrue()
        ->and(Schema::hasColumn('trabajadores', 'cargo'))->toBeFalse()
        ->and(Schema::hasColumn('gastos', 'categoria_gasto_id'))->toBeTrue()
        ->and(Schema::hasColumn('gastos', 'categoria'))->toBeFalse()
        ->and(Schema::hasColumn('ingresos', 'cliente_id'))->toBeTrue()
        ->and(Schema::hasColumn('ingresos', 'tipo_ingreso_id'))->toBeTrue()
        ->and(Schema::hasColumn('ingresos', 'cliente'))->toBeFalse()
        ->and(Schema::hasColumn('ingresos', 'tipo'))->toBeFalse();

    $this->postJson('/api/v1/trabajadores', [
        'nombres' => 'Pedro',
        'apellidos' => 'Ramirez',
        'dni' => '12345678',
        'cargoId' => $this->cargoId,
        'estado' => 'activo',
    ])->assertCreated();

    $this->postJson('/api/v1/gastos', [
        'obraId' => $this->obraId,
        'categoriaGastoId' => $this->categoriaId,
        'descripcion' => 'Servicio de campo',
        'monto' => 500,
        'fecha' => '2026-07-20',
        'estado' => 'pendiente',
    ])->assertCreated();

    $this->postJson('/api/v1/ingresos', [
        'obraId' => $this->obraId,
        'clienteId' => $this->clienteId,
        'tipoIngresoId' => $this->tipoIngresoId,
        'monto' => 1200,
        'fecha' => '2026-07-20',
        'estado' => 'pendiente',
    ])->assertCreated();

    $this->assertDatabaseHas('trabajadores', ['dni' => '12345678', 'cargo_id' => $this->cargoId]);
    $this->assertDatabaseHas('gastos', [
        'descripcion' => 'Servicio de campo',
        'categoria_gasto_id' => $this->categoriaId,
    ]);
    $this->assertDatabaseHas('ingresos', [
        'obra_id' => $this->obraId,
        'cliente_id' => $this->clienteId,
        'tipo_ingreso_id' => $this->tipoIngresoId,
    ]);
});

it('refleja nombres nuevos sin reescribir las relaciones historicas', function (): void {
    $trabajadorId = DB::table('trabajadores')->insertGetId([
        'nombres' => 'Pedro',
        'apellidos' => 'Ramirez',
        'dni' => '12345678',
        'cargo_id' => $this->cargoId,
        'sueldo' => 2200,
        'estado' => 'activo',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $gastoId = DB::table('gastos')->insertGetId([
        'obra_id' => $this->obraId,
        'categoria_gasto_id' => $this->categoriaId,
        'descripcion' => 'Servicio de campo',
        'monto' => 500,
        'fecha' => '2026-07-20',
        'estado' => 'pendiente',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $ingresoId = DB::table('ingresos')->insertGetId([
        'obra_id' => $this->obraId,
        'cliente_id' => $this->clienteId,
        'tipo_ingreso_id' => $this->tipoIngresoId,
        'monto' => 1200,
        'fecha' => '2026-07-20',
        'estado' => 'pendiente',
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->putJson("/api/v1/cargos/{$this->cargoId}", [
        'nombre' => 'Operador especializado',
        'sueldo' => 2400,
        'estado' => 'activo',
    ])->assertOk();
    $this->putJson("/api/v1/categorias-gasto/{$this->categoriaId}", [
        'nombre' => 'Servicios tecnicos',
        'estado' => 'activo',
    ])->assertOk();
    $this->putJson("/api/v1/tipos-ingreso/{$this->tipoIngresoId}", [
        'nombre' => 'Valorizacion de avance',
        'estado' => 'activo',
    ])->assertOk();
    $this->putJson("/api/v1/clientes/{$this->clienteId}", [
        'nombres' => 'Ana Maria',
        'apellidos' => 'Torres',
        'telefono' => '999111222',
        'direccion' => 'Lima',
        'estado' => 'activo',
    ])->assertOk();

    $this->assertDatabaseHas('trabajadores', ['id' => $trabajadorId, 'cargo_id' => $this->cargoId]);
    $this->assertDatabaseHas('gastos', ['id' => $gastoId, 'categoria_gasto_id' => $this->categoriaId]);
    $this->assertDatabaseHas('ingresos', [
        'id' => $ingresoId,
        'cliente_id' => $this->clienteId,
        'tipo_ingreso_id' => $this->tipoIngresoId,
    ]);

    $this->getJson('/api/v1/trabajadores')
        ->assertOk()
        ->assertJsonFragment(['cargoId' => $this->cargoId, 'cargoNombre' => 'Operador especializado']);
    $this->getJson('/api/v1/gastos')
        ->assertOk()
        ->assertJsonFragment(['categoriaGastoId' => $this->categoriaId, 'categoria' => 'Servicios tecnicos']);
    $this->getJson('/api/v1/ingresos')
        ->assertOk()
        ->assertJsonFragment([
            'clienteId' => $this->clienteId,
            'cliente' => 'Ana Maria Torres',
            'tipoIngresoId' => $this->tipoIngresoId,
            'tipo' => 'Valorizacion de avance',
        ]);
});

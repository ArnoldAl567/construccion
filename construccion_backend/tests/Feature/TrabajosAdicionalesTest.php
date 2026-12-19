<?php

use App\Http\Middleware\AutenticarApiToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->withoutMiddleware(AutenticarApiToken::class);

    $crearCliente = static function (string $nombres, string $apellidos): int {
        return DB::table('clientes')->insertGetId([
            'razon_social' => "{$nombres} {$apellidos}",
            'nombres' => $nombres,
            'apellidos' => $apellidos,
            'telefono' => '999111222',
            'estado' => 'activo',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    };

    $this->clienteId = $crearCliente('Mario', 'Alvarez');
    $this->clienteAjenoId = $crearCliente('Lucia', 'Ramos');

    $usuarioId = DB::table('usuarios')->insertGetId([
        'nombre' => 'Administrador adicionales',
        'usuario' => 'admin.adicionales',
        'email' => 'adicionales@example.com',
        'password' => bcrypt('secreto'),
        'cargo' => 'Administrador',
        'activo' => true,
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->obraId = DB::table('obras')->insertGetId([
        'codigo' => 'OBR-ADI-001',
        'nombre' => 'Obra con adicionales',
        'cliente_principal_id' => $this->clienteId,
        'responsable_id' => $usuarioId,
        'ubicacion' => 'Lima',
        'presupuesto_aprobado' => 50000,
        'ingresos_recibidos' => 0,
        'gastos_acumulados' => 0,
        'porcentaje_avance' => 20,
        'estado' => 'en_ejecucion',
        'fecha_inicio' => '2026-08-01',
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

    $this->categoriaId = (int) DB::table('categorias_gasto')->value('id');
    $this->tipoIngresoId = (int) DB::table('tipos_ingreso')->value('id');
});

it('registra varios trabajos adicionales y solo suma los aprobados al contrato', function (): void {
    expect(Schema::hasTable('trabajos_adicionales'))->toBeTrue()
        ->and(Schema::hasColumn('ingresos', 'trabajo_adicional_id'))->toBeTrue()
        ->and(Schema::hasColumn('gastos', 'trabajo_adicional_id'))->toBeTrue();

    $this->postJson('/api/v1/trabajos-adicionales', [
        'obraId' => $this->obraId,
        'clienteId' => $this->clienteId,
        'descripcion' => 'Ampliacion de terraza',
        'monto' => 8000,
        'fechaSolicitud' => '2026-08-10',
        'fechaAprobacion' => '2026-08-11',
        'estado' => 'aprobado',
    ])->assertCreated();

    $this->postJson('/api/v1/trabajos-adicionales', [
        'obraId' => $this->obraId,
        'clienteId' => $this->clienteId,
        'descripcion' => 'Mueble de cocina',
        'monto' => 3000,
        'fechaSolicitud' => '2026-08-12',
        'estado' => 'pendiente',
    ])->assertCreated();

    $this->getJson('/api/v1/obras')
        ->assertOk()
        ->assertJsonFragment([
            'adicionalesAprobados' => 8000,
            'contratoActualizado' => 58000,
        ]);
});

it('asocia cobros y gastos al adicional aprobado y conserva su historia al archivarlo', function (): void {
    $this->postJson('/api/v1/trabajos-adicionales', [
        'obraId' => $this->obraId,
        'clienteId' => $this->clienteId,
        'descripcion' => 'Segundo nivel de lavanderia',
        'monto' => 10000,
        'fechaSolicitud' => '2026-08-10',
        'fechaAprobacion' => '2026-08-11',
        'estado' => 'aprobado',
    ])->assertCreated();

    $adicionalId = (int) DB::table('trabajos_adicionales')->value('id');

    $this->postJson('/api/v1/ingresos', [
        'obraId' => $this->obraId,
        'clienteId' => $this->clienteId,
        'tipoIngresoId' => $this->tipoIngresoId,
        'trabajoAdicionalId' => $adicionalId,
        'monto' => 4000,
        'fecha' => '2026-08-12',
        'estado' => 'pagado',
    ])->assertCreated();

    $this->postJson('/api/v1/gastos', [
        'obraId' => $this->obraId,
        'categoriaGastoId' => $this->categoriaId,
        'trabajoAdicionalId' => $adicionalId,
        'descripcion' => 'Materiales del segundo nivel',
        'monto' => 1500,
        'fecha' => '2026-08-13',
        'estado' => 'pagado',
    ])->assertCreated();

    $this->getJson('/api/v1/trabajos-adicionales')
        ->assertOk()
        ->assertJsonFragment([
            'id' => $adicionalId,
            'cobrado' => 4000,
            'saldo' => 6000,
            'costos' => 1500,
            'resultado' => 8500,
        ]);

    $this->putJson("/api/v1/trabajos-adicionales/{$adicionalId}", [
        'obraId' => $this->obraId,
        'clienteId' => $this->clienteId,
        'descripcion' => 'Intento de cambio',
        'monto' => 9000,
        'fechaSolicitud' => '2026-08-10',
        'fechaAprobacion' => '2026-08-11',
        'estado' => 'aprobado',
    ])->assertUnprocessable();

    $this->deleteJson("/api/v1/trabajos-adicionales/{$adicionalId}")->assertOk();

    $this->assertDatabaseHas('ingresos', ['trabajo_adicional_id' => $adicionalId]);
    $this->assertDatabaseHas('gastos', ['trabajo_adicional_id' => $adicionalId]);
    expect(DB::table('trabajos_adicionales')->where('id', $adicionalId)->value('archived_at'))->not->toBeNull();

    $this->getJson('/api/v1/obras')
        ->assertOk()
        ->assertJsonFragment(['contratoActualizado' => 60000]);
});

it('rechaza clientes ajenos y movimientos vinculados a adicionales no aprobados', function (): void {
    $this->postJson('/api/v1/trabajos-adicionales', [
        'obraId' => $this->obraId,
        'clienteId' => $this->clienteAjenoId,
        'descripcion' => 'Adicional de cliente ajeno',
        'monto' => 1000,
        'fechaSolicitud' => '2026-08-10',
        'estado' => 'pendiente',
    ])->assertUnprocessable()->assertJsonValidationErrors('clienteId');

    $this->postJson('/api/v1/trabajos-adicionales', [
        'obraId' => $this->obraId,
        'clienteId' => $this->clienteId,
        'descripcion' => 'Adicional pendiente',
        'monto' => 1000,
        'fechaSolicitud' => '2026-08-10',
        'estado' => 'pendiente',
    ])->assertCreated();

    $adicionalId = (int) DB::table('trabajos_adicionales')->value('id');
    $this->postJson('/api/v1/ingresos', [
        'obraId' => $this->obraId,
        'clienteId' => $this->clienteId,
        'tipoIngresoId' => $this->tipoIngresoId,
        'trabajoAdicionalId' => $adicionalId,
        'monto' => 500,
        'fecha' => '2026-08-12',
        'estado' => 'pendiente',
    ])->assertUnprocessable()->assertJsonValidationErrors('trabajoAdicionalId');
});

<?php

use App\Http\Middleware\AutenticarApiToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->withoutMiddleware(AutenticarApiToken::class);

    $clienteId = DB::table('clientes')->insertGetId([
        'razon_social' => 'Cliente de prueba',
        'nombres' => 'Cliente',
        'apellidos' => 'de prueba',
        'ruc' => '20123456789',
        'contacto' => 'Persona de prueba',
        'telefono' => '999999999',
        'email' => 'cliente@example.com',
        'direccion' => 'Direccion de prueba',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $this->clienteId = $clienteId;
    $this->cargoId = DB::table('cargos')->where('codigo', 'operario')->value('id');
    $this->categoriaGastoId = DB::table('categorias_gasto')->where('nombre', 'Servicios')->value('id');
    $this->tipoIngresoId = DB::table('tipos_ingreso')->where('nombre', 'Valorizacion')->value('id');

    $usuarioId = DB::table('usuarios')->insertGetId([
        'nombre' => 'Usuario de prueba',
        'usuario' => 'usuario.prueba',
        'email' => 'usuario@example.com',
        'password' => bcrypt('secreto'),
        'cargo' => 'Administrador',
        'activo' => true,
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->obraId = DB::table('obras')->insertGetId([
        'codigo' => 'OBR-TEST-001',
        'nombre' => 'Obra de prueba',
        'cliente_principal_id' => $clienteId,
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
        'cliente_id' => $clienteId,
        'created_at' => now(),
        'updated_at' => now(),
    ]);
});

it('archiva al trabajador con historial sin borrar sus planillas y permite restaurarlo', function (): void {
    $trabajadorId = DB::table('trabajadores')->insertGetId([
        'nombres' => 'Pedro',
        'apellidos' => 'Ramirez',
        'dni' => '12345678',
        'cargo_id' => $this->cargoId,
        'sueldo' => 850,
        'estado' => 'activo',
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $planillaId = DB::table('planillas')->insertGetId([
        'periodo' => 'Semana 1',
        'obra_id' => $this->obraId,
        'trabajadores' => 1,
        'total' => 850,
        'estado' => 'Pendiente',
        'fecha_inicio' => '2026-07-06',
        'fecha_fin' => '2026-07-11',
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    DB::table('planilla_detalles')->insert([
        'planilla_id' => $planillaId,
        'trabajador_id' => $trabajadorId,
        'dias_trabajados' => 6,
        'horas_extras' => 0,
        'sueldo_base' => 850,
        'pago_horas_extras' => 0,
        'subtotal' => 850,
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->deleteJson("/api/v1/trabajadores/{$trabajadorId}")
        ->assertOk()
        ->assertJsonPath('exito', true);

    $this->assertDatabaseHas('trabajadores', [
        'id' => $trabajadorId,
        'estado' => 'inactivo',
    ]);
    expect(DB::table('trabajadores')->where('id', $trabajadorId)->value('archived_at'))->not->toBeNull();
    $this->assertDatabaseHas('planilla_detalles', [
        'planilla_id' => $planillaId,
        'trabajador_id' => $trabajadorId,
    ]);

    $this->getJson('/api/v1/trabajadores')
        ->assertOk()
        ->assertJsonMissing(['id' => $trabajadorId]);

    $this->getJson('/api/v1/archivo')
        ->assertOk()
        ->assertJsonFragment([
            'id' => $trabajadorId,
            'tipo' => 'trabajadores',
            'referencias' => 1,
        ]);

    $this->patchJson("/api/v1/archivo/trabajadores/{$trabajadorId}/restaurar")
        ->assertOk();

    $this->assertDatabaseHas('trabajadores', [
        'id' => $trabajadorId,
        'estado' => 'inactivo',
        'archived_at' => null,
    ]);
});

it('archiva una obra sin borrar sus relaciones y permite restaurarla', function (): void {
    $this->deleteJson("/api/v1/obras/{$this->obraId}")
        ->assertOk()
        ->assertJsonPath('exito', true);

    $this->assertDatabaseHas('obras', [
        'id' => $this->obraId,
        'estado' => 'finalizada',
    ]);
    expect(DB::table('obras')->where('id', $this->obraId)->value('archived_at'))->not->toBeNull();
    $this->assertDatabaseHas('obra_cliente', [
        'obra_id' => $this->obraId,
        'cliente_id' => $this->clienteId,
    ]);

    $this->getJson('/api/v1/obras')
        ->assertOk()
        ->assertJsonMissing(['id' => $this->obraId]);

    $this->patchJson("/api/v1/archivo/obras/{$this->obraId}/restaurar")
        ->assertOk();

    $this->assertDatabaseHas('obras', [
        'id' => $this->obraId,
        'estado' => 'finalizada',
        'archived_at' => null,
    ]);
});

it('archiva catalogos con historial pagado sin borrar los movimientos', function (): void {
    $gastoId = DB::table('gastos')->insertGetId([
        'obra_id' => $this->obraId,
        'categoria_gasto_id' => $this->categoriaGastoId,
        'descripcion' => 'Servicio concluido',
        'monto' => 500,
        'fecha' => '2026-07-10',
        'estado' => 'pagado',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $ingresoId = DB::table('ingresos')->insertGetId([
        'obra_id' => $this->obraId,
        'cliente_id' => $this->clienteId,
        'tipo_ingreso_id' => $this->tipoIngresoId,
        'monto' => 1000,
        'fecha' => '2026-07-10',
        'estado' => 'pagado',
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->deleteJson("/api/v1/categorias-gasto/{$this->categoriaGastoId}")->assertOk();
    $this->deleteJson("/api/v1/tipos-ingreso/{$this->tipoIngresoId}")->assertOk();

    expect(DB::table('categorias_gasto')->where('id', $this->categoriaGastoId)->value('archived_at'))->not->toBeNull();
    expect(DB::table('tipos_ingreso')->where('id', $this->tipoIngresoId)->value('archived_at'))->not->toBeNull();
    $this->assertDatabaseHas('gastos', ['id' => $gastoId, 'categoria_gasto_id' => $this->categoriaGastoId]);
    $this->assertDatabaseHas('ingresos', ['id' => $ingresoId, 'tipo_ingreso_id' => $this->tipoIngresoId]);
});

it('impide modificar revertir o eliminar gastos pagados', function (): void {
    $gastoId = DB::table('gastos')->insertGetId([
        'obra_id' => $this->obraId,
        'categoria_gasto_id' => $this->categoriaGastoId,
        'descripcion' => 'Servicio pagado',
        'monto' => 500,
        'fecha' => '2026-07-10',
        'estado' => 'pagado',
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->putJson("/api/v1/gastos/{$gastoId}", [])->assertStatus(422);
    $this->patchJson("/api/v1/gastos/{$gastoId}/estado", ['estado' => 'pendiente'])->assertStatus(422);
    $this->deleteJson("/api/v1/gastos/{$gastoId}")->assertStatus(409);

    $this->assertDatabaseHas('gastos', [
        'id' => $gastoId,
        'estado' => 'pagado',
        'monto' => 500,
    ]);
});

it('impide modificar revertir o eliminar ingresos pagados', function (): void {
    $ingresoId = DB::table('ingresos')->insertGetId([
        'obra_id' => $this->obraId,
        'cliente_id' => $this->clienteId,
        'tipo_ingreso_id' => $this->tipoIngresoId,
        'monto' => 1500,
        'fecha' => '2026-07-10',
        'estado' => 'pagado',
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->putJson("/api/v1/ingresos/{$ingresoId}", [])->assertStatus(422);
    $this->patchJson("/api/v1/ingresos/{$ingresoId}/estado", ['estado' => 'pendiente'])->assertStatus(422);
    $this->deleteJson("/api/v1/ingresos/{$ingresoId}")->assertStatus(409);

    $this->assertDatabaseHas('ingresos', [
        'id' => $ingresoId,
        'estado' => 'pagado',
        'monto' => 1500,
    ]);
});

it('impide revertir o eliminar planillas pagadas', function (): void {
    $planillaId = DB::table('planillas')->insertGetId([
        'periodo' => 'Semana 1',
        'obra_id' => $this->obraId,
        'trabajadores' => 1,
        'total' => 850,
        'estado' => 'Pendiente',
        'fecha_inicio' => '2026-07-06',
        'fecha_fin' => '2026-07-11',
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->patchJson("/api/v1/planillas/{$planillaId}/estado", ['estado' => 'Pagada'])
        ->assertOk();
    $this->patchJson("/api/v1/planillas/{$planillaId}/estado", ['estado' => 'Pendiente'])
        ->assertStatus(422);
    $this->deleteJson("/api/v1/planillas/{$planillaId}")
        ->assertStatus(422);

    $this->assertDatabaseHas('planillas', [
        'id' => $planillaId,
        'estado' => 'Pagada',
    ]);
});

it('elimina una planilla pendiente con su detalle sin borrar la obra ni el trabajador', function (): void {
    $trabajadorId = DB::table('trabajadores')->insertGetId([
        'nombres' => 'Pedro',
        'apellidos' => 'Ramirez',
        'dni' => '12345678',
        'cargo_id' => $this->cargoId,
        'sueldo' => 850,
        'estado' => 'activo',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $planillaId = DB::table('planillas')->insertGetId([
        'periodo' => 'Semana 1',
        'obra_id' => $this->obraId,
        'trabajadores' => 1,
        'total' => 850,
        'estado' => 'Pendiente',
        'fecha_inicio' => '2026-07-06',
        'fecha_fin' => '2026-07-11',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    DB::table('planilla_detalles')->insert([
        'planilla_id' => $planillaId,
        'trabajador_id' => $trabajadorId,
        'dias_trabajados' => 6,
        'horas_extras' => 0,
        'sueldo_base' => 850,
        'pago_horas_extras' => 0,
        'subtotal' => 850,
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->deleteJson("/api/v1/planillas/{$planillaId}")->assertOk();
    $this->assertDatabaseMissing('planillas', ['id' => $planillaId]);
    $this->assertDatabaseMissing('planilla_detalles', ['planilla_id' => $planillaId]);
    $this->assertDatabaseHas('trabajadores', ['id' => $trabajadorId]);
    $this->assertDatabaseHas('obras', ['id' => $this->obraId]);
    $this->patchJson("/api/v1/planillas/{$planillaId}/estado", ['estado' => 'Pagada'])->assertNotFound();
});

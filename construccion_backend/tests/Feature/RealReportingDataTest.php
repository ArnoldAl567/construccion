<?php

use App\Http\Middleware\AutenticarApiToken;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;

uses(RefreshDatabase::class);

beforeEach(function (): void {
    $this->withoutMiddleware(AutenticarApiToken::class);
    Carbon::setTestNow('2026-07-31 10:00:00');

    $clienteId = DB::table('clientes')->insertGetId([
        'razon_social' => 'Cliente reportes',
        'nombres' => 'Cliente',
        'apellidos' => 'Reportes',
        'ruc' => '20999999991',
        'contacto' => 'Cliente Reportes',
        'telefono' => '999999999',
        'email' => 'reportes@example.com',
        'direccion' => 'Lima',
        'estado' => 'activo',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $usuarioId = DB::table('usuarios')->insertGetId([
        'nombre' => 'Usuario reportes',
        'usuario' => 'usuario.reportes',
        'email' => 'usuario-reportes@example.com',
        'password' => bcrypt('secreto'),
        'cargo' => 'Administrador',
        'activo' => true,
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $cargoId = DB::table('cargos')->insertGetId([
        'codigo' => 'reporte_operario',
        'nombre' => 'Operario reportes',
        'sueldo' => 300,
        'estado' => 'activo',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $categoriaId = DB::table('categorias_gasto')->where('nombre', 'Servicios')->value('id')
        ?? DB::table('categorias_gasto')->insertGetId([
            'nombre' => 'Servicios',
            'estado' => 'activo',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    $tipoId = DB::table('tipos_ingreso')->where('nombre', 'Valorizacion')->value('id')
        ?? DB::table('tipos_ingreso')->insertGetId([
            'nombre' => 'Valorizacion',
            'estado' => 'activo',
            'created_at' => now(),
            'updated_at' => now(),
        ]);

    $obraId = DB::table('obras')->insertGetId([
        'codigo' => 'OBR-REP-001',
        'nombre' => 'Obra de reportes',
        'cliente_principal_id' => $clienteId,
        'responsable_id' => $usuarioId,
        'ubicacion' => 'Lima',
        'presupuesto_aprobado' => 1000,
        'ingresos_recibidos' => 0,
        'gastos_acumulados' => 0,
        'porcentaje_avance' => 20,
        'estado' => 'en_ejecucion',
        'fecha_inicio' => '2026-07-01',
        'fecha_fin_estimada' => '2026-12-31',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $trabajadorId = DB::table('trabajadores')->insertGetId([
        'nombres' => 'Pedro',
        'apellidos' => 'Reporte Real',
        'dni' => '77889911',
        'cargo_id' => $cargoId,
        'sueldo' => 300,
        'estado' => 'activo',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    $planillaId = DB::table('planillas')->insertGetId([
        'periodo' => 'Semana 1',
        'obra_id' => $obraId,
        'trabajadores' => 1,
        'total' => 300,
        'estado' => 'Pagada',
        'fecha_inicio' => '2026-07-06',
        'fecha_fin' => '2026-07-11',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    DB::table('planilla_detalles')->insert([
        'planilla_id' => $planillaId,
        'trabajador_id' => $trabajadorId,
        'dias_trabajados' => 6,
        'horas_extras' => 2,
        'sueldo_base' => 300,
        'pago_horas_extras' => 12.5,
        'subtotal' => 312.5,
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    DB::table('ingresos')->insert([
        'obra_id' => $obraId,
        'cliente_id' => $clienteId,
        'tipo_ingreso_id' => $tipoId,
        'monto' => 200,
        'fecha' => '2026-07-10',
        'estado' => 'pagado',
        'created_at' => now(),
        'updated_at' => now(),
    ]);
    DB::table('gastos')->insert([
        [
            'obra_id' => $obraId,
            'categoria_gasto_id' => $categoriaId,
            'descripcion' => 'Gasto pagado real',
            'monto' => 1800,
            'fecha' => '2026-07-12',
            'estado' => 'pagado',
            'created_at' => now(),
            'updated_at' => now(),
        ],
        [
            'obra_id' => $obraId,
            'categoria_gasto_id' => $categoriaId,
            'descripcion' => 'Gasto pendiente antiguo',
            'monto' => 100,
            'fecha' => '2026-05-01',
            'estado' => 'pendiente',
            'created_at' => now(),
            'updated_at' => now(),
        ],
    ]);
});

afterEach(function (): void {
    Carbon::setTestNow();
});

it('entrega el detalle real de trabajadores dentro del listado de planillas', function (): void {
    $this->getJson('/api/v1/planillas')
        ->assertOk()
        ->assertJsonPath('datos.0.detalles.0.trabajador', 'Pedro Reporte Real')
        ->assertJsonPath('datos.0.detalles.0.diasTrabajados', 6)
        ->assertJsonPath('datos.0.detalles.0.horasExtras', 2);
});

it('calcula alertas y series mensuales sin leer datos sembrados', function (): void {
    $alertas = $this->getJson('/api/v1/alertas')
        ->assertOk()
        ->json('datos');

    expect(collect($alertas)->contains(fn ($alerta) => str_contains($alerta['texto'], 'supera su presupuesto')))->toBeTrue()
        ->and(collect($alertas)->contains(fn ($alerta) => str_contains($alerta['texto'], 'Gasto pendiente')))->toBeTrue();

    $this->getJson('/api/v1/graficos/ingresos-gastos')
        ->assertOk()
        ->assertJsonFragment([
            'etiqueta' => 'Jul',
            'valorA' => 200,
            'valorB' => 2100,
        ]);
});

it('separa la cobranza del resultado contractual y del flujo de caja', function (): void {
    $obraId = DB::table('obras')->where('codigo', 'OBR-REP-001')->value('id');
    $clienteId = DB::table('clientes')->where('razon_social', 'Cliente reportes')->value('id');
    $tipoId = DB::table('tipos_ingreso')->where('nombre', 'Valorizacion')->value('id');

    DB::table('ingresos')->insert([
        'obra_id' => $obraId,
        'cliente_id' => $clienteId,
        'tipo_ingreso_id' => $tipoId,
        'monto' => 300,
        'fecha' => '2026-07-25',
        'estado' => 'pendiente',
        'observacion' => 'Pago programado para la siguiente semana',
        'created_at' => now(),
        'updated_at' => now(),
    ]);

    $this->getJson('/api/v1/obras')
        ->assertOk()
        ->assertJsonPath('datos.0.ingresos', 200)
        ->assertJsonPath('datos.0.ingresosPendientes', 300)
        ->assertJsonPath('datos.0.saldoPorCobrar', 800)
        ->assertJsonPath('datos.0.porcentajeCobrado', 20)
        ->assertJsonPath('datos.0.gastos', 2200)
        ->assertJsonPath('datos.0.costosPagados', 2100)
        ->assertJsonPath('datos.0.resultadoContractual', -1200)
        ->assertJsonPath('datos.0.flujoDisponible', -1900);

    $this->getJson('/api/v1/dashboard/resumen')
        ->assertOk()
        ->assertJsonPath('datos.presupuesto', 1000)
        ->assertJsonPath('datos.ingresos', 200)
        ->assertJsonPath('datos.gastos', 2200)
        ->assertJsonPath('datos.ganancia', -1200)
        ->assertJsonPath('datos.margen', -120);
});

it('pagina y filtra los listados operativos desde la API', function (): void {
    $obraId = DB::table('obras')->where('codigo', 'OBR-REP-001')->value('id');

    $this->getJson('/api/v1/obras?paginar=1&porPagina=1&estado=en_ejecucion&busqueda=reportes')
        ->assertOk()
        ->assertJsonPath('datos.pagina', 1)
        ->assertJsonPath('datos.porPagina', 1)
        ->assertJsonPath('datos.total', 1)
        ->assertJsonPath('datos.items.0.id', $obraId);

    $this->getJson("/api/v1/gastos?paginar=1&porPagina=1&obraId={$obraId}&estado=pagado&desde=2026-07-01&hasta=2026-07-31")
        ->assertOk()
        ->assertJsonPath('datos.total', 1)
        ->assertJsonPath('datos.resumen.totalRegistros', 1)
        ->assertJsonPath('datos.resumen.montoPagado', 1800)
        ->assertJsonPath('datos.items.0.descripcion', 'Gasto pagado real');

    $this->getJson("/api/v1/ingresos?paginar=1&porPagina=1&obraId={$obraId}&estado=pagado&desde=2026-07-01&hasta=2026-07-31")
        ->assertOk()
        ->assertJsonPath('datos.total', 1)
        ->assertJsonPath('datos.resumen.montoPagado', 200)
        ->assertJsonPath('datos.items.0.obraId', $obraId);

    $this->getJson("/api/v1/planillas?paginar=1&porPagina=1&obraId={$obraId}&estado=pagado&desde=2026-07-01&hasta=2026-07-31")
        ->assertOk()
        ->assertJsonPath('datos.total', 1)
        ->assertJsonPath('datos.resumen.pagadas', 1)
        ->assertJsonPath('datos.resumen.montoTotal', 300)
        ->assertJsonPath('datos.items.0.detalles.0.trabajador', 'Pedro Reporte Real');
});

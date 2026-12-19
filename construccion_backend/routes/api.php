<?php

use App\Http\Controllers\Api\AutenticacionController;
use App\Http\Controllers\Api\ArchivoController;
use App\Http\Controllers\Api\CatalogoController;
use App\Http\Controllers\Api\CalculoObraController;
use App\Http\Controllers\Api\GastoController;
use App\Http\Controllers\Api\IngresoController;
use App\Http\Controllers\Api\ObraController;
use App\Http\Controllers\Api\PlanillaController;
use App\Http\Controllers\Api\PresupuestoPlanoController;
use App\Http\Controllers\Api\ReportesController;
use App\Http\Controllers\Api\TrabajadorController;
use App\Http\Controllers\Api\TrabajoAdicionalController;
use App\Http\Middleware\AutenticarApiToken;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function (): void {
    Route::get('/salud', fn () => response()->json([
        'estado' => 'activo',
        'servicio' => 'ConstructControl API',
    ]));
    Route::post('/autenticacion/iniciar-sesion', [AutenticacionController::class, 'login'])->middleware('throttle:5,1');
    Route::post('/autenticacion/registrar', [AutenticacionController::class, 'registrar'])->middleware('throttle:5,1');
    Route::post('/autenticacion/cerrar-sesion', [AutenticacionController::class, 'logout']);

    Route::middleware(AutenticarApiToken::class)->group(function (): void {
        Route::get('/dashboard/resumen', [ReportesController::class, 'dashboard']);
        Route::get('/archivo', [ArchivoController::class, 'index']);
        Route::patch('/archivo/{tipo}/{id}/restaurar', [ArchivoController::class, 'restore']);
        Route::get('/usuarios', [AutenticacionController::class, 'usuarios']);
        Route::get('/obras', [ObraController::class, 'obras']);
        Route::post('/obras', [ObraController::class, 'crearObra']);
        Route::put('/obras/{id}', [ObraController::class, 'actualizarObra']);
        Route::put('/obras/{id}/clientes', [ObraController::class, 'actualizarClientesObra']);
        Route::put('/obras/{id}/trabajadores', [ObraController::class, 'actualizarTrabajadoresObra']);
        Route::patch('/obras/{id}/estado', [ObraController::class, 'actualizarEstadoObra']);
        Route::delete('/obras/{id}', [ObraController::class, 'eliminarObra']);
        Route::get('/trabajos-adicionales', [TrabajoAdicionalController::class, 'index']);
        Route::post('/trabajos-adicionales', [TrabajoAdicionalController::class, 'store']);
        Route::put('/trabajos-adicionales/{id}', [TrabajoAdicionalController::class, 'update']);
        Route::delete('/trabajos-adicionales/{id}', [TrabajoAdicionalController::class, 'destroy']);
        Route::get('/calculos-obra', [CalculoObraController::class, 'index']);
        Route::post('/calculos-obra/simular', [CalculoObraController::class, 'simulate']);
        Route::post('/calculos-obra', [CalculoObraController::class, 'store']);
        Route::put('/calculos-obra/{id}', [CalculoObraController::class, 'update']);
        Route::delete('/calculos-obra/{id}', [CalculoObraController::class, 'destroy']);
        Route::get('/analisis-planos', [PresupuestoPlanoController::class, 'index']);
        Route::post('/analisis-planos', [PresupuestoPlanoController::class, 'store']);
        Route::get('/analisis-planos/{id}', [PresupuestoPlanoController::class, 'show']);
        Route::get('/analisis-planos/{id}/archivo', [PresupuestoPlanoController::class, 'archivo']);
        Route::post('/analisis-planos/{id}/reanalizar', [PresupuestoPlanoController::class, 'reanalizar']);
        Route::put('/analisis-planos/{id}/metrados', [PresupuestoPlanoController::class, 'actualizarMetrados']);
        Route::post('/analisis-planos/{id}/confirmar', [PresupuestoPlanoController::class, 'confirmar']);
        Route::post('/analisis-planos/{id}/presupuesto', [PresupuestoPlanoController::class, 'generarPresupuesto']);
        Route::delete('/analisis-planos/{id}', [PresupuestoPlanoController::class, 'archivar']);
        Route::put('/presupuestos-planos/{id}', [PresupuestoPlanoController::class, 'actualizarPresupuesto']);
        Route::get('/trabajadores', [TrabajadorController::class, 'index']);
        Route::post('/trabajadores', [TrabajadorController::class, 'store']);
        Route::put('/trabajadores/{id}', [TrabajadorController::class, 'update']);
        Route::patch('/trabajadores/{id}/estado', [TrabajadorController::class, 'actualizarEstado']);
        Route::delete('/trabajadores/{id}', [TrabajadorController::class, 'destroy']);

        Route::get('/cargos', [CatalogoController::class, 'cargos']);
        Route::post('/cargos', [CatalogoController::class, 'crearCargo']);
        Route::put('/cargos/{id}', [CatalogoController::class, 'actualizarCargo']);
        Route::delete('/cargos/{id}', [CatalogoController::class, 'eliminarCargo']);
        Route::get('/clientes', [CatalogoController::class, 'clientes']);
        Route::post('/clientes', [CatalogoController::class, 'crearCliente']);
        Route::put('/clientes/{id}', [CatalogoController::class, 'actualizarCliente']);
        Route::delete('/clientes/{id}', [CatalogoController::class, 'eliminarCliente']);
        Route::get('/categorias-gasto', [CatalogoController::class, 'categoriasGasto']);
        Route::post('/categorias-gasto', [CatalogoController::class, 'crearCategoriaGasto']);
        Route::put('/categorias-gasto/{id}', [CatalogoController::class, 'actualizarCategoriaGasto']);
        Route::delete('/categorias-gasto/{id}', [CatalogoController::class, 'eliminarCategoriaGasto']);
        Route::get('/tipos-ingreso', [CatalogoController::class, 'tiposIngreso']);
        Route::post('/tipos-ingreso', [CatalogoController::class, 'crearTipoIngreso']);
        Route::put('/tipos-ingreso/{id}', [CatalogoController::class, 'actualizarTipoIngreso']);
        Route::delete('/tipos-ingreso/{id}', [CatalogoController::class, 'eliminarTipoIngreso']);

        Route::get('/planillas', [PlanillaController::class, 'planillas']);
        Route::post('/planillas', [PlanillaController::class, 'crearPlanilla']);
        Route::get('/planillas/{id}', [PlanillaController::class, 'detallePlanilla']);
        Route::put('/planillas/{id}', [PlanillaController::class, 'actualizarPlanilla']);
        Route::patch('/planillas/{id}/estado', [PlanillaController::class, 'actualizarEstadoPlanilla']);
        Route::delete('/planillas/{id}', [PlanillaController::class, 'eliminarPlanilla']);
        Route::get('/gastos', [GastoController::class, 'index']);
        Route::post('/gastos', [GastoController::class, 'store']);
        Route::put('/gastos/{id}', [GastoController::class, 'update']);
        Route::patch('/gastos/{id}/estado', [GastoController::class, 'actualizarEstado']);
        Route::delete('/gastos/{id}', [GastoController::class, 'destroy']);
        Route::get('/ingresos', [IngresoController::class, 'index']);
        Route::post('/ingresos', [IngresoController::class, 'store']);
        Route::put('/ingresos/{id}', [IngresoController::class, 'update']);
        Route::patch('/ingresos/{id}/estado', [IngresoController::class, 'actualizarEstado']);
        Route::delete('/ingresos/{id}', [IngresoController::class, 'destroy']);
        Route::get('/alertas', [ReportesController::class, 'alertas']);
        Route::get('/graficos/ingresos-gastos', [ReportesController::class, 'flujoCaja']);
    });
});

<?php

namespace Database\Seeders;

use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;

class DatabaseSeeder extends Seeder
{
    public function run(): void
    {
        $now = now();

        DB::transaction(function () use ($now): void {
            DB::statement('TRUNCATE TABLE series_ingresos_gastos, alertas_sistema, ingresos, gastos, tipos_ingreso, categorias_gasto, planillas, trabajadores, cargos, obras, clientes, rol_usuario, usuarios, permiso_rol, permisos, roles RESTART IDENTITY CASCADE');

            $roles = [
                ['nombre' => 'Administrador', 'descripcion' => 'Control total del sistema y configuracion general.'],
                ['nombre' => 'Ingeniero residente', 'descripcion' => 'Gestion operativa de obras asignadas.'],
                ['nombre' => 'Contabilidad', 'descripcion' => 'Gestion de ingresos, gastos y planillas.'],
            ];

            foreach ($roles as $rol) {
                DB::table('roles')->insertOrIgnore([...$rol, 'created_at' => $now, 'updated_at' => $now]);
            }

            $permisos = [
                ['codigo' => 'dashboard.ver', 'descripcion' => 'Ver dashboard ejecutivo.'],
                ['codigo' => 'obras.gestionar', 'descripcion' => 'Crear y actualizar obras.'],
                ['codigo' => 'trabajadores.gestionar', 'descripcion' => 'Administrar trabajadores y asignaciones.'],
                ['codigo' => 'finanzas.gestionar', 'descripcion' => 'Administrar ingresos, gastos y presupuestos.'],
                ['codigo' => 'reportes.ver', 'descripcion' => 'Consultar reportes gerenciales.'],
            ];

            foreach ($permisos as $permiso) {
                DB::table('permisos')->insertOrIgnore([...$permiso, 'created_at' => $now, 'updated_at' => $now]);
            }

            $usuarios = [
                [
                    'nombre' => 'Ing. Carlos Mendoza Salazar',
                    'usuario' => 'carlos.mendoza',
                    'email' => 'carlos.mendoza@constructcontrol.pe',
                    'password' => Hash::make('Admin123*'),
                    'cargo' => 'Gerente de operaciones',
                    'telefono' => '987654210',
                    'foto_url' => 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=80&h=80&fit=crop&auto=format',
                    'activo' => true,
                ],

                [
                    'nombre' => 'Rodrigo Alvarez',
                    'usuario' => '40645091',
                    'email' => null,
                    'password' => Hash::make('597513'),
                    'cargo' => 'Gerente de operaciones',
                    'telefono' => '938672495',
                    'activo' => true,
                ],
                [
                    'nombre' => 'Ing. Roberto Huanca Flores',
                    'usuario' => 'roberto.huanca',
                    'email' => 'roberto.huanca@constructcontrol.pe',
                    'password' => Hash::make('Residente123*'),
                    'cargo' => 'Ingeniero residente',
                    'telefono' => '965431287',
                    'foto_url' => 'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=80&h=80&fit=crop&auto=format',
                    'activo' => true,
                ],
                [
                    'nombre' => 'Mariela Torres Valdivia',
                    'usuario' => 'mariela.torres',
                    'email' => 'mariela.torres@constructcontrol.pe',
                    'password' => Hash::make('Almacen123*'),
                    'cargo' => 'Jefa de almacen central',
                    'telefono' => '954328176',
                    'foto_url' => 'https://images.unsplash.com/photo-1438761681033-6461ffad8d80?w=80&h=80&fit=crop&auto=format',
                    'activo' => true,
                ],
            ];

            foreach ($usuarios as $usuario) {
                DB::table('usuarios')->insertOrIgnore([...$usuario, 'created_at' => $now, 'updated_at' => $now]);
            }

            $administradorId = DB::table('roles')->where('nombre', 'Administrador')->value('id');
            $residenteId = DB::table('roles')->where('nombre', 'Ingeniero residente')->value('id');
            $almacenId = DB::table('roles')->where('nombre', 'Jefe de almacen')->value('id');
            $contadorId = DB::table('roles')->where('nombre', 'Contabilidad')->value('id');

            foreach (DB::table('permisos')->pluck('id') as $permisoId) {
                DB::table('permiso_rol')->insertOrIgnore(['rol_id' => $administradorId, 'permiso_id' => $permisoId]);
            }

            foreach ([
                [$residenteId, 'dashboard.ver'], [$residenteId, 'obras.gestionar'], [$residenteId, 'trabajadores.gestionar'], [$residenteId, 'reportes.ver'],
                [$almacenId, 'dashboard.ver'], [$almacenId, 'almacen.gestionar'],
                [$contadorId, 'dashboard.ver'], [$contadorId, 'finanzas.gestionar'], [$contadorId, 'reportes.ver'],
            ] as [$rolId, $codigo]) {
                DB::table('permiso_rol')->insertOrIgnore([
                    'rol_id' => $rolId,
                    'permiso_id' => DB::table('permisos')->where('codigo', $codigo)->value('id'),
                ]);
            }

            foreach ([
                ['carlos.mendoza', $administradorId],
                ['40645091', $administradorId],
                ['roberto.huanca', $residenteId],
                ['mariela.torres', $almacenId],
            ] as [$usuario, $rolId]) {
                DB::table('rol_usuario')->insertOrIgnore([
                    'usuario_id' => DB::table('usuarios')->where('usuario', $usuario)->value('id'),
                    'rol_id' => $rolId,
                ]);
            }

            $clientes = [
                ['razon_social' => 'Veronica Alcantara', 'nombres' => 'Veronica', 'apellidos' => 'Alcantara', 'ruc' => null, 'contacto' => null, 'telefono' => '014426780', 'email' => null, 'direccion' => 'Av. Jose Pardo 620, Miraflores, Lima'],
                ['razon_social' => 'Martin Villanueva', 'nombres' => 'Martin', 'apellidos' => 'Villanueva', 'ruc' => null, 'contacto' => null, 'telefono' => '017254910', 'email' => null, 'direccion' => 'Av. Tomas Valle 1220, Los Olivos, Lima'],
                ['razon_social' => 'Mariana Ruiz Mendoza', 'nombres' => 'Mariana', 'apellidos' => 'Ruiz Mendoza', 'ruc' => null, 'contacto' => null, 'telefono' => '015682144', 'email' => null, 'direccion' => 'Plaza de Armas 120, Rio Verde, Lima'],
                ['razon_social' => 'Patricia Salcedo', 'nombres' => 'Patricia', 'apellidos' => 'Salcedo', 'ruc' => null, 'contacto' => null, 'telefono' => '013491122', 'email' => null, 'direccion' => 'Av. Industrial 880, Ate, Lima'],
                ['razon_social' => 'Hugo Fernandez', 'nombres' => 'Hugo', 'apellidos' => 'Fernandez', 'ruc' => null, 'contacto' => null, 'telefono' => '014508811', 'email' => null, 'direccion' => 'Av. Los Pinos 890, San Juan de Miraflores, Lima'],
            ];

            foreach ($clientes as $cliente) {
                DB::table('clientes')->insertOrIgnore([...$cliente, 'estado' => 'activo', 'created_at' => $now, 'updated_at' => $now]);
            }

            $obras = [
                ['codigo' => 'OBR-2024-001', 'nombre' => 'Edificio Residencial Las Torres', 'cliente' => 'Veronica Alcantara', 'responsable' => 'carlos.mendoza@constructcontrol.pe', 'ubicacion' => 'Av. Los Alamos 450, Miraflores', 'presupuesto_aprobado' => 2850000, 'ingresos_recibidos' => 1920000, 'gastos_acumulados' => 1650000, 'porcentaje_avance' => 68, 'estado' => 'en_ejecucion', 'fecha_inicio' => '2024-03-01', 'fecha_fin_estimada' => '2025-02-28', 'imagen_portada' => 'https://images.unsplash.com/photo-1486325212027-8081e485255e?w=900&h=520&fit=crop&auto=format'],
                ['codigo' => 'OBR-2024-002', 'nombre' => 'Centro Comercial Plaza Norte', 'cliente' => 'Martin Villanueva', 'responsable' => 'ana.quispe@constructcontrol.pe', 'ubicacion' => 'Carretera Panamericana Norte Km 15, Los Olivos', 'presupuesto_aprobado' => 5400000, 'ingresos_recibidos' => 2700000, 'gastos_acumulados' => 2980000, 'porcentaje_avance' => 42, 'estado' => 'en_ejecucion', 'fecha_inicio' => '2024-01-15', 'fecha_fin_estimada' => '2025-06-30', 'imagen_portada' => 'https://images.unsplash.com/photo-1504307651254-35680f356dfd?w=900&h=520&fit=crop&auto=format'],
                ['codigo' => 'OBR-2023-008', 'nombre' => 'Puente Vehicular Rio Verde', 'cliente' => 'Mariana Ruiz Mendoza', 'responsable' => 'roberto.huanca@constructcontrol.pe', 'ubicacion' => 'Rio Verde, Lurin', 'presupuesto_aprobado' => 1200000, 'ingresos_recibidos' => 1200000, 'gastos_acumulados' => 1085000, 'porcentaje_avance' => 100, 'estado' => 'finalizada', 'fecha_inicio' => '2023-06-01', 'fecha_fin_estimada' => '2024-01-31', 'imagen_portada' => 'https://images.unsplash.com/photo-1558618666-fcd25c85cd64?w=900&h=520&fit=crop&auto=format'],
                ['codigo' => 'OBR-2024-003', 'nombre' => 'Planta Industrial Textil Andina', 'cliente' => 'Patricia Salcedo', 'responsable' => 'mariela.torres@constructcontrol.pe', 'ubicacion' => 'Zona Industrial, Ate', 'presupuesto_aprobado' => 3200000, 'ingresos_recibidos' => 960000, 'gastos_acumulados' => 820000, 'porcentaje_avance' => 28, 'estado' => 'en_ejecucion', 'fecha_inicio' => '2024-08-01', 'fecha_fin_estimada' => '2025-09-30', 'imagen_portada' => 'https://images.unsplash.com/photo-1581091226825-a6a2a5aee158?w=900&h=520&fit=crop&auto=format'],
                ['codigo' => 'OBR-2024-004', 'nombre' => 'Conjunto Habitacional Los Pinos', 'cliente' => 'Hugo Fernandez', 'responsable' => 'carlos.mendoza@constructcontrol.pe', 'ubicacion' => 'Av. Los Pinos 890, San Juan de Miraflores', 'presupuesto_aprobado' => 1850000, 'ingresos_recibidos' => 370000, 'gastos_acumulados' => 290000, 'porcentaje_avance' => 15, 'estado' => 'en_ejecucion', 'fecha_inicio' => '2024-10-01', 'fecha_fin_estimada' => '2025-12-31', 'imagen_portada' => 'https://images.unsplash.com/photo-1545324418-cc1a3fa10c00?w=900&h=520&fit=crop&auto=format'],
            ];

            foreach ($obras as $obra) {
                $clienteId = DB::table('clientes')->where('razon_social', $obra['cliente'])->value('id');
                DB::table('obras')->insertOrIgnore([
                    'codigo' => $obra['codigo'],
                    'nombre' => $obra['nombre'],
                    'cliente_principal_id' => $clienteId,
                    'responsable_id' => DB::table('usuarios')->where('email', $obra['responsable'])->value('id'),
                    'ubicacion' => $obra['ubicacion'],
                    'presupuesto_aprobado' => $obra['presupuesto_aprobado'],
                    'ingresos_recibidos' => $obra['ingresos_recibidos'],
                    'gastos_acumulados' => $obra['gastos_acumulados'],
                    'porcentaje_avance' => $obra['porcentaje_avance'],
                    'estado' => $obra['estado'],
                    'fecha_inicio' => $obra['fecha_inicio'],
                    'fecha_fin_estimada' => $obra['fecha_fin_estimada'],
                    'imagen_portada' => $obra['imagen_portada'],
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);

                DB::table('obra_cliente')->insertOrIgnore([
                    'obra_id' => DB::table('obras')->where('codigo', $obra['codigo'])->value('id'),
                    'cliente_id' => $clienteId,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            foreach ([
                ['codigo' => 'ayudante', 'nombre' => 'Ayudante', 'sueldo' => 1800],
                ['codigo' => 'oficial', 'nombre' => 'Oficial', 'sueldo' => 2600],
                ['codigo' => 'operario', 'nombre' => 'Operario', 'sueldo' => 2200],
            ] as $cargo) {
                DB::table('cargos')->insertOrIgnore([
                    ...$cargo,
                    'estado' => 'activo',
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            $trabajadores = [
                ['nombres' => 'Pedro', 'apellidos' => 'Mamani Quispe', 'dni' => '45678901', 'cargo' => 'operario', 'sueldo' => 2200, 'estado' => 'activo'],
                ['nombres' => 'Juan Carlos', 'apellidos' => 'Flores Gutierrez', 'dni' => '32145678', 'cargo' => 'oficial', 'sueldo' => 2600, 'estado' => 'activo'],
                ['nombres' => 'Rosa Elena', 'apellidos' => 'Chavez Paredes', 'dni' => '56789012', 'cargo' => 'ayudante', 'sueldo' => 1800, 'estado' => 'activo'],
                ['nombres' => 'Miguel Angel', 'apellidos' => 'Rojas Calderon', 'dni' => '67890123', 'cargo' => 'operario', 'sueldo' => 2200, 'estado' => 'activo'],
                ['nombres' => 'Carmen Lucia', 'apellidos' => 'Diaz Valverde', 'dni' => '78901234', 'cargo' => 'oficial', 'sueldo' => 2600, 'estado' => 'inactivo'],
                ['nombres' => 'Raul Humberto', 'apellidos' => 'Soto Medina', 'dni' => '89012345', 'cargo' => 'operario', 'sueldo' => 2200, 'estado' => 'activo'],
            ];

            foreach ($trabajadores as $trabajador) {
                DB::table('trabajadores')->insertOrIgnore([
                    'nombres' => $trabajador['nombres'],
                    'apellidos' => $trabajador['apellidos'],
                    'dni' => $trabajador['dni'],
                    'cargo_id' => DB::table('cargos')->where('codigo', $trabajador['cargo'])->value('id'),
                    'sueldo' => $trabajador['sueldo'],
                    'estado' => $trabajador['estado'],
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            foreach (['Materiales', 'Mano de obra', 'Servicios', 'Transporte', 'Equipos', 'Otros'] as $nombre) {
                DB::table('categorias_gasto')->insertOrIgnore([
                    'nombre' => $nombre,
                    'estado' => 'activo',
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            foreach (['Valorizacion', 'Valorizacion mensual', 'Pago parcial por avance de obra', 'Adelanto de obra', 'Liquidacion final de contrato'] as $nombre) {
                DB::table('tipos_ingreso')->insertOrIgnore([
                    'nombre' => $nombre,
                    'estado' => 'activo',
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            foreach ([
                ['45678901', 'OBR-2024-001'],
                ['32145678', 'OBR-2024-001'],
                ['56789012', 'OBR-2024-002'],
                ['67890123', 'OBR-2024-001'],
                ['78901234', 'OBR-2024-002'],
                ['89012345', 'OBR-2024-003'],
            ] as [$dni, $obraCodigo]) {
                $trabajadorId = DB::table('trabajadores')->where('dni', $dni)->value('id');
                $obraId = DB::table('obras')->where('codigo', $obraCodigo)->value('id');

                DB::table('obra_trabajador')->insertOrIgnore([
                    'obra_id' => $obraId,
                    'trabajador_id' => $trabajadorId,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            foreach ([
                ['Semana 2 - 18-22 Nov 2024', 'OBR-2024-001', 18, 19200, 'Pendiente', '2024-11-18', '2024-11-22'],
                ['Semana 1 - 11-15 Nov 2024', 'OBR-2024-001', 18, 18500, 'Pagada', '2024-11-11', '2024-11-15'],
                ['Semana 1 - 11-15 Nov 2024', 'OBR-2024-002', 22, 26400, 'Pagada', '2024-11-11', '2024-11-15'],
                ['Semana 2 - 18-22 Nov 2024', 'OBR-2024-002', 22, 27800, 'Pagada', '2024-11-18', '2024-11-22'],
                ['Semana 1 - 18-22 Nov 2024', 'OBR-2024-003', 8, 8900, 'Pendiente', '2024-11-18', '2024-11-22'],
            ] as [$periodo, $obraCodigo, $trabajadoresCantidad, $total, $estado, $inicio, $fin]) {
                DB::table('planillas')->insert([
                    'periodo' => $periodo,
                    'obra_id' => DB::table('obras')->where('codigo', $obraCodigo)->value('id'),
                    'trabajadores' => $trabajadoresCantidad,
                    'total' => $total,
                    'estado' => $estado,
                    'fecha_inicio' => $inicio,
                    'fecha_fin' => $fin,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }

            $this->insertarGasto('OBR-2024-001', 'Materiales', 'Compra de fierro corrugado 3/8 para columnas del nivel 9', 45000, '2024-11-20', 'pendiente', $now);
            $this->insertarGasto('OBR-2024-001', 'Mano de obra', 'Planilla semanal de cuadrilla estructural', 18500, '2024-11-18', 'pagado', $now);
            $this->insertarGasto('OBR-2024-002', 'Equipos', 'Alquiler de grua torre por quince dias', 22000, '2024-11-15', 'pagado', $now);
            $this->insertarGasto('OBR-2024-003', 'Servicios', 'Inspeccion de soldadura y pruebas de carga', 17500, '2024-11-12', 'pendiente', $now);
            $this->insertarGasto('OBR-2024-004', 'Materiales', 'Compra inicial de agregados para zapatas', 9800, '2024-11-19', 'pendiente', $now);

            $this->insertarIngreso('OBR-2024-001', 'Veronica Alcantara', 'Valorizacion mensual', 420000, '2024-11-10', 'pagado', $now);
            $this->insertarIngreso('OBR-2024-002', 'Martin Villanueva', 'Pago parcial por avance de obra', 380000, '2024-11-08', 'pendiente', $now);
            $this->insertarIngreso('OBR-2024-003', 'Mariana Ruiz Mendoza', 'Liquidacion final de contrato', 180000, '2024-10-25', 'pagado', $now);
            $this->insertarIngreso('OBR-2024-003', 'Patricia Salcedo', 'Adelanto de obra', 960000, '2024-08-01', 'pagado', $now);

        });
    }

    private function insertarGasto(
        string $obraCodigo,
        string $categoria,
        string $descripcion,
        float $monto,
        string $fecha,
        string $estado,
        mixed $now,
    ): void {
        DB::table('gastos')->insert([
            'obra_id' => DB::table('obras')->where('codigo', $obraCodigo)->value('id'),
            'categoria_gasto_id' => DB::table('categorias_gasto')->where('nombre', $categoria)->value('id'),
            'descripcion' => $descripcion,
            'monto' => $monto,
            'fecha' => $fecha,
            'estado' => $estado,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    private function insertarIngreso(
        string $obraCodigo,
        string $cliente,
        string $tipo,
        float $monto,
        string $fecha,
        string $estado,
        mixed $now,
    ): void {
        $obraId = DB::table('obras')->where('codigo', $obraCodigo)->value('id');
        $clienteId = DB::table('clientes')->where('razon_social', $cliente)->value('id');
        DB::table('obra_cliente')->insertOrIgnore([
            'obra_id' => $obraId,
            'cliente_id' => $clienteId,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        DB::table('ingresos')->insert([
            'obra_id' => $obraId,
            'cliente_id' => $clienteId,
            'tipo_ingreso_id' => DB::table('tipos_ingreso')->where('nombre', $tipo)->value('id'),
            'monto' => $monto,
            'fecha' => $fecha,
            'estado' => $estado,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }
}

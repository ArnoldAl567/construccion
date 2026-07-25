<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Carbon\Carbon;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Rules\Password;
use Illuminate\Validation\ValidationException;

class DatosConstruccionController extends Controller
{
    private const SESSION_MINUTES = 60;
    private const REMEMBER_SESSION_MINUTES = 480;

    public function login(Request $request): JsonResponse
    {
        $credenciales = $request->validate([
            'usuario' => ['required', 'string', 'max:160'],
            'contrasena' => ['required', 'string'],
            'recordar' => ['sometimes', 'boolean'],
        ]);

        $identificador = Str::lower(trim($credenciales['usuario']));
        $usuario = DB::table('usuarios')
            ->where(function ($consulta) use ($identificador): void {
                $consulta
                    ->whereRaw('LOWER(usuario) = ?', [$identificador])
                    ->orWhereRaw('LOWER(email) = ?', [$identificador]);
            })
            ->first();

        if (! $usuario || ! $usuario->activo || ! Hash::check($credenciales['contrasena'], $usuario->password)) {
            return $this->error('Usuario o contrasena incorrectos.', 401);
        }

        DB::table('sesiones_usuario')
            ->where('usuario_id', $usuario->id)
            ->where(function ($consulta): void {
                $consulta->where('expires_at', '<=', now())->orWhereNotNull('revoked_at');
            })
            ->delete();

        $recordar = (bool) ($credenciales['recordar'] ?? false);
        $duracionMinutos = $recordar ? self::REMEMBER_SESSION_MINUTES : self::SESSION_MINUTES;
        $expiraEn = now()->addMinutes($duracionMinutos);
        $token = Str::random(80);
        $rol = DB::table('roles')
            ->join('rol_usuario', 'rol_usuario.rol_id', '=', 'roles.id')
            ->where('rol_usuario.usuario_id', $usuario->id)
            ->orderBy('roles.id')
            ->value('roles.nombre') ?? 'Usuario';

        DB::table('sesiones_usuario')->insert([
            'usuario_id' => $usuario->id,
            'token_hash' => hash('sha256', $token),
            'ip_address' => $request->ip(),
            'user_agent' => Str::limit((string) $request->userAgent(), 500, ''),
            'expires_at' => $expiraEn,
            'last_activity_at' => now(),
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok([
            'id' => $usuario->id,
            'nombre' => $usuario->nombre,
            'usuario' => $usuario->usuario,
            'email' => $usuario->email,
            'cargo' => $usuario->cargo,
            'rol' => $rol,
            'foto' => $usuario->foto_url,
            'token' => $token,
            'expiraEn' => $expiraEn->toIso8601String(),
            'duracionMinutos' => $duracionMinutos,
        ], 'Sesion iniciada correctamente.');
    }

    public function registrarUsuario(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'nombre' => ['required', 'string', 'min:3', 'max:120'],
            'usuario' => ['required', 'string', 'min:4', 'max:80', 'regex:/^[A-Za-z0-9._-]+$/'],
            'correo' => ['nullable', 'email', 'max:160'],
            'contrasena' => [
                'required',
                'string',
                'confirmed',
                Password::min(8)->mixedCase()->numbers()->symbols(),
            ],
        ]);

        $nombreUsuario = Str::lower(trim($datos['usuario']));
        $correo = filled($datos['correo'] ?? null) ? Str::lower(trim($datos['correo'])) : null;

        if (DB::table('usuarios')->whereRaw('LOWER(usuario) = ?', [$nombreUsuario])->exists()) {
            throw ValidationException::withMessages([
                'usuario' => ['Este nombre de usuario ya se encuentra registrado.'],
            ]);
        }

        if ($correo && DB::table('usuarios')->whereRaw('LOWER(email) = ?', [$correo])->exists()) {
            throw ValidationException::withMessages([
                'correo' => ['Ya existe una cuenta registrada con este correo.'],
            ]);
        }

        DB::transaction(function () use ($datos, $nombreUsuario, $correo): void {
            DB::table('roles')->insertOrIgnore([
                'nombre' => 'Usuario',
                'descripcion' => 'Acceso operativo estandar al sistema.',
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $usuarioId = DB::table('usuarios')->insertGetId([
                'nombre' => trim($datos['nombre']),
                'usuario' => $nombreUsuario,
                'email' => $correo,
                'password' => Hash::make($datos['contrasena']),
                'cargo' => 'Usuario del sistema',
                'telefono' => null,
                'foto_url' => null,
                'activo' => true,
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            $rolId = DB::table('roles')->where('nombre', 'Usuario')->value('id');
            DB::table('rol_usuario')->insert([
                'rol_id' => $rolId,
                'usuario_id' => $usuarioId,
            ]);
        });

        return $this->ok(null, 'Cuenta creada correctamente. Ya puedes iniciar sesion.', 201);
    }

    public function logout(Request $request): JsonResponse
    {
        $token = $request->bearerToken();
        if ($token) {
            DB::table('sesiones_usuario')
                ->where('token_hash', hash('sha256', $token))
                ->whereNull('revoked_at')
                ->update([
                    'revoked_at' => now(),
                    'updated_at' => now(),
                ]);
        }

        return $this->ok(null, 'Sesion cerrada correctamente.');
    }

    public function dashboard(): JsonResponse
    {
        $obras = DB::table('obras')->get();
        $totales = $this->totalesFinancierosObras();
        $presupuesto = (float) $obras->sum('presupuesto_aprobado');
        $ingresos = (float) $totales['ingresos']->sum();
        $gastos = (float) $totales['gastos']->sum() + (float) $totales['planillas']->sum();
        $ganancia = $presupuesto + $ingresos - $gastos;
        $baseMargen = $presupuesto + $ingresos;

        return $this->ok([
            'obrasActivas' => $obras->where('estado', 'en_ejecucion')->count(),
            'obrasFinalizadas' => $obras->where('estado', 'finalizada')->count(),
            'obrasRetrasadas' => $obras->where('estado', 'retrasada')->count(),
            'presupuesto' => $presupuesto,
            'ingresos' => $ingresos,
            'gastos' => $gastos,
            'ganancia' => $ganancia,
            'margen' => $baseMargen > 0 ? round(($ganancia / $baseMargen) * 100, 1) : 0,
            'trabajadoresActivos' => DB::table('trabajadores')->where('estado', 'activo')->count(),
            'stockBajo' => DB::table('materiales')->whereColumn('stock_actual', '<=', 'stock_minimo')->count(),
            'avance' => round((float) $obras->avg('porcentaje_avance'), 1),
        ]);
    }

    public function obras(): JsonResponse
    {
        $totales = $this->totalesFinancierosObras();
        $clientesPorObra = DB::table('obra_cliente')
            ->join('clientes', 'clientes.id', '=', 'obra_cliente.cliente_id')
            ->select(
                'obra_cliente.obra_id',
                'clientes.id',
                'clientes.razon_social as nombre',
                'clientes.estado',
            )
            ->orderBy('clientes.apellidos')
            ->orderBy('clientes.nombres')
            ->get()
            ->groupBy('obra_id');
        $trabajadoresPorObra = DB::table('obra_trabajador')
            ->join('trabajadores', 'trabajadores.id', '=', 'obra_trabajador.trabajador_id')
            ->join('cargos', 'cargos.id', '=', 'trabajadores.cargo_id')
            ->select(
                'obra_trabajador.obra_id',
                'trabajadores.id',
                'trabajadores.nombres',
                'trabajadores.apellidos',
                'trabajadores.estado',
                'cargos.nombre as cargo',
            )
            ->orderBy('trabajadores.apellidos')
            ->orderBy('trabajadores.nombres')
            ->get()
            ->groupBy('obra_id');

        $obras = DB::table('obras')
            ->leftJoin('clientes as cliente_principal', 'cliente_principal.id', '=', 'obras.cliente_principal_id')
            ->join('usuarios', 'usuarios.id', '=', 'obras.responsable_id')
            ->select(
                'obras.*',
                'cliente_principal.razon_social as cliente_principal',
                'usuarios.nombre as responsable',
            )
            ->orderBy('obras.codigo')
            ->get()
            ->map(function ($obra) use ($totales, $clientesPorObra, $trabajadoresPorObra) {
                $ingresos = $this->totalObra($totales['ingresos'], (int) $obra->id);
                $gastos = $this->totalObra($totales['gastos'], (int) $obra->id)
                    + $this->totalObra($totales['planillas'], (int) $obra->id);
                $clientes = $clientesPorObra->get($obra->id, collect())
                    ->map(fn ($cliente) => [
                        'id' => (int) $cliente->id,
                        'nombre' => $cliente->nombre,
                        'estado' => $cliente->estado,
                        'esPrincipal' => (int) $cliente->id === (int) $obra->cliente_principal_id,
                    ])
                    ->values();
                $trabajadores = $trabajadoresPorObra->get($obra->id, collect())
                    ->map(fn ($trabajador) => [
                        'id' => (int) $trabajador->id,
                        'nombre' => trim($trabajador->nombres.' '.$trabajador->apellidos),
                        'cargo' => $trabajador->cargo,
                        'estado' => $trabajador->estado,
                    ])
                    ->values();

                return [
                    'id' => $obra->id,
                    'codigo' => $obra->codigo,
                    'nombre' => $obra->nombre,
                    'clientePrincipalId' => $obra->cliente_principal_id
                        ? (int) $obra->cliente_principal_id
                        : null,
                    'clienteIds' => $clientes->pluck('id')->all(),
                    'clientes' => $clientes,
                    'trabajadorIds' => $trabajadores->pluck('id')->all(),
                    'trabajadores' => $trabajadores,
                    'cliente' => $obra->cliente_principal ?? 'Sin cliente principal',
                    'responsable' => $obra->responsable,
                    'ubicacion' => $obra->ubicacion,
                    'presupuesto' => (float) $obra->presupuesto_aprobado,
                    'ingresos' => $ingresos,
                    'gastos' => $gastos,
                    'avance' => (int) $obra->porcentaje_avance,
                    'estado' => $obra->estado,
                    'fechaInicio' => $obra->fecha_inicio,
                    'fechaFin' => $obra->fecha_fin_estimada,
                    'imagen' => $obra->imagen_portada,
                ];
            });

        return $this->ok($obras);
    }

    public function crearObra(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'codigo' => ['required', 'string', 'max:30', 'unique:obras,codigo'],
            'nombre' => ['required', 'string', 'max:180'],
            'clientePrincipalId' => ['nullable', 'integer', 'exists:clientes,id'],
            'ubicacion' => ['required', 'string', 'max:220'],
            'presupuesto' => ['required', 'numeric', 'min:0'],
            'avance' => ['required', 'integer', 'min:0', 'max:100'],
            'estado' => ['required', Rule::in(['en_ejecucion', 'finalizada'])],
            'fechaInicio' => ['required', 'date'],
            'fechaFin' => ['required', 'date', 'after_or_equal:fechaInicio'],
        ]);

        $responsableId = DB::table('usuarios')->where('activo', true)->orderBy('id')->value('id');
        if (! $responsableId) {
            return $this->error('No existe un usuario activo para asignar internamente la obra.', 422);
        }

        return DB::transaction(function () use ($datos, $responsableId): JsonResponse {
            $obraId = DB::table('obras')->insertGetId([
                'codigo' => $datos['codigo'],
                'nombre' => $datos['nombre'],
                'cliente_principal_id' => $datos['clientePrincipalId'] ?? null,
                'responsable_id' => $responsableId,
                'ubicacion' => $datos['ubicacion'],
                'presupuesto_aprobado' => $datos['presupuesto'],
                'ingresos_recibidos' => 0,
                'gastos_acumulados' => 0,
                'porcentaje_avance' => $datos['avance'],
                'estado' => $datos['estado'],
                'fecha_inicio' => $datos['fechaInicio'],
                'fecha_fin_estimada' => $datos['fechaFin'],
                'imagen_portada' => 'https://images.unsplash.com/photo-1503387762-592deb58ef4e?w=900&h=520&fit=crop&auto=format',
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            if (! empty($datos['clientePrincipalId'])) {
                DB::table('obra_cliente')->insert([
                    'obra_id' => $obraId,
                    'cliente_id' => $datos['clientePrincipalId'],
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            return $this->ok(null, 'Obra creada correctamente.', 201);
        });
    }

    public function actualizarObra(Request $request, int $id): JsonResponse
    {
        if (! DB::table('obras')->where('id', $id)->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $datos = $request->validate([
            'codigo' => ['required', 'string', 'max:30', Rule::unique('obras', 'codigo')->ignore($id)],
            'nombre' => ['required', 'string', 'max:180'],
            'clientePrincipalId' => ['nullable', 'integer', 'exists:clientes,id'],
            'ubicacion' => ['required', 'string', 'max:220'],
            'presupuesto' => ['required', 'numeric', 'min:0'],
            'avance' => ['required', 'integer', 'min:0', 'max:100'],
            'estado' => ['required', Rule::in(['en_ejecucion', 'finalizada'])],
            'fechaInicio' => ['required', 'date'],
            'fechaFin' => ['required', 'date', 'after_or_equal:fechaInicio'],
        ]);

        DB::transaction(function () use ($datos, $id): void {
            DB::table('obras')->where('id', $id)->update([
                'codigo' => $datos['codigo'],
                'nombre' => $datos['nombre'],
                'cliente_principal_id' => $datos['clientePrincipalId'] ?? null,
                'ubicacion' => $datos['ubicacion'],
                'presupuesto_aprobado' => $datos['presupuesto'],
                'porcentaje_avance' => $datos['avance'],
                'estado' => $datos['estado'],
                'fecha_inicio' => $datos['fechaInicio'],
                'fecha_fin_estimada' => $datos['fechaFin'],
                'updated_at' => now(),
            ]);

            if (! empty($datos['clientePrincipalId'])) {
                DB::table('obra_cliente')->insertOrIgnore([
                    'obra_id' => $id,
                    'cliente_id' => $datos['clientePrincipalId'],
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        });

        return $this->ok(null, 'Obra actualizada correctamente.');
    }

    public function actualizarClientesObra(Request $request, int $id): JsonResponse
    {
        if (! DB::table('obras')->where('id', $id)->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $datos = $request->validate([
            'clienteIds' => ['present', 'array'],
            'clienteIds.*' => ['integer', 'distinct', 'exists:clientes,id'],
            'clientePrincipalId' => ['nullable', 'integer', 'exists:clientes,id'],
        ]);

        $clienteIds = collect($datos['clienteIds'] ?? [])
            ->map(fn ($clienteId) => (int) $clienteId)
            ->unique()
            ->values();
        $clientePrincipalId = isset($datos['clientePrincipalId'])
            ? (int) $datos['clientePrincipalId']
            : null;

        if ($clientePrincipalId && ! $clienteIds->contains($clientePrincipalId)) {
            throw ValidationException::withMessages([
                'clientePrincipalId' => ['El cliente principal debe estar incluido entre los clientes asociados.'],
            ]);
        }

        $clientesActuales = DB::table('obra_cliente')
            ->where('obra_id', $id)
            ->pluck('cliente_id')
            ->map(fn ($clienteId) => (int) $clienteId);
        $clientesNuevos = $clienteIds->diff($clientesActuales);
        $clienteInactivo = DB::table('clientes')
            ->whereIn('id', $clientesNuevos)
            ->where('estado', 'inactivo')
            ->value('razon_social');

        if ($clienteInactivo) {
            throw ValidationException::withMessages([
                'clienteIds' => ["El cliente {$clienteInactivo} esta inactivo y no puede asignarse a una obra."],
            ]);
        }

        $clientesConIngresos = DB::table('ingresos')
            ->join('clientes', 'clientes.id', '=', 'ingresos.cliente_id')
            ->where('ingresos.obra_id', $id)
            ->when(
                $clienteIds->isNotEmpty(),
                fn ($consulta) => $consulta->whereNotIn('ingresos.cliente_id', $clienteIds->all()),
            )
            ->pluck('clientes.razon_social')
            ->unique()
            ->values();

        if ($clientesConIngresos->isNotEmpty()) {
            throw ValidationException::withMessages([
                'clienteIds' => [
                    'No puedes retirar clientes con ingresos registrados: '.$clientesConIngresos->join(', ').'.',
                ],
            ]);
        }

        DB::transaction(function () use ($id, $clienteIds, $clientePrincipalId): void {
            DB::table('obra_cliente')
                ->where('obra_id', $id)
                ->when(
                    $clienteIds->isNotEmpty(),
                    fn ($consulta) => $consulta->whereNotIn('cliente_id', $clienteIds->all()),
                )
                ->delete();

            foreach ($clienteIds as $clienteId) {
                DB::table('obra_cliente')->insertOrIgnore([
                    'obra_id' => $id,
                    'cliente_id' => $clienteId,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            DB::table('obras')->where('id', $id)->update([
                'cliente_principal_id' => $clientePrincipalId,
                'updated_at' => now(),
            ]);
        });

        return $this->ok(null, 'Clientes de la obra actualizados correctamente.');
    }

    public function actualizarTrabajadoresObra(Request $request, int $id): JsonResponse
    {
        if (! DB::table('obras')->where('id', $id)->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $datos = $request->validate([
            'trabajadorIds' => ['present', 'array'],
            'trabajadorIds.*' => ['integer', 'distinct', 'exists:trabajadores,id'],
        ]);

        $trabajadorIds = collect($datos['trabajadorIds'] ?? [])
            ->map(fn ($trabajadorId) => (int) $trabajadorId)
            ->unique()
            ->values();
        $trabajadoresActuales = DB::table('obra_trabajador')
            ->where('obra_id', $id)
            ->pluck('trabajador_id')
            ->map(fn ($trabajadorId) => (int) $trabajadorId);
        $trabajadoresNuevos = $trabajadorIds->diff($trabajadoresActuales);
        $trabajadorInactivo = DB::table('trabajadores')
            ->whereIn('id', $trabajadoresNuevos)
            ->where('estado', 'inactivo')
            ->first(['nombres', 'apellidos']);

        if ($trabajadorInactivo) {
            $nombreTrabajadorInactivo = trim($trabajadorInactivo->nombres.' '.$trabajadorInactivo->apellidos);
            throw ValidationException::withMessages([
                'trabajadorIds' => ["{$nombreTrabajadorInactivo} esta inactivo y no puede asignarse a una obra."],
            ]);
        }

        $trabajadoresRetirados = $trabajadoresActuales->diff($trabajadorIds);
        $trabajadoresEnPlanillasPendientes = DB::table('planilla_detalles')
            ->join('planillas', 'planillas.id', '=', 'planilla_detalles.planilla_id')
            ->join('trabajadores', 'trabajadores.id', '=', 'planilla_detalles.trabajador_id')
            ->where('planillas.obra_id', $id)
            ->whereIn('planilla_detalles.trabajador_id', $trabajadoresRetirados)
            ->whereRaw('LOWER(planillas.estado) = ?', ['pendiente'])
            ->get(['trabajadores.nombres', 'trabajadores.apellidos'])
            ->map(fn ($trabajador) => trim($trabajador->nombres.' '.$trabajador->apellidos))
            ->unique()
            ->values();

        if ($trabajadoresEnPlanillasPendientes->isNotEmpty()) {
            throw ValidationException::withMessages([
                'trabajadorIds' => [
                    'No puedes retirar trabajadores incluidos en planillas pendientes: '
                    .$trabajadoresEnPlanillasPendientes->join(', ').'.',
                ],
            ]);
        }

        DB::transaction(function () use ($id, $trabajadorIds): void {
            DB::table('obra_trabajador')
                ->where('obra_id', $id)
                ->when(
                    $trabajadorIds->isNotEmpty(),
                    fn ($consulta) => $consulta->whereNotIn('trabajador_id', $trabajadorIds->all()),
                )
                ->delete();

            foreach ($trabajadorIds as $trabajadorId) {
                DB::table('obra_trabajador')->insertOrIgnore([
                    'obra_id' => $id,
                    'trabajador_id' => $trabajadorId,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }
        });

        return $this->ok(null, 'Trabajadores de la obra actualizados correctamente.');
    }

    public function actualizarEstadoObra(Request $request, int $id): JsonResponse
    {
        if (! DB::table('obras')->where('id', $id)->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $datos = $request->validate([
            'estado' => ['required', Rule::in(['en_ejecucion', 'finalizada'])],
        ]);

        DB::table('obras')->where('id', $id)->update([
            'estado' => $datos['estado'],
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Estado de la obra actualizado correctamente.');
    }

    public function eliminarObra(int $id): JsonResponse
    {
        if (! DB::table('obras')->where('id', $id)->exists()) {
            return $this->error('Obra no encontrada.', 404);
        }

        $relaciones = [
            'planillas' => DB::table('planillas')->where('obra_id', $id)->count(),
            'gastos' => DB::table('gastos')->where('obra_id', $id)->count(),
            'ingresos' => DB::table('ingresos')->where('obra_id', $id)->count(),
        ];

        if (array_sum($relaciones) > 0) {
            return $this->error('Esta obra tiene planillas, gastos o ingresos asociados y no puede eliminarse. Marquela como Finalizada para conservar su historial.', 409);
        }

        DB::table('obras')->where('id', $id)->delete();

        return $this->ok(null, 'Obra eliminada correctamente.');
    }

    public function trabajadores(): JsonResponse
    {
        $trabajadores = DB::table('trabajadores')
            ->join('cargos', 'cargos.id', '=', 'trabajadores.cargo_id')
            ->leftJoin('planilla_detalles', 'planilla_detalles.trabajador_id', '=', 'trabajadores.id')
            ->leftJoin('asistencias', 'asistencias.trabajador_id', '=', 'trabajadores.id')
            ->select(
                'trabajadores.id',
                'trabajadores.nombres',
                'trabajadores.apellidos',
                'trabajadores.dni',
                'trabajadores.cargo_id',
                'trabajadores.sueldo',
                'trabajadores.estado',
                'cargos.codigo as cargo',
                'cargos.nombre as cargo_nombre',
            )
            ->selectRaw('COUNT(DISTINCT planilla_detalles.planilla_id) AS apariciones_planillas')
            ->selectRaw('COUNT(DISTINCT asistencias.id) AS registros_asistencia')
            ->groupBy(
                'trabajadores.id',
                'trabajadores.nombres',
                'trabajadores.apellidos',
                'trabajadores.dni',
                'trabajadores.cargo_id',
                'trabajadores.sueldo',
                'trabajadores.estado',
                'cargos.codigo',
                'cargos.nombre',
            )
            ->orderBy('apellidos')
            ->orderBy('nombres')
            ->get()
            ->map(fn ($trabajador) => [
                'id' => $trabajador->id,
                'nombres' => $trabajador->nombres,
                'apellidos' => $trabajador->apellidos,
                'dni' => $trabajador->dni,
                'cargoId' => (int) $trabajador->cargo_id,
                'cargo' => $trabajador->cargo,
                'cargoNombre' => $trabajador->cargo_nombre,
                'sueldo' => (float) $trabajador->sueldo,
                'estado' => $trabajador->estado,
                'aparicionesPlanillas' => (int) $trabajador->apariciones_planillas,
                'registrosAsistencia' => (int) $trabajador->registros_asistencia,
                'tieneHistorial' => (int) $trabajador->apariciones_planillas > 0
                    || (int) $trabajador->registros_asistencia > 0,
            ]);

        return $this->ok($trabajadores);
    }

    public function cargos(): JsonResponse
    {
        return $this->ok(DB::table('cargos')
            ->orderBy('nombre')
            ->get()
            ->map(fn ($cargo) => [
                'id' => $cargo->id,
                'codigo' => $cargo->codigo,
                'nombre' => $cargo->nombre,
                'sueldo' => (float) $cargo->sueldo,
                'estado' => $cargo->estado,
            ]));
    }

    public function crearCargo(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'nombre' => ['required', 'string', 'max:90', 'unique:cargos,nombre'],
            'sueldo' => ['required', 'numeric', 'min:0'],
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);

        $codigo = $this->codigoCargo($datos['nombre']);

        if (DB::table('cargos')->where('codigo', $codigo)->exists()) {
            return $this->error('Ya existe un cargo con ese nombre.', 422);
        }

        DB::table('cargos')->insert([
            'codigo' => $codigo,
            'nombre' => $datos['nombre'],
            'sueldo' => $datos['sueldo'],
            'estado' => $datos['estado'],
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Cargo registrado correctamente.', 201);
    }

    public function actualizarCargo(Request $request, int $id): JsonResponse
    {
        $cargoActual = DB::table('cargos')->where('id', $id)->first();
        if (! $cargoActual) {
            return $this->error('Cargo no encontrado.', 404);
        }

        $datos = $request->validate([
            'nombre' => ['required', 'string', 'max:90', Rule::unique('cargos', 'nombre')->ignore($id)],
            'sueldo' => ['required', 'numeric', 'min:0'],
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);

        $codigo = $this->codigoCargo($datos['nombre']);
        $codigoOcupado = DB::table('cargos')->where('codigo', $codigo)->where('id', '<>', $id)->exists();
        if ($codigoOcupado) {
            return $this->error('Ya existe un cargo con ese nombre.', 422);
        }

        DB::transaction(function () use ($id, $datos, $codigo): void {
            DB::table('cargos')->where('id', $id)->update([
                'codigo' => $codigo,
                'nombre' => $datos['nombre'],
                'sueldo' => $datos['sueldo'],
                'estado' => $datos['estado'],
                'updated_at' => now(),
            ]);

            DB::table('trabajadores')->where('cargo_id', $id)->update([
                'sueldo' => $datos['sueldo'],
                'updated_at' => now(),
            ]);
        });

        return $this->ok(null, 'Cargo actualizado correctamente.');
    }

    public function eliminarCargo(int $id): JsonResponse
    {
        $cargo = DB::table('cargos')->where('id', $id)->first();
        if (! $cargo) {
            return $this->error('Cargo no encontrado.', 404);
        }

        $enUso = DB::table('trabajadores')->where('cargo_id', $id)->exists();
        if ($enUso) {
            return $this->error('No se puede eliminar un cargo asignado a trabajadores.', 422);
        }

        DB::table('cargos')->where('id', $id)->delete();

        return $this->ok(null, 'Cargo eliminado correctamente.');
    }

    public function clientes(): JsonResponse
    {
        return $this->ok(DB::table('clientes')->orderBy('apellidos')->orderBy('nombres')->get()->map(fn ($cliente) => [
            'id' => $cliente->id,
            'nombres' => $cliente->nombres ?? '',
            'apellidos' => $cliente->apellidos ?? '',
            'telefono' => $cliente->telefono ?? '',
            'direccion' => $cliente->direccion ?? '',
            'estado' => $cliente->estado,
        ]));
    }

    public function crearCliente(Request $request): JsonResponse
    {
        $datos = $this->validarCliente($request);
        DB::table('clientes')->insert([
            'razon_social' => $datos['nombreCompleto'],
            'nombres' => $datos['nombres'],
            'apellidos' => $datos['apellidos'],
            'ruc' => null,
            'contacto' => null,
            'telefono' => $datos['telefono'],
            'direccion' => $datos['direccion'] ?? null,
            'estado' => $datos['estado'],
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Cliente registrado correctamente.', 201);
    }

    public function actualizarCliente(Request $request, int $id): JsonResponse
    {
        $cliente = DB::table('clientes')->where('id', $id)->first();
        if (! $cliente) {
            return $this->error('Cliente no encontrado.', 404);
        }

        $datos = $this->validarCliente($request, $id);
        DB::table('clientes')->where('id', $id)->update([
            'razon_social' => $datos['nombreCompleto'],
            'nombres' => $datos['nombres'],
            'apellidos' => $datos['apellidos'],
            'telefono' => $datos['telefono'],
            'direccion' => $datos['direccion'] ?? null,
            'estado' => $datos['estado'],
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Cliente actualizado correctamente.');
    }

    public function eliminarCliente(int $id): JsonResponse
    {
        $cliente = DB::table('clientes')->where('id', $id)->first();
        if (! $cliente) {
            return $this->error('Cliente no encontrado.', 404);
        }
        if (
            DB::table('obra_cliente')->where('cliente_id', $id)->exists()
            || DB::table('obras')->where('cliente_principal_id', $id)->exists()
            || DB::table('ingresos')->where('cliente_id', $id)->exists()
        ) {
            return $this->error('No se puede eliminar un cliente asociado a obras o ingresos. Puedes marcarlo como inactivo.', 422);
        }
        DB::table('clientes')->where('id', $id)->delete();

        return $this->ok(null, 'Cliente eliminado correctamente.');
    }

    public function categoriasGasto(): JsonResponse
    {
        return $this->ok(DB::table('categorias_gasto')->orderBy('nombre')->get());
    }

    public function crearCategoriaGasto(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'nombre' => ['required', 'string', 'max:90', 'unique:categorias_gasto,nombre'],
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);
        DB::table('categorias_gasto')->insert([...$datos, 'created_at' => now(), 'updated_at' => now()]);

        return $this->ok(null, 'Categoria de gasto registrada correctamente.', 201);
    }

    public function actualizarCategoriaGasto(Request $request, int $id): JsonResponse
    {
        $categoria = DB::table('categorias_gasto')->where('id', $id)->first();
        if (! $categoria) {
            return $this->error('Categoria de gasto no encontrada.', 404);
        }
        $datos = $request->validate([
            'nombre' => ['required', 'string', 'max:90', Rule::unique('categorias_gasto', 'nombre')->ignore($id)],
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);
        DB::table('categorias_gasto')->where('id', $id)->update([...$datos, 'updated_at' => now()]);

        return $this->ok(null, 'Categoria de gasto actualizada correctamente.');
    }

    public function eliminarCategoriaGasto(int $id): JsonResponse
    {
        $categoria = DB::table('categorias_gasto')->where('id', $id)->first();
        if (! $categoria) {
            return $this->error('Categoria de gasto no encontrada.', 404);
        }
        if (DB::table('gastos')->where('categoria_gasto_id', $id)->exists()) {
            return $this->error('No se puede eliminar una categoria que tiene gastos. Puedes marcarla como inactiva.', 422);
        }
        DB::table('categorias_gasto')->where('id', $id)->delete();

        return $this->ok(null, 'Categoria de gasto eliminada correctamente.');
    }

    public function tiposIngreso(): JsonResponse
    {
        return $this->ok(DB::table('tipos_ingreso')->orderBy('nombre')->get());
    }

    public function crearTipoIngreso(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'nombre' => ['required', 'string', 'max:80', 'unique:tipos_ingreso,nombre'],
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);
        DB::table('tipos_ingreso')->insert([...$datos, 'created_at' => now(), 'updated_at' => now()]);

        return $this->ok(null, 'Tipo de ingreso registrado correctamente.', 201);
    }

    public function actualizarTipoIngreso(Request $request, int $id): JsonResponse
    {
        $tipo = DB::table('tipos_ingreso')->where('id', $id)->first();
        if (! $tipo) {
            return $this->error('Tipo de ingreso no encontrado.', 404);
        }
        $datos = $request->validate([
            'nombre' => ['required', 'string', 'max:80', Rule::unique('tipos_ingreso', 'nombre')->ignore($id)],
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);
        DB::table('tipos_ingreso')->where('id', $id)->update([...$datos, 'updated_at' => now()]);

        return $this->ok(null, 'Tipo de ingreso actualizado correctamente.');
    }

    public function eliminarTipoIngreso(int $id): JsonResponse
    {
        $tipo = DB::table('tipos_ingreso')->where('id', $id)->first();
        if (! $tipo) {
            return $this->error('Tipo de ingreso no encontrado.', 404);
        }
        if (DB::table('ingresos')->where('tipo_ingreso_id', $id)->exists()) {
            return $this->error('No se puede eliminar un tipo que tiene ingresos. Puedes marcarlo como inactivo.', 422);
        }
        DB::table('tipos_ingreso')->where('id', $id)->delete();

        return $this->ok(null, 'Tipo de ingreso eliminado correctamente.');
    }

    public function crearTrabajador(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'nombres' => ['required', 'string', 'max:90'],
            'apellidos' => ['required', 'string', 'max:120'],
            'dni' => ['required', 'digits:8', 'unique:trabajadores,dni'],
            'cargoId' => ['required', 'integer', 'exists:cargos,id'],
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);

        $cargo = DB::table('cargos')->where('id', $datos['cargoId'])->first();

        DB::table('trabajadores')->insert([
            'nombres' => $datos['nombres'],
            'apellidos' => $datos['apellidos'],
            'dni' => $datos['dni'],
            'cargo_id' => $datos['cargoId'],
            'sueldo' => $cargo->sueldo,
            'estado' => $datos['estado'],
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Trabajador registrado correctamente.', 201);
    }

    public function actualizarTrabajador(Request $request, int $id): JsonResponse
    {
        if (! DB::table('trabajadores')->where('id', $id)->exists()) {
            return $this->error('Trabajador no encontrado.', 404);
        }

        $datos = $request->validate([
            'nombres' => ['required', 'string', 'max:90'],
            'apellidos' => ['required', 'string', 'max:120'],
            'dni' => ['required', 'digits:8', Rule::unique('trabajadores', 'dni')->ignore($id)],
            'cargoId' => ['required', 'integer', 'exists:cargos,id'],
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);

        $cargo = DB::table('cargos')->where('id', $datos['cargoId'])->first();

        DB::table('trabajadores')->where('id', $id)->update([
            'nombres' => $datos['nombres'],
            'apellidos' => $datos['apellidos'],
            'dni' => $datos['dni'],
            'cargo_id' => $datos['cargoId'],
            'estado' => $datos['estado'],
            'sueldo' => $cargo->sueldo,
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Trabajador actualizado correctamente.');
    }

    public function actualizarEstadoTrabajador(Request $request, int $id): JsonResponse
    {
        if (! DB::table('trabajadores')->where('id', $id)->exists()) {
            return $this->error('Trabajador no encontrado.', 404);
        }

        $datos = $request->validate([
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);

        DB::table('trabajadores')->where('id', $id)->update([
            'estado' => $datos['estado'],
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Estado actualizado correctamente.');
    }

    public function eliminarTrabajador(int $id): JsonResponse
    {
        $trabajador = DB::table('trabajadores')->where('id', $id)->first();
        if (! $trabajador) {
            return $this->error('Trabajador no encontrado.', 404);
        }

        $planillas = DB::table('planilla_detalles')->where('trabajador_id', $id)->count();
        $asistencias = DB::table('asistencias')->where('trabajador_id', $id)->count();
        if ($planillas > 0 || $asistencias > 0) {
            return $this->error(
                "El trabajador tiene historial asociado ({$planillas} detalles de planilla y {$asistencias} asistencias). "
                .'No puede eliminarse; debe pasar a Inactivo para conservar la trazabilidad.',
                409,
            );
        }

        DB::table('trabajadores')->where('id', $id)->delete();

        return $this->ok(null, 'Trabajador eliminado correctamente.');
    }

    public function materiales(): JsonResponse
    {
        return $this->ok(DB::table('materiales')->orderBy('codigo')->get()->map(fn ($material) => [
            'id' => $material->id,
            'codigo' => $material->codigo,
            'nombre' => $material->nombre,
            'categoria' => $material->categoria,
            'unidad' => $material->unidad_medida,
            'stock' => (float) $material->stock_actual,
            'stockMin' => (float) $material->stock_minimo,
            'precioPromedio' => (float) $material->precio_promedio,
            'almacen' => $material->almacen,
        ]));
    }

    public function asistencias(): JsonResponse
    {
        return $this->ok(DB::table('asistencias')
            ->join('trabajadores', 'trabajadores.id', '=', 'asistencias.trabajador_id')
            ->join('cargos', 'cargos.id', '=', 'trabajadores.cargo_id')
            ->select('asistencias.*', 'trabajadores.nombres', 'trabajadores.apellidos', 'cargos.codigo as cargo')
            ->orderBy('trabajadores.apellidos')
            ->get()
            ->map(fn ($asistencia) => [
                'id' => $asistencia->id,
                'trabajadorId' => $asistencia->trabajador_id,
                'trabajador' => trim($asistencia->nombres.' '.$asistencia->apellidos),
                'cargo' => $asistencia->cargo,
                'foto' => '',
                'obraId' => $asistencia->obra_id,
                'fecha' => $asistencia->fecha,
                'entrada' => $asistencia->hora_entrada ? substr($asistencia->hora_entrada, 0, 5) : null,
                'salida' => $asistencia->hora_salida ? substr($asistencia->hora_salida, 0, 5) : null,
                'estado' => $asistencia->estado,
                'horasNormales' => (float) $asistencia->horas_normales,
                'horasExtras' => (float) $asistencia->horas_extras,
                'observacion' => $asistencia->observacion,
            ]));
    }

    public function planillas(): JsonResponse
    {
        return $this->ok(DB::table('planillas')
            ->join('obras', 'obras.id', '=', 'planillas.obra_id')
            ->select('planillas.*', 'obras.nombre as obra')
            ->orderByDesc('planillas.fecha_inicio')
            ->get()
            ->map(fn ($planilla) => [
                'id' => $planilla->id,
                'periodo' => $planilla->periodo,
                'obraId' => $planilla->obra_id,
                'obra' => $planilla->obra,
                'trabajadores' => (int) $planilla->trabajadores,
                'total' => (float) $planilla->total,
                'estado' => $this->estadoPlanilla($planilla->estado),
                'fechaInicio' => (string) $planilla->fecha_inicio,
                'fechaFin' => (string) $planilla->fecha_fin,
            ]));
    }

    public function detallePlanilla(int $id): JsonResponse
    {
        $planilla = DB::table('planillas')
            ->join('obras', 'obras.id', '=', 'planillas.obra_id')
            ->select('planillas.*', 'obras.nombre as obra')
            ->where('planillas.id', $id)
            ->first();

        if (! $planilla) {
            return $this->error('Planilla no encontrada.', 404);
        }

        $detalles = DB::table('planilla_detalles')
            ->join('trabajadores', 'trabajadores.id', '=', 'planilla_detalles.trabajador_id')
            ->join('cargos', 'cargos.id', '=', 'trabajadores.cargo_id')
            ->select('planilla_detalles.*', 'trabajadores.nombres', 'trabajadores.apellidos', 'cargos.codigo as cargo')
            ->where('planilla_detalles.planilla_id', $id)
            ->orderBy('trabajadores.apellidos')
            ->orderBy('trabajadores.nombres')
            ->get()
            ->map(fn ($detalle) => [
                'trabajadorId' => $detalle->trabajador_id,
                'trabajador' => trim($detalle->nombres.' '.$detalle->apellidos),
                'cargo' => $detalle->cargo,
                'diasTrabajados' => (float) $detalle->dias_trabajados,
                'horasExtras' => (float) ($detalle->horas_extras ?? 0),
                'sueldoBase' => (float) $detalle->sueldo_base,
                'pagoHorasExtras' => (float) ($detalle->pago_horas_extras ?? 0),
                'subtotal' => (float) $detalle->subtotal,
            ]);

        return $this->ok([
            'planilla' => [
                'id' => $planilla->id,
                'periodo' => $planilla->periodo,
                'obraId' => $planilla->obra_id,
                'obra' => $planilla->obra,
                'trabajadores' => (int) $planilla->trabajadores,
                'total' => (float) $planilla->total,
                'estado' => $this->estadoPlanilla($planilla->estado),
                'fechaInicio' => (string) $planilla->fecha_inicio,
                'fechaFin' => (string) $planilla->fecha_fin,
            ],
            'detalles' => $detalles,
        ]);
    }

    public function actualizarEstadoPlanilla(Request $request, int $id): JsonResponse
    {
        $planilla = DB::table('planillas')->where('id', $id)->first();
        if (! $planilla) {
            return $this->error('Planilla no encontrada.', 404);
        }

        $datos = $request->validate([
            'estado' => ['required', Rule::in(['Pendiente', 'Pagada'])],
        ]);

        if ($this->estadoPlanilla($planilla->estado) === 'Pagada' && $datos['estado'] !== 'Pagada') {
            return $this->error(
                'Una planilla pagada forma parte del historial y no puede volver a Pendiente.',
                422,
            );
        }

        DB::table('planillas')->where('id', $id)->update([
            'estado' => $datos['estado'],
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Estado de planilla actualizado correctamente.');
    }

    public function crearPlanilla(Request $request): JsonResponse
    {
        $calculada = $this->calcularPlanillaDesdeRequest($request);
        if ($calculada instanceof JsonResponse) {
            return $calculada;
        }

        DB::transaction(function () use ($calculada): void {
            $planillaId = DB::table('planillas')->insertGetId([
                'periodo' => $calculada['periodo'],
                'obra_id' => $calculada['datos']['obraId'],
                'trabajadores' => count($calculada['detalles']),
                'total' => $calculada['total'],
                'estado' => 'Pendiente',
                'fecha_inicio' => $calculada['inicio']->toDateString(),
                'fecha_fin' => $calculada['fin']->toDateString(),
                'created_at' => now(),
                'updated_at' => now(),
            ]);

            foreach ($calculada['detalles'] as $detalle) {
                DB::table('planilla_detalles')->insert([
                    ...$detalle,
                    'planilla_id' => $planillaId,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            $this->sincronizarPeriodosPlanillasObra((int) $calculada['datos']['obraId']);
        });

        return $this->ok(null, 'Planilla semanal generada correctamente.', 201);
    }

    public function actualizarPlanilla(Request $request, int $id): JsonResponse
    {
        $planilla = DB::table('planillas')->where('id', $id)->first();
        if (! $planilla) {
            return $this->error('Planilla no encontrada.', 404);
        }

        if ($this->estadoPlanilla($planilla->estado) !== 'Pendiente') {
            return $this->error('Solo se pueden editar planillas pendientes.', 422);
        }

        $calculada = $this->calcularPlanillaDesdeRequest($request, $id);
        if ($calculada instanceof JsonResponse) {
            return $calculada;
        }

        DB::transaction(function () use ($id, $calculada, $planilla): void {
            DB::table('planillas')->where('id', $id)->update([
                'periodo' => $calculada['periodo'],
                'obra_id' => $calculada['datos']['obraId'],
                'trabajadores' => count($calculada['detalles']),
                'total' => $calculada['total'],
                'fecha_inicio' => $calculada['inicio']->toDateString(),
                'fecha_fin' => $calculada['fin']->toDateString(),
                'updated_at' => now(),
            ]);

            DB::table('planilla_detalles')->where('planilla_id', $id)->delete();
            foreach ($calculada['detalles'] as $detalle) {
                DB::table('planilla_detalles')->insert([
                    ...$detalle,
                    'planilla_id' => $id,
                    'created_at' => now(),
                    'updated_at' => now(),
                ]);
            }

            $obraAnteriorId = (int) $planilla->obra_id;
            $obraNuevaId = (int) $calculada['datos']['obraId'];
            $this->sincronizarPeriodosPlanillasObra($obraNuevaId);
            if ($obraAnteriorId !== $obraNuevaId) {
                $this->sincronizarPeriodosPlanillasObra($obraAnteriorId);
            }
        });

        return $this->ok(null, 'Planilla actualizada correctamente.');
    }

    public function eliminarPlanilla(int $id): JsonResponse
    {
        $planilla = DB::table('planillas')->where('id', $id)->first();
        if (! $planilla) {
            return $this->error('Planilla no encontrada.', 404);
        }

        if ($this->estadoPlanilla($planilla->estado) !== 'Pendiente') {
            return $this->error('Solo se pueden eliminar planillas pendientes.', 422);
        }

        $obraId = (int) $planilla->obra_id;
        DB::table('planillas')->where('id', $id)->delete();
        $this->sincronizarPeriodosPlanillasObra($obraId);

        return $this->ok(null, 'Planilla eliminada correctamente.');
    }

    public function registrarCompra(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'materialId' => ['required', 'exists:materiales,id'],
            'cantidad' => ['required', 'numeric', 'min:1'],
            'precioUnitario' => ['required', 'numeric', 'min:0'],
        ]);

        $material = DB::table('materiales')->where('id', $datos['materialId'])->first();
        $nuevoPromedio = (((float) $material->precio_promedio) + (float) $datos['precioUnitario']) / 2;

        DB::table('materiales')->where('id', $datos['materialId'])->update([
            'stock_actual' => DB::raw('stock_actual + '.(float) $datos['cantidad']),
            'precio_promedio' => round($nuevoPromedio, 2),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Compra registrada correctamente.');
    }

    public function gastos(): JsonResponse
    {
        return $this->ok(DB::table('gastos')
            ->join('categorias_gasto', 'categorias_gasto.id', '=', 'gastos.categoria_gasto_id')
            ->select('gastos.*', 'categorias_gasto.nombre as categoria')
            ->orderByDesc('gastos.fecha')
            ->get()
            ->map(fn ($gasto) => [
            'id' => $gasto->id,
            'obraId' => $gasto->obra_id,
            'categoriaGastoId' => (int) $gasto->categoria_gasto_id,
            'categoria' => $gasto->categoria,
            'descripcion' => $gasto->descripcion,
            'monto' => (float) $gasto->monto,
            'fecha' => $gasto->fecha,
            'estado' => $gasto->estado,
        ]));
    }

    public function registrarGasto(Request $request): JsonResponse
    {
        $datos = $request->validate([
            'obraId' => ['required', 'exists:obras,id'],
            'categoriaGastoId' => ['required', 'integer', 'exists:categorias_gasto,id'],
            'descripcion' => ['required', 'string', 'max:240'],
            'monto' => ['required', 'numeric', 'min:0.01'],
            'fecha' => ['required', 'date'],
            'estado' => ['required', Rule::in(['pendiente', 'pagado'])],
        ]);

        DB::transaction(function () use ($datos): void {
            DB::table('gastos')->insert([
                'obra_id' => $datos['obraId'],
                'categoria_gasto_id' => $datos['categoriaGastoId'],
                'descripcion' => $datos['descripcion'],
                'monto' => $datos['monto'],
                'fecha' => $datos['fecha'],
                'estado' => $datos['estado'],
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('obras')->where('id', $datos['obraId'])->increment('gastos_acumulados', $datos['monto']);
        });

        return $this->ok(null, 'Gasto registrado correctamente.', 201);
    }

    public function actualizarGasto(Request $request, int $id): JsonResponse
    {
        $gasto = DB::table('gastos')->where('id', $id)->first();
        if (! $gasto) {
            return $this->error('Gasto no encontrado.', 404);
        }

        if (Str::lower($gasto->estado) === 'pagado') {
            return $this->error(
                'El gasto ya fue pagado y no puede modificarse. Registra un movimiento de correccion para conservar el historial.',
                422,
            );
        }

        $datos = $request->validate([
            'obraId' => ['required', 'exists:obras,id'],
            'categoriaGastoId' => ['required', 'integer', 'exists:categorias_gasto,id'],
            'descripcion' => ['required', 'string', 'max:240'],
            'monto' => ['required', 'numeric', 'min:0.01'],
            'fecha' => ['required', 'date'],
            'estado' => ['required', Rule::in(['pendiente', 'pagado'])],
        ]);

        DB::transaction(function () use ($datos, $gasto, $id): void {
            DB::table('obras')->where('id', $gasto->obra_id)->decrement('gastos_acumulados', $gasto->monto);
            DB::table('gastos')->where('id', $id)->update([
                'obra_id' => $datos['obraId'],
                'categoria_gasto_id' => $datos['categoriaGastoId'],
                'descripcion' => $datos['descripcion'],
                'monto' => $datos['monto'],
                'fecha' => $datos['fecha'],
                'estado' => $datos['estado'],
                'updated_at' => now(),
            ]);
            DB::table('obras')->where('id', $datos['obraId'])->increment('gastos_acumulados', $datos['monto']);
        });

        return $this->ok(null, 'Gasto actualizado correctamente.');
    }

    public function actualizarEstadoGasto(Request $request, int $id): JsonResponse
    {
        $gasto = DB::table('gastos')->where('id', $id)->first();
        if (! $gasto) {
            return $this->error('Gasto no encontrado.', 404);
        }

        $datos = $request->validate([
            'estado' => ['required', Rule::in(['pendiente', 'pagado'])],
        ]);

        if (Str::lower($gasto->estado) === 'pagado' && $datos['estado'] !== 'pagado') {
            return $this->error(
                'Un gasto pagado forma parte del historial y no puede volver a Pendiente.',
                422,
            );
        }

        DB::table('gastos')->where('id', $id)->update([
            'estado' => $datos['estado'],
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Estado del gasto actualizado correctamente.');
    }

    public function eliminarGasto(int $id): JsonResponse
    {
        $gasto = DB::table('gastos')->where('id', $id)->first();
        if (! $gasto) {
            return $this->error('Gasto no encontrado.', 404);
        }

        if (Str::lower($gasto->estado) === 'pagado') {
            return $this->error(
                'El gasto esta pagado y no puede eliminarse porque forma parte del historial financiero.',
                409,
            );
        }

        DB::transaction(function () use ($gasto, $id): void {
            DB::table('gastos')->where('id', $id)->delete();
            DB::table('obras')->where('id', $gasto->obra_id)->decrement('gastos_acumulados', $gasto->monto);
        });

        return $this->ok(null, 'Gasto eliminado correctamente.');
    }

    public function ingresos(): JsonResponse
    {
        return $this->ok(DB::table('ingresos')
            ->join('clientes', 'clientes.id', '=', 'ingresos.cliente_id')
            ->join('tipos_ingreso', 'tipos_ingreso.id', '=', 'ingresos.tipo_ingreso_id')
            ->select(
                'ingresos.*',
                'clientes.razon_social as cliente',
                'tipos_ingreso.nombre as tipo',
            )
            ->orderByDesc('ingresos.fecha')
            ->get()
            ->map(fn ($ingreso) => [
            'id' => $ingreso->id,
            'obraId' => $ingreso->obra_id,
            'clienteId' => (int) $ingreso->cliente_id,
            'cliente' => $ingreso->cliente,
            'tipoIngresoId' => (int) $ingreso->tipo_ingreso_id,
            'tipo' => $ingreso->tipo,
            'monto' => (float) $ingreso->monto,
            'fecha' => $ingreso->fecha,
            'estado' => $ingreso->estado,
        ]));
    }

    public function registrarIngreso(Request $request): JsonResponse
    {
        $datos = $this->validarDatosIngreso($request);

        DB::transaction(function () use ($datos): void {
            DB::table('ingresos')->insert([
                'obra_id' => $datos['obraId'],
                'cliente_id' => $datos['clienteId'],
                'tipo_ingreso_id' => $datos['tipoIngresoId'],
                'monto' => $datos['monto'],
                'fecha' => $datos['fecha'],
                'estado' => $datos['estado'],
                'created_at' => now(),
                'updated_at' => now(),
            ]);
            DB::table('obras')->where('id', $datos['obraId'])->increment('ingresos_recibidos', $datos['monto']);
        });

        return $this->ok(null, 'Ingreso registrado correctamente.', 201);
    }

    public function actualizarIngreso(Request $request, int $id): JsonResponse
    {
        $ingreso = DB::table('ingresos')->where('id', $id)->first();
        if (! $ingreso) {
            return $this->error('Ingreso no encontrado.', 404);
        }

        if (Str::lower($ingreso->estado) === 'pagado') {
            return $this->error(
                'El ingreso ya fue pagado y no puede modificarse. Registra un movimiento de correccion para conservar el historial.',
                422,
            );
        }

        $datos = $this->validarDatosIngreso($request);

        DB::transaction(function () use ($datos, $ingreso, $id): void {
            DB::table('obras')->where('id', $ingreso->obra_id)->decrement('ingresos_recibidos', $ingreso->monto);
            DB::table('ingresos')->where('id', $id)->update([
                'obra_id' => $datos['obraId'],
                'cliente_id' => $datos['clienteId'],
                'tipo_ingreso_id' => $datos['tipoIngresoId'],
                'monto' => $datos['monto'],
                'fecha' => $datos['fecha'],
                'estado' => $datos['estado'],
                'updated_at' => now(),
            ]);
            DB::table('obras')->where('id', $datos['obraId'])->increment('ingresos_recibidos', $datos['monto']);
        });

        return $this->ok(null, 'Ingreso actualizado correctamente.');
    }

    public function actualizarEstadoIngreso(Request $request, int $id): JsonResponse
    {
        $ingreso = DB::table('ingresos')->where('id', $id)->first();
        if (! $ingreso) {
            return $this->error('Ingreso no encontrado.', 404);
        }

        $datos = $request->validate([
            'estado' => ['required', Rule::in(['pendiente', 'pagado'])],
        ]);

        if (Str::lower($ingreso->estado) === 'pagado' && $datos['estado'] !== 'pagado') {
            return $this->error(
                'Un ingreso pagado forma parte del historial y no puede volver a Pendiente.',
                422,
            );
        }

        DB::table('ingresos')->where('id', $id)->update([
            'estado' => $datos['estado'],
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Estado del ingreso actualizado correctamente.');
    }

    public function eliminarIngreso(int $id): JsonResponse
    {
        $ingreso = DB::table('ingresos')->where('id', $id)->first();
        if (! $ingreso) {
            return $this->error('Ingreso no encontrado.', 404);
        }

        if (Str::lower($ingreso->estado) === 'pagado') {
            return $this->error(
                'El ingreso esta pagado y no puede eliminarse porque forma parte del historial financiero.',
                409,
            );
        }

        DB::transaction(function () use ($ingreso, $id): void {
            DB::table('ingresos')->where('id', $id)->delete();
            DB::table('obras')->where('id', $ingreso->obra_id)->decrement('ingresos_recibidos', $ingreso->monto);
        });

        return $this->ok(null, 'Ingreso eliminado correctamente.');
    }

    public function maquinarias(): JsonResponse
    {
        return $this->ok(DB::table('maquinarias')->orderBy('codigo')->get()->map(fn ($maquinaria) => [
            'id' => $maquinaria->id,
            'codigo' => $maquinaria->codigo,
            'nombre' => $maquinaria->nombre,
            'tipo' => $maquinaria->tipo,
            'propiedad' => $maquinaria->propiedad,
            'obraId' => $maquinaria->obra_id,
            'responsable' => $maquinaria->responsable,
            'estado' => $maquinaria->estado,
            'horasUso' => (int) $maquinaria->horas_uso,
            'mantenimiento' => $maquinaria->fecha_mantenimiento,
        ]));
    }

    public function alertas(): JsonResponse
    {
        return $this->ok(DB::table('alertas_sistema')->orderByDesc('nueva')->orderBy('id')->get()->map(fn ($alerta) => [
            'tipo' => $alerta->tipo,
            'texto' => $alerta->texto,
            'tiempo' => $alerta->tiempo,
        ]));
    }

    public function graficoIngresosGastos(): JsonResponse
    {
        return $this->ok(DB::table('series_ingresos_gastos')->orderBy('orden')->get()->map(fn ($punto) => [
            'etiqueta' => $punto->etiqueta,
            'valorA' => (float) $punto->ingresos,
            'valorB' => (float) $punto->gastos,
        ]));
    }

    private function ok(mixed $datos, string $mensaje = 'Operacion correcta.', int $estado = 200): JsonResponse
    {
        return response()->json([
            'exito' => true,
            'mensaje' => $mensaje,
            'datos' => $datos,
            'errores' => null,
        ], $estado);
    }

    private function error(string $mensaje, int $estado): JsonResponse
    {
        return response()->json([
            'exito' => false,
            'mensaje' => $mensaje,
            'datos' => null,
            'errores' => [$mensaje],
        ], $estado);
    }

    private function validarCliente(Request $request, ?int $id = null): array
    {
        $datos = $request->validate([
            'nombres' => ['required', 'string', 'max:100'],
            'apellidos' => ['required', 'string', 'max:120'],
            'telefono' => ['required', 'string', 'max:20'],
            'direccion' => ['nullable', 'string', 'max:240'],
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);

        $datos['nombreCompleto'] = trim($datos['nombres'].' '.$datos['apellidos']);
        $consulta = DB::table('clientes')->where('razon_social', $datos['nombreCompleto']);
        if ($id !== null) {
            $consulta->where('id', '<>', $id);
        }
        if ($consulta->exists()) {
            throw \Illuminate\Validation\ValidationException::withMessages([
                'nombres' => ['Ya existe un cliente con estos nombres y apellidos.'],
            ]);
        }

        return $datos;
    }

    private function codigoCargo(string $nombre): string
    {
        $codigo = Str::slug($nombre, '_');

        return $codigo !== '' ? $codigo : 'cargo_'.Str::lower(Str::random(6));
    }

    private function calcularPlanillaDesdeRequest(Request $request, ?int $planillaIgnoradaId = null): array|JsonResponse
    {
        $datos = $request->validate([
            'obraId' => ['required', 'exists:obras,id'],
            'fechaInicio' => ['required', 'date'],
            'fechaFin' => ['required', 'date', 'after_or_equal:fechaInicio'],
            'detalles' => ['required', 'array', 'min:1'],
            'detalles.*.trabajadorId' => ['required', 'distinct', 'exists:trabajadores,id'],
            'detalles.*.diasTrabajados' => ['required', 'numeric', 'min:0', 'max:8'],
            'detalles.*.horasExtras' => ['nullable', 'numeric', 'min:0', 'max:72'],
        ]);

        $inicio = Carbon::parse($datos['fechaInicio'])->startOfDay();
        $fin = Carbon::parse($datos['fechaFin'])->startOfDay();
        $diasPeriodo = $inicio->diffInDays($fin) + 1;
        if ($diasPeriodo > 8) {
            return $this->error('Una planilla semanal no puede abarcar mas de 8 dias.', 422);
        }
        $planillaEnConflicto = DB::table('planillas')
            ->where('obra_id', $datos['obraId'])
            ->whereDate('fecha_inicio', '<=', $fin->toDateString())
            ->whereDate('fecha_fin', '>=', $inicio->toDateString())
            ->when($planillaIgnoradaId, fn ($consulta) => $consulta->where('id', '<>', $planillaIgnoradaId))
            ->orderBy('fecha_inicio')
            ->first(['periodo']);

        if ($planillaEnConflicto) {
            return $this->error(
                "El rango seleccionado ya fue utilizado en la planilla {$planillaEnConflicto->periodo}. Selecciona otras fechas.",
                422,
            );
        }

        foreach ($datos['detalles'] as $detalle) {
            if ((float) $detalle['diasTrabajados'] <= 0 && (float) ($detalle['horasExtras'] ?? 0) <= 0) {
                return $this->error('Cada trabajador incluido debe tener dias trabajados u horas extras.', 422);
            }
            if ((float) $detalle['diasTrabajados'] > $diasPeriodo) {
                return $this->error(
                    "Los dias trabajados no pueden superar los {$diasPeriodo} dias del periodo seleccionado.",
                    422,
                );
            }
        }

        $trabajadorIds = collect($datos['detalles'])
            ->pluck('trabajadorId')
            ->map(fn ($trabajadorId) => (int) $trabajadorId)
            ->values();
        $trabajadoresAsignados = DB::table('obra_trabajador')
            ->where('obra_id', $datos['obraId'])
            ->whereIn('trabajador_id', $trabajadorIds)
            ->pluck('trabajador_id')
            ->map(fn ($trabajadorId) => (int) $trabajadorId);
        $trabajadoresNoAsignados = $trabajadorIds->diff($trabajadoresAsignados);

        if ($trabajadoresNoAsignados->isNotEmpty()) {
            $nombres = DB::table('trabajadores')
                ->whereIn('id', $trabajadoresNoAsignados)
                ->get(['nombres', 'apellidos'])
                ->map(fn ($trabajador) => trim($trabajador->nombres.' '.$trabajador->apellidos))
                ->join(', ');

            return $this->error(
                "Solo puedes incluir trabajadores asignados a la obra. Revisa: {$nombres}.",
                422,
            );
        }

        $trabajadores = DB::table('trabajadores')
            ->whereIn('id', $trabajadorIds)
            ->where('estado', 'activo')
            ->get()
            ->keyBy('id');

        if ($trabajadores->count() !== count($datos['detalles'])) {
            return $this->error('Solo se pueden incluir trabajadores activos en la planilla.', 422);
        }

        $conflictoJornadas = $this->validarJornadasTrabajadores(
            $datos['detalles'],
            $inicio,
            $fin,
            $planillaIgnoradaId,
        );
        if ($conflictoJornadas) {
            return $conflictoJornadas;
        }

        $total = 0;
        $detalles = [];

        foreach ($datos['detalles'] as $detalle) {
            $trabajador = $trabajadores[(int) $detalle['trabajadorId']];
            $diasTrabajados = (float) $detalle['diasTrabajados'];
            $horasExtras = (float) ($detalle['horasExtras'] ?? 0);
            $pagoHorasExtras = round((((float) $trabajador->sueldo) / 6 / 8) * $horasExtras, 2);
            $subtotal = round(((((float) $trabajador->sueldo) / 6) * $diasTrabajados) + $pagoHorasExtras, 2);
            $total += $subtotal;
            $detalles[] = [
                'trabajador_id' => $trabajador->id,
                'dias_trabajados' => $diasTrabajados,
                'horas_extras' => $horasExtras,
                'sueldo_base' => $trabajador->sueldo,
                'pago_horas_extras' => $pagoHorasExtras,
                'subtotal' => $subtotal,
            ];
        }

        return [
            'datos' => $datos,
            'inicio' => $inicio,
            'fin' => $fin,
            'periodo' => $this->periodoPlanilla($inicio, $fin, $this->numeroSemanaPlanillaObra((int) $datos['obraId'], $inicio)),
            'total' => $total,
            'detalles' => $detalles,
        ];
    }

    private function validarJornadasTrabajadores(
        array $detalles,
        Carbon $inicio,
        Carbon $fin,
        ?int $planillaIgnoradaId,
    ): ?JsonResponse {
        foreach ($detalles as $detalle) {
            $diasSolicitados = (float) $detalle['diasTrabajados'];
            if ($diasSolicitados <= 0) {
                continue;
            }

            $jornadasExistentes = DB::table('planilla_detalles')
                ->join('planillas', 'planillas.id', '=', 'planilla_detalles.planilla_id')
                ->where('planilla_detalles.trabajador_id', $detalle['trabajadorId'])
                ->whereDate('planillas.fecha_inicio', '<=', $fin->toDateString())
                ->whereDate('planillas.fecha_fin', '>=', $inicio->toDateString())
                ->when(
                    $planillaIgnoradaId,
                    fn ($consulta) => $consulta->where('planillas.id', '<>', $planillaIgnoradaId),
                )
                ->get([
                    'planillas.fecha_inicio',
                    'planillas.fecha_fin',
                    'planilla_detalles.dias_trabajados',
                ]);

            if ($jornadasExistentes->isEmpty()) {
                continue;
            }

            $inicioConjunto = $jornadasExistentes
                ->map(fn ($jornada) => Carbon::parse($jornada->fecha_inicio)->startOfDay())
                ->push($inicio)
                ->sortBy(fn (Carbon $fecha) => $fecha->getTimestamp())
                ->first();
            $finConjunto = $jornadasExistentes
                ->map(fn ($jornada) => Carbon::parse($jornada->fecha_fin)->startOfDay())
                ->push($fin)
                ->sortByDesc(fn (Carbon $fecha) => $fecha->getTimestamp())
                ->first();
            $diasDisponibles = $inicioConjunto->diffInDays($finConjunto) + 1;
            $diasYaAsignados = (float) $jornadasExistentes->sum('dias_trabajados');
            $diasTotales = $diasYaAsignados + $diasSolicitados;

            if ($diasTotales <= $diasDisponibles) {
                continue;
            }

            $trabajador = DB::table('trabajadores')
                ->where('id', $detalle['trabajadorId'])
                ->first(['nombres', 'apellidos']);
            $nombre = $trabajador
                ? trim($trabajador->nombres.' '.$trabajador->apellidos)
                : 'El trabajador seleccionado';

            return $this->error(
                "{$nombre} ya tiene {$diasYaAsignados} dias asignados en otras obras dentro de un periodo coincidente. "
                ."Solo dispone de {$diasDisponibles} dias entre "
                .$inicioConjunto->format('d/m/Y').' y '.$finConjunto->format('d/m/Y').'.',
                422,
            );
        }

        return null;
    }

    private function validarDatosIngreso(Request $request): array
    {
        $datos = $request->validate([
            'obraId' => ['required', 'integer', 'exists:obras,id'],
            'clienteId' => ['required', 'integer', 'exists:clientes,id'],
            'tipoIngresoId' => ['required', 'integer', 'exists:tipos_ingreso,id'],
            'monto' => ['required', 'numeric', 'min:0'],
            'fecha' => ['required', 'date'],
            'estado' => ['required', Rule::in(['pendiente', 'pagado'])],
        ]);

        $clienteAsociado = DB::table('obra_cliente')
            ->where('obra_id', $datos['obraId'])
            ->where('cliente_id', $datos['clienteId'])
            ->exists();

        if (! $clienteAsociado) {
            throw ValidationException::withMessages([
                'clienteId' => ['El cliente seleccionado no esta asociado a la obra.'],
            ]);
        }

        return $datos;
    }

    private function totalesFinancierosObras(): array
    {
        return [
            'ingresos' => DB::table('ingresos')
                ->select('obra_id', DB::raw('COALESCE(SUM(monto), 0) as total'))
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
            'gastos' => DB::table('gastos')
                ->select('obra_id', DB::raw('COALESCE(SUM(monto), 0) as total'))
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
            'planillas' => DB::table('planillas')
                ->select('obra_id', DB::raw('COALESCE(SUM(total), 0) as total'))
                ->groupBy('obra_id')
                ->pluck('total', 'obra_id'),
        ];
    }

    private function totalObra($totales, int $obraId): float
    {
        return (float) ($totales[$obraId] ?? 0);
    }

    private function sincronizarPeriodosPlanillasObra(int $obraId): void
    {
        $planillas = DB::table('planillas')
            ->where('obra_id', $obraId)
            ->orderBy('fecha_inicio')
            ->orderBy('id')
            ->get(['id', 'fecha_inicio', 'fecha_fin']);

        if ($planillas->isEmpty()) {
            return;
        }

        $fechaBase = Carbon::parse($planillas->first()->fecha_inicio)->startOfDay();

        $planillas->each(function ($planilla) use ($fechaBase): void {
            $inicio = Carbon::parse($planilla->fecha_inicio)->startOfDay();
            $fin = Carbon::parse($planilla->fecha_fin)->startOfDay();

            DB::table('planillas')->where('id', $planilla->id)->update([
                'periodo' => $this->periodoPlanilla(
                    $inicio,
                    $fin,
                    $this->numeroSemanaDesdeInicio($fechaBase, $inicio),
                ),
                'updated_at' => now(),
            ]);
        });
    }

    private function numeroSemanaPlanillaObra(int $obraId, Carbon $inicio): int
    {
        $primerInicio = DB::table('planillas')
            ->where('obra_id', $obraId)
            ->min('fecha_inicio');

        if (! $primerInicio) {
            return 1;
        }

        $fechaBase = Carbon::parse($primerInicio)->startOfDay();
        if ($inicio->lessThan($fechaBase)) {
            $fechaBase = $inicio->copy()->startOfDay();
        }

        return $this->numeroSemanaDesdeInicio($fechaBase, $inicio);
    }

    private function numeroSemanaDesdeInicio(Carbon $fechaBase, Carbon $inicio): int
    {
        $diasTranscurridos = max(0, $fechaBase->diffInDays($inicio, false));

        return (int) floor($diasTranscurridos / 7) + 1;
    }

    private function periodoPlanilla(Carbon $inicio, Carbon $fin, int $numeroSemana): string
    {
        $meses = [
            1 => 'Ene',
            2 => 'Feb',
            3 => 'Mar',
            4 => 'Abr',
            5 => 'May',
            6 => 'Jun',
            7 => 'Jul',
            8 => 'Ago',
            9 => 'Sep',
            10 => 'Oct',
            11 => 'Nov',
            12 => 'Dic',
        ];

        $mes = $meses[(int) $fin->format('n')];

        return 'Semana '.$numeroSemana.' - '.$inicio->format('d').'-'.$fin->format('d').' '.$mes.' '.$fin->format('Y');
    }

    private function estadoPlanilla(string $estado): string
    {
        return in_array(Str::lower($estado), ['pagada', 'pagado', 'aprobada', 'aprobado'], true) ? 'Pagada' : 'Pendiente';
    }
}

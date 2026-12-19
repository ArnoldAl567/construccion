<?php

namespace App\Http\Controllers\Api;

use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class CatalogoController extends ApiController
{
    public function cargos(): JsonResponse
    {
        $cargos = DB::table('cargos')->whereNull('archived_at')->orderBy('nombre')->get()->map(fn ($cargo) => [
            'id' => $cargo->id,
            'codigo' => $cargo->codigo,
            'nombre' => $cargo->nombre,
            'sueldo' => (float) $cargo->sueldo,
            'estado' => $cargo->estado,
        ]);

        return $this->ok($cargos);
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
            ...$datos,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Cargo registrado correctamente.', 201);
    }

    public function actualizarCargo(Request $request, int $id): JsonResponse
    {
        if (! DB::table('cargos')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Cargo no encontrado.', 404);
        }
        $datos = $request->validate([
            'nombre' => ['required', 'string', 'max:90', Rule::unique('cargos', 'nombre')->ignore($id)],
            'sueldo' => ['required', 'numeric', 'min:0'],
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);
        $codigo = $this->codigoCargo($datos['nombre']);
        if (DB::table('cargos')->where('codigo', $codigo)->where('id', '<>', $id)->exists()) {
            return $this->error('Ya existe un cargo con ese nombre.', 422);
        }
        DB::transaction(function () use ($id, $datos, $codigo): void {
            DB::table('cargos')->where('id', $id)->update([
                'codigo' => $codigo,
                ...$datos,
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
        if (! DB::table('cargos')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Cargo no encontrado.', 404);
        }
        if (DB::table('trabajadores')->where('cargo_id', $id)->whereNull('archived_at')->where('estado', 'activo')->exists()) {
            return $this->error('No puedes archivar un cargo asignado a trabajadores activos. Reasignalos o pasalos a Inactivo primero.', 422);
        }
        DB::table('cargos')->where('id', $id)->update([
            'estado' => 'inactivo',
            'archived_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Cargo archivado correctamente. Las asignaciones historicas se conservan.');
    }

    public function clientes(): JsonResponse
    {
        $clientes = DB::table('clientes')->whereNull('archived_at')->orderBy('apellidos')->orderBy('nombres')->get()->map(fn ($cliente) => [
            'id' => $cliente->id,
            'nombres' => $cliente->nombres ?? '',
            'apellidos' => $cliente->apellidos ?? '',
            'telefono' => $cliente->telefono ?? '',
            'direccion' => $cliente->direccion ?? '',
            'estado' => $cliente->estado,
        ]);

        return $this->ok($clientes);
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
        if (! DB::table('clientes')->where('id', $id)->whereNull('archived_at')->exists()) {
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
        if (! DB::table('clientes')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Cliente no encontrado.', 404);
        }
        $obraActiva = DB::table('obra_cliente')
            ->join('obras', 'obras.id', '=', 'obra_cliente.obra_id')
            ->where('obra_cliente.cliente_id', $id)
            ->whereNull('obras.archived_at')
            ->where('obras.estado', 'en_ejecucion')
            ->exists();
        $ingresoPendiente = DB::table('ingresos')
            ->where('cliente_id', $id)
            ->whereRaw('LOWER(estado) = ?', ['pendiente'])
            ->exists();
        if ($obraActiva || $ingresoPendiente) {
            return $this->error('No puedes archivar un cliente vinculado a una obra activa o a un ingreso pendiente.', 422);
        }
        DB::table('clientes')->where('id', $id)->update([
            'estado' => 'inactivo',
            'archived_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Cliente archivado correctamente. Sus obras e ingresos se conservan.');
    }

    public function categoriasGasto(): JsonResponse
    {
        return $this->ok(DB::table('categorias_gasto')->whereNull('archived_at')->orderBy('nombre')->get());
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
        if (! DB::table('categorias_gasto')->where('id', $id)->whereNull('archived_at')->exists()) {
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
        if (! DB::table('categorias_gasto')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Categoria de gasto no encontrada.', 404);
        }
        if (DB::table('gastos')->where('categoria_gasto_id', $id)->whereRaw('LOWER(estado) = ?', ['pendiente'])->exists()) {
            return $this->error('No puedes archivar una categoria que tiene gastos pendientes.', 422);
        }
        DB::table('categorias_gasto')->where('id', $id)->update([
            'estado' => 'inactivo',
            'archived_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Categoria de gasto archivada correctamente. El historial se conserva.');
    }

    public function tiposIngreso(): JsonResponse
    {
        return $this->ok(DB::table('tipos_ingreso')->whereNull('archived_at')->orderBy('nombre')->get());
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
        if (! DB::table('tipos_ingreso')->where('id', $id)->whereNull('archived_at')->exists()) {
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
        if (! DB::table('tipos_ingreso')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Tipo de ingreso no encontrado.', 404);
        }
        if (DB::table('ingresos')->where('tipo_ingreso_id', $id)->whereRaw('LOWER(estado) = ?', ['pendiente'])->exists()) {
            return $this->error('No puedes archivar un tipo que tiene ingresos pendientes.', 422);
        }
        DB::table('tipos_ingreso')->where('id', $id)->update([
            'estado' => 'inactivo',
            'archived_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Tipo de ingreso archivado correctamente. El historial se conserva.');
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
            throw ValidationException::withMessages([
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
}

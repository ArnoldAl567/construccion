<?php

namespace App\Http\Controllers\Api;

use Illuminate\Database\Query\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;

class TrabajadorController extends ApiController
{
    public function index(Request $request): JsonResponse
    {
        $consulta = DB::table('trabajadores')
            ->join('cargos', 'cargos.id', '=', 'trabajadores.cargo_id')
            ->leftJoin('planilla_detalles', 'planilla_detalles.trabajador_id', '=', 'trabajadores.id')
            ->whereNull('trabajadores.archived_at')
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
            );

        $this->aplicarFiltros($consulta, $request);
        $orden = $request->string('orden', 'apariciones')->toString();
        match ($orden) {
            'nombres' => $consulta->orderBy('trabajadores.nombres')->orderBy('trabajadores.apellidos'),
            'apellidos' => $consulta->orderBy('trabajadores.apellidos')->orderBy('trabajadores.nombres'),
            default => $consulta->orderByDesc('apariciones_planillas')->orderBy('trabajadores.apellidos')->orderBy('trabajadores.nombres'),
        };

        if ($request->boolean('paginar')) {
            $porPagina = min(100, max(1, $request->integer('porPagina', 10)));
            $pagina = $consulta->paginate($porPagina);

            return $this->ok([
                'items' => collect($pagina->items())->map(fn ($trabajador) => $this->presentar($trabajador)),
                'pagina' => $pagina->currentPage(),
                'porPagina' => $pagina->perPage(),
                'total' => $pagina->total(),
                'ultimaPagina' => $pagina->lastPage(),
            ]);
        }

        $trabajadores = $consulta->get()->map(fn ($trabajador) => $this->presentar($trabajador));

        return $this->ok($trabajadores);
    }

    public function store(Request $request): JsonResponse
    {
        $datos = $this->validar($request);
        $cargo = DB::table('cargos')->where('id', $datos['cargoId'])->first();
        DB::table('trabajadores')->insert($this->datosPersistencia($datos, (float) $cargo->sueldo, true));

        return $this->ok(null, 'Trabajador registrado correctamente.', 201);
    }

    public function update(Request $request, int $id): JsonResponse
    {
        if (! DB::table('trabajadores')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Trabajador no encontrado.', 404);
        }
        $datos = $this->validar($request, $id);
        $cargo = DB::table('cargos')->where('id', $datos['cargoId'])->first();
        DB::table('trabajadores')->where('id', $id)->update($this->datosPersistencia($datos, (float) $cargo->sueldo));

        return $this->ok(null, 'Trabajador actualizado correctamente.');
    }

    public function actualizarEstado(Request $request, int $id): JsonResponse
    {
        if (! DB::table('trabajadores')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Trabajador no encontrado.', 404);
        }
        $datos = $request->validate(['estado' => ['required', Rule::in(['activo', 'inactivo'])]]);
        DB::table('trabajadores')->where('id', $id)->update(['estado' => $datos['estado'], 'updated_at' => now()]);

        return $this->ok(null, 'Estado actualizado correctamente.');
    }

    public function destroy(int $id): JsonResponse
    {
        if (! DB::table('trabajadores')->where('id', $id)->whereNull('archived_at')->exists()) {
            return $this->error('Trabajador no encontrado.', 404);
        }
        DB::table('trabajadores')->where('id', $id)->update([
            'estado' => 'inactivo',
            'archived_at' => now(),
            'updated_at' => now(),
        ]);

        return $this->ok(null, 'Trabajador archivado correctamente. Su historial se conserva.');
    }

    private function aplicarFiltros(Builder $consulta, Request $request): void
    {
        $busqueda = trim($request->string('busqueda', $request->string('buscar')->toString())->toString());
        if ($busqueda !== '') {
            $consulta->where(function (Builder $query) use ($busqueda): void {
                $termino = '%'.mb_strtolower($busqueda).'%';
                $query->whereRaw('LOWER(trabajadores.nombres) LIKE ?', [$termino])
                    ->orWhereRaw('LOWER(trabajadores.apellidos) LIKE ?', [$termino])
                    ->orWhereRaw('LOWER(trabajadores.dni) LIKE ?', [$termino]);
            });
        }
        if ($request->filled('cargoId')) {
            $consulta->where('trabajadores.cargo_id', $request->integer('cargoId'));
        }
        if ($request->filled('estado')) {
            $consulta->where('trabajadores.estado', $request->string('estado')->toString());
        }
    }

    private function validar(Request $request, ?int $id = null): array
    {
        return $request->validate([
            'nombres' => ['required', 'string', 'max:90'],
            'apellidos' => ['required', 'string', 'max:120'],
            'dni' => ['required', 'digits:8', Rule::unique('trabajadores', 'dni')->ignore($id)],
            'cargoId' => [
                'required',
                'integer',
                Rule::exists('cargos', 'id')->whereNull('archived_at'),
            ],
            'estado' => ['required', Rule::in(['activo', 'inactivo'])],
        ]);
    }

    private function datosPersistencia(array $datos, float $sueldo, bool $nuevo = false): array
    {
        return [
            'nombres' => $datos['nombres'],
            'apellidos' => $datos['apellidos'],
            'dni' => $datos['dni'],
            'cargo_id' => $datos['cargoId'],
            'sueldo' => $sueldo,
            'estado' => $datos['estado'],
            ...($nuevo ? ['created_at' => now()] : []),
            'updated_at' => now(),
        ];
    }

    private function presentar(object $trabajador): array
    {
        return [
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
            'tieneHistorial' => (int) $trabajador->apariciones_planillas > 0,
        ];
    }
}

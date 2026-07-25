<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('trabajadores', function (Blueprint $table): void {
            $table->foreignId('cargo_id')->nullable()->after('dni');
        });
        Schema::table('gastos', function (Blueprint $table): void {
            $table->foreignId('categoria_gasto_id')->nullable()->after('obra_id');
        });
        Schema::table('ingresos', function (Blueprint $table): void {
            $table->foreignId('cliente_id')->nullable()->after('obra_id');
            $table->foreignId('tipo_ingreso_id')->nullable()->after('cliente_id');
        });

        $this->normalizarTrabajadores();
        $this->normalizarGastos();
        $this->normalizarIngresos();
        $this->verificarRelaciones();

        Schema::table('trabajadores', function (Blueprint $table): void {
            $table->unsignedBigInteger('cargo_id')->nullable(false)->change();
            $table->foreign('cargo_id')->references('id')->on('cargos')->restrictOnDelete();
            $table->dropColumn('cargo');
        });
        Schema::table('gastos', function (Blueprint $table): void {
            $table->unsignedBigInteger('categoria_gasto_id')->nullable(false)->change();
            $table->foreign('categoria_gasto_id')->references('id')->on('categorias_gasto')->restrictOnDelete();
            $table->dropColumn('categoria');
        });
        Schema::table('ingresos', function (Blueprint $table): void {
            $table->unsignedBigInteger('cliente_id')->nullable(false)->change();
            $table->unsignedBigInteger('tipo_ingreso_id')->nullable(false)->change();
            $table->foreign('cliente_id')->references('id')->on('clientes')->restrictOnDelete();
            $table->foreign('tipo_ingreso_id')->references('id')->on('tipos_ingreso')->restrictOnDelete();
            $table->dropColumn(['cliente', 'tipo']);
        });
    }

    public function down(): void
    {
        Schema::table('trabajadores', function (Blueprint $table): void {
            $table->string('cargo', 40)->nullable()->after('dni');
        });
        Schema::table('gastos', function (Blueprint $table): void {
            $table->string('categoria', 90)->nullable()->after('obra_id');
        });
        Schema::table('ingresos', function (Blueprint $table): void {
            $table->string('cliente', 180)->nullable()->after('obra_id');
            $table->string('tipo', 80)->nullable()->after('cliente');
        });

        DB::table('trabajadores')->orderBy('id')->each(function ($trabajador): void {
            $cargo = DB::table('cargos')->where('id', $trabajador->cargo_id)->value('codigo');
            DB::table('trabajadores')->where('id', $trabajador->id)->update(['cargo' => $cargo]);
        });
        DB::table('gastos')->orderBy('id')->each(function ($gasto): void {
            $categoria = DB::table('categorias_gasto')->where('id', $gasto->categoria_gasto_id)->value('nombre');
            DB::table('gastos')->where('id', $gasto->id)->update(['categoria' => $categoria]);
        });
        DB::table('ingresos')->orderBy('id')->each(function ($ingreso): void {
            $cliente = DB::table('clientes')->where('id', $ingreso->cliente_id)->value('razon_social');
            $tipo = DB::table('tipos_ingreso')->where('id', $ingreso->tipo_ingreso_id)->value('nombre');
            DB::table('ingresos')->where('id', $ingreso->id)->update([
                'cliente' => $cliente,
                'tipo' => $tipo,
            ]);
        });

        Schema::table('trabajadores', function (Blueprint $table): void {
            $table->string('cargo', 40)->nullable(false)->change();
            $table->dropForeign(['cargo_id']);
            $table->dropColumn('cargo_id');
        });
        Schema::table('gastos', function (Blueprint $table): void {
            $table->string('categoria', 90)->nullable(false)->change();
            $table->dropForeign(['categoria_gasto_id']);
            $table->dropColumn('categoria_gasto_id');
        });
        Schema::table('ingresos', function (Blueprint $table): void {
            $table->string('cliente', 180)->nullable(false)->change();
            $table->string('tipo', 80)->nullable(false)->change();
            $table->dropForeign(['cliente_id']);
            $table->dropForeign(['tipo_ingreso_id']);
            $table->dropColumn(['cliente_id', 'tipo_ingreso_id']);
        });
    }

    private function normalizarTrabajadores(): void
    {
        DB::table('trabajadores')
            ->select('id', 'cargo', 'sueldo')
            ->orderBy('id')
            ->each(function ($trabajador): void {
                $valor = trim((string) $trabajador->cargo);
                $clave = Str::lower($valor);
                $cargoId = DB::table('cargos')
                    ->whereRaw('LOWER(codigo) = ?', [$clave])
                    ->orWhereRaw('LOWER(nombre) = ?', [$clave])
                    ->orderBy('id')
                    ->value('id');

                if (! $cargoId) {
                    $codigoBase = Str::limit(Str::slug($valor, '_'), 34, '');
                    $codigoBase = $codigoBase !== '' ? $codigoBase : 'cargo';
                    $codigo = $codigoBase;
                    $sufijo = 1;
                    while (DB::table('cargos')->where('codigo', $codigo)->exists()) {
                        $codigo = Str::limit($codigoBase, 34, '').'_'.++$sufijo;
                    }

                    $cargoId = DB::table('cargos')->insertGetId([
                        'codigo' => $codigo,
                        'nombre' => Str::headline(str_replace('_', ' ', $valor)),
                        'sueldo' => (float) $trabajador->sueldo,
                        'estado' => 'activo',
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }

                DB::table('trabajadores')->where('id', $trabajador->id)->update(['cargo_id' => $cargoId]);
            });
    }

    private function normalizarGastos(): void
    {
        DB::table('gastos')
            ->select('id', 'categoria')
            ->orderBy('id')
            ->each(function ($gasto): void {
                $nombre = trim((string) $gasto->categoria);
                $categoriaId = DB::table('categorias_gasto')
                    ->whereRaw('LOWER(nombre) = ?', [Str::lower($nombre)])
                    ->orderBy('id')
                    ->value('id');

                if (! $categoriaId) {
                    $categoriaId = DB::table('categorias_gasto')->insertGetId([
                        'nombre' => $nombre,
                        'estado' => 'activo',
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }

                DB::table('gastos')->where('id', $gasto->id)->update(['categoria_gasto_id' => $categoriaId]);
            });
    }

    private function normalizarIngresos(): void
    {
        DB::table('ingresos')
            ->select('id', 'cliente', 'tipo')
            ->orderBy('id')
            ->each(function ($ingreso): void {
                $nombreCliente = trim((string) $ingreso->cliente);
                $clienteId = DB::table('clientes')
                    ->whereRaw('LOWER(razon_social) = ?', [Str::lower($nombreCliente)])
                    ->orderBy('id')
                    ->value('id');

                if (! $clienteId) {
                    $partes = preg_split('/\s+/', $nombreCliente, 2) ?: [];
                    $clienteId = DB::table('clientes')->insertGetId([
                        'razon_social' => $nombreCliente,
                        'nombres' => $partes[0] ?? $nombreCliente,
                        'apellidos' => $partes[1] ?? '',
                        'ruc' => null,
                        'contacto' => null,
                        'telefono' => '',
                        'email' => null,
                        'direccion' => null,
                        'estado' => 'activo',
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }

                $nombreTipo = trim((string) $ingreso->tipo);
                $tipoId = DB::table('tipos_ingreso')
                    ->whereRaw('LOWER(nombre) = ?', [Str::lower($nombreTipo)])
                    ->orderBy('id')
                    ->value('id');

                if (! $tipoId) {
                    $tipoId = DB::table('tipos_ingreso')->insertGetId([
                        'nombre' => $nombreTipo,
                        'estado' => 'activo',
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                }

                DB::table('ingresos')->where('id', $ingreso->id)->update([
                    'cliente_id' => $clienteId,
                    'tipo_ingreso_id' => $tipoId,
                ]);
            });
    }

    private function verificarRelaciones(): void
    {
        $faltantes = [
            'trabajadores.cargo_id' => DB::table('trabajadores')->whereNull('cargo_id')->count(),
            'gastos.categoria_gasto_id' => DB::table('gastos')->whereNull('categoria_gasto_id')->count(),
            'ingresos.cliente_id' => DB::table('ingresos')->whereNull('cliente_id')->count(),
            'ingresos.tipo_ingreso_id' => DB::table('ingresos')->whereNull('tipo_ingreso_id')->count(),
        ];

        $invalidas = array_filter($faltantes);
        if ($invalidas !== []) {
            throw new \RuntimeException('No se pudieron normalizar todas las relaciones: '.json_encode($invalidas));
        }
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('obra_cliente', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('obra_id')->constrained('obras')->cascadeOnDelete();
            $table->foreignId('cliente_id')->constrained('clientes')->restrictOnDelete();
            $table->timestamps();
            $table->unique(['obra_id', 'cliente_id']);
        });

        Schema::table('obras', function (Blueprint $table): void {
            $table->foreignId('cliente_principal_id')
                ->nullable()
                ->after('nombre')
                ->constrained('clientes')
                ->restrictOnDelete();
        });

        DB::transaction(function (): void {
            DB::table('obras')
                ->select('id', 'cliente_id')
                ->orderBy('id')
                ->each(function ($obra): void {
                    if (! $obra->cliente_id) {
                        return;
                    }

                    DB::table('obra_cliente')->insertOrIgnore([
                        'obra_id' => $obra->id,
                        'cliente_id' => $obra->cliente_id,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                    DB::table('obras')->where('id', $obra->id)->update([
                        'cliente_principal_id' => $obra->cliente_id,
                    ]);
                });

            DB::table('ingresos')
                ->select('obra_id', 'cliente_id')
                ->distinct()
                ->orderBy('obra_id')
                ->each(function ($ingreso): void {
                    DB::table('obra_cliente')->insertOrIgnore([
                        'obra_id' => $ingreso->obra_id,
                        'cliente_id' => $ingreso->cliente_id,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                });
        });

        Schema::table('obras', function (Blueprint $table): void {
            $table->dropForeign(['cliente_id']);
            $table->dropColumn('cliente_id');
        });
    }

    public function down(): void
    {
        Schema::table('obras', function (Blueprint $table): void {
            $table->foreignId('cliente_id')->nullable()->after('nombre');
        });

        DB::table('obras')
            ->select('id', 'cliente_principal_id')
            ->orderBy('id')
            ->each(function ($obra): void {
                $clienteId = $obra->cliente_principal_id
                    ?? DB::table('obra_cliente')
                        ->where('obra_id', $obra->id)
                        ->orderBy('id')
                        ->value('cliente_id');

                DB::table('obras')->where('id', $obra->id)->update([
                    'cliente_id' => $clienteId,
                ]);
            });

        Schema::table('obras', function (Blueprint $table): void {
            $table->foreign('cliente_id')->references('id')->on('clientes')->restrictOnDelete();
            $table->dropForeign(['cliente_principal_id']);
            $table->dropColumn('cliente_principal_id');
        });

        Schema::dropIfExists('obra_cliente');
    }
};

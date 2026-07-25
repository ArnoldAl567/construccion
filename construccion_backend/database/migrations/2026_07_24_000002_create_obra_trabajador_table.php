<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('obra_trabajador', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('obra_id')->constrained('obras')->cascadeOnDelete();
            $table->foreignId('trabajador_id')->constrained('trabajadores')->cascadeOnDelete();
            $table->timestamps();
            $table->unique(['obra_id', 'trabajador_id']);
        });

        DB::transaction(function (): void {
            DB::table('planilla_detalles')
                ->join('planillas', 'planillas.id', '=', 'planilla_detalles.planilla_id')
                ->select('planillas.obra_id', 'planilla_detalles.trabajador_id')
                ->distinct()
                ->orderBy('planillas.obra_id')
                ->each(function ($asignacion): void {
                    DB::table('obra_trabajador')->insertOrIgnore([
                        'obra_id' => $asignacion->obra_id,
                        'trabajador_id' => $asignacion->trabajador_id,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                });

            DB::table('asistencias')
                ->select('obra_id', 'trabajador_id')
                ->distinct()
                ->orderBy('obra_id')
                ->each(function ($asignacion): void {
                    DB::table('obra_trabajador')->insertOrIgnore([
                        'obra_id' => $asignacion->obra_id,
                        'trabajador_id' => $asignacion->trabajador_id,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                });
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('obra_trabajador');
    }
};

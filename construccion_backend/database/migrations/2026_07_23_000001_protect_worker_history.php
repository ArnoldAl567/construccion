<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('planilla_detalles', function (Blueprint $table): void {
            $table->dropForeign(['trabajador_id']);
            $table->foreign('trabajador_id')
                ->references('id')
                ->on('trabajadores')
                ->restrictOnDelete();
        });

        Schema::table('asistencias', function (Blueprint $table): void {
            $table->dropForeign(['trabajador_id']);
            $table->foreign('trabajador_id')
                ->references('id')
                ->on('trabajadores')
                ->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('planilla_detalles', function (Blueprint $table): void {
            $table->dropForeign(['trabajador_id']);
            $table->foreign('trabajador_id')
                ->references('id')
                ->on('trabajadores')
                ->cascadeOnDelete();
        });

        Schema::table('asistencias', function (Blueprint $table): void {
            $table->dropForeign(['trabajador_id']);
            $table->foreign('trabajador_id')
                ->references('id')
                ->on('trabajadores')
                ->cascadeOnDelete();
        });
    }
};

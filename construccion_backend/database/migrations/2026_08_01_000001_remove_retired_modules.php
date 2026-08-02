<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists('asistencias');
        Schema::dropIfExists('materiales');
        Schema::dropIfExists('maquinarias');
    }

    public function down(): void
    {
        Schema::create('asistencias', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('trabajador_id')->constrained('trabajadores')->cascadeOnDelete();
            $table->foreignId('obra_id')->constrained('obras')->cascadeOnDelete();
            $table->date('fecha');
            $table->time('hora_entrada')->nullable();
            $table->time('hora_salida')->nullable();
            $table->string('estado', 20);
            $table->decimal('horas_normales', 5, 2)->default(0);
            $table->decimal('horas_extras', 5, 2)->default(0);
            $table->string('observacion', 220)->nullable();
            $table->timestamps();
        });

        Schema::create('materiales', function (Blueprint $table): void {
            $table->id();
            $table->string('codigo', 30)->unique();
            $table->string('nombre', 160);
            $table->string('categoria', 90);
            $table->string('unidad_medida', 60);
            $table->decimal('stock_actual', 12, 2)->default(0);
            $table->decimal('stock_minimo', 12, 2)->default(0);
            $table->decimal('precio_promedio', 12, 2)->default(0);
            $table->string('almacen', 120);
            $table->timestamps();
        });

        Schema::create('maquinarias', function (Blueprint $table): void {
            $table->id();
            $table->string('codigo', 30)->unique();
            $table->string('nombre', 160);
            $table->string('tipo', 80);
            $table->string('propiedad', 60);
            $table->foreignId('obra_id')->nullable()->constrained('obras')->nullOnDelete();
            $table->string('responsable', 120);
            $table->string('estado', 30);
            $table->unsignedInteger('horas_uso')->default(0);
            $table->date('fecha_mantenimiento');
            $table->timestamps();
        });
    }
};

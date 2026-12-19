<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('calculos_obra', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('obra_id')->nullable()->constrained('obras')->restrictOnDelete();
            $table->foreignId('trabajo_adicional_id')->nullable()->constrained('trabajos_adicionales')->restrictOnDelete();
            $table->string('tipo', 40);
            $table->string('nombre', 180);
            $table->json('parametros');
            $table->json('resultados');
            $table->string('version_formula', 20);
            $table->decimal('costo_estimado', 14, 2)->default(0);
            $table->text('observacion')->nullable();
            $table->timestamp('archived_at')->nullable()->index();
            $table->timestamps();

            $table->index(['obra_id', 'tipo']);
        });

        Schema::create('calculo_materiales', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('calculo_obra_id')->constrained('calculos_obra')->cascadeOnDelete();
            $table->string('material', 120);
            $table->string('unidad', 20);
            $table->decimal('cantidad', 14, 3);
            $table->decimal('precio_unitario', 14, 2)->nullable();
            $table->decimal('costo_estimado', 14, 2)->default(0);
            $table->unsignedSmallInteger('orden')->default(0);
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('calculo_materiales');
        Schema::dropIfExists('calculos_obra');
    }
};

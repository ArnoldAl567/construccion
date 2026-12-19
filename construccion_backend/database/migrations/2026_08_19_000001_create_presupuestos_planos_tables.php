<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('analisis_planos', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('obra_id')->constrained('obras')->restrictOnDelete();
            $table->foreignId('creado_por_id')->nullable()->constrained('usuarios')->nullOnDelete();
            $table->string('nombre', 180);
            $table->string('archivo_nombre', 220);
            $table->string('mime_type', 80);
            $table->unsignedBigInteger('archivo_tamano');
            $table->binary('archivo_contenido');
            $table->string('escala', 30)->nullable();
            $table->decimal('medida_referencia_m', 10, 3)->nullable();
            $table->string('descripcion_referencia', 220)->nullable();
            $table->string('estado', 30)->default('procesando');
            $table->string('modelo_ia', 80)->nullable();
            $table->json('respuesta_ia')->nullable();
            $table->text('error_ia')->nullable();
            $table->unsignedInteger('version')->default(1);
            $table->timestamp('confirmado_at')->nullable();
            $table->timestamp('archived_at')->nullable()->index();
            $table->timestamps();

            $table->index(['obra_id', 'estado']);
        });

        Schema::create('metrados_plano', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('analisis_plano_id')->constrained('analisis_planos')->cascadeOnDelete();
            $table->string('tipo', 40);
            $table->string('nombre', 180);
            $table->decimal('largo_m', 12, 3)->nullable();
            $table->decimal('ancho_m', 12, 3)->nullable();
            $table->decimal('alto_m', 12, 3)->nullable();
            $table->decimal('cantidad', 12, 3)->default(1);
            $table->decimal('perimetro_m', 14, 3)->nullable();
            $table->decimal('area_m2', 14, 3)->nullable();
            $table->decimal('volumen_m3', 14, 3)->nullable();
            $table->decimal('confianza', 5, 2)->nullable();
            $table->string('fuente', 20)->default('ia');
            $table->boolean('incluido')->default(true);
            $table->text('observacion')->nullable();
            $table->json('geometria')->nullable();
            $table->unsignedSmallInteger('orden')->default(0);
            $table->timestamps();

            $table->index(['analisis_plano_id', 'incluido']);
        });

        Schema::create('presupuestos_planos', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('analisis_plano_id')->unique()->constrained('analisis_planos')->restrictOnDelete();
            $table->foreignId('obra_id')->constrained('obras')->restrictOnDelete();
            $table->unsignedInteger('version')->default(1);
            $table->string('estado', 20)->default('borrador');
            $table->decimal('costo_directo', 16, 2)->default(0);
            $table->decimal('gastos_generales_pct', 6, 2)->default(0);
            $table->decimal('gastos_generales', 16, 2)->default(0);
            $table->decimal('utilidad_pct', 6, 2)->default(0);
            $table->decimal('utilidad', 16, 2)->default(0);
            $table->decimal('igv_pct', 6, 2)->default(18);
            $table->decimal('igv', 16, 2)->default(0);
            $table->decimal('total', 16, 2)->default(0);
            $table->timestamp('confirmado_at')->nullable();
            $table->timestamps();
        });

        Schema::create('partidas_presupuesto_plano', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('presupuesto_plano_id')->constrained('presupuestos_planos')->cascadeOnDelete();
            $table->foreignId('metrado_plano_id')->nullable()->constrained('metrados_plano')->nullOnDelete();
            $table->string('codigo', 30);
            $table->string('categoria', 100);
            $table->string('descripcion', 240);
            $table->string('unidad', 20);
            $table->decimal('metrado', 16, 3);
            $table->decimal('precio_unitario', 16, 2)->default(0);
            $table->decimal('subtotal', 16, 2)->default(0);
            $table->text('observacion')->nullable();
            $table->unsignedSmallInteger('orden')->default(0);
            $table->timestamps();

            $table->index(['presupuesto_plano_id', 'orden']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('partidas_presupuesto_plano');
        Schema::dropIfExists('presupuestos_planos');
        Schema::dropIfExists('metrados_plano');
        Schema::dropIfExists('analisis_planos');
    }
};

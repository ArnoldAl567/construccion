<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('trabajos_adicionales', function (Blueprint $table): void {
            $table->id();
            $table->foreignId('obra_id')->constrained('obras')->restrictOnDelete();
            $table->foreignId('cliente_id')->constrained('clientes')->restrictOnDelete();
            $table->string('descripcion', 240);
            $table->decimal('monto', 14, 2);
            $table->date('fecha_solicitud');
            $table->date('fecha_aprobacion')->nullable();
            $table->string('estado', 20)->default('pendiente');
            $table->text('observacion')->nullable();
            $table->timestamp('archived_at')->nullable()->index();
            $table->timestamps();

            $table->index(['obra_id', 'estado']);
            $table->index(['cliente_id', 'estado']);
        });

        Schema::table('ingresos', function (Blueprint $table): void {
            $table->foreignId('trabajo_adicional_id')
                ->nullable()
                ->constrained('trabajos_adicionales')
                ->restrictOnDelete();
        });

        Schema::table('gastos', function (Blueprint $table): void {
            $table->foreignId('trabajo_adicional_id')
                ->nullable()
                ->constrained('trabajos_adicionales')
                ->restrictOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('ingresos', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('trabajo_adicional_id');
        });

        Schema::table('gastos', function (Blueprint $table): void {
            $table->dropConstrainedForeignId('trabajo_adicional_id');
        });

        Schema::dropIfExists('trabajos_adicionales');
    }
};

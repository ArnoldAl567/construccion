<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('ingresos', function (Blueprint $table): void {
            $table->string('observacion', 500)->nullable()->after('estado');
        });

        DB::table('tipos_ingreso')->insertOrIgnore([
            'nombre' => 'Pago semanal',
            'estado' => 'activo',
            'created_at' => now(),
            'updated_at' => now(),
        ]);
    }

    public function down(): void
    {
        Schema::table('ingresos', function (Blueprint $table): void {
            $table->dropColumn('observacion');
        });
    }
};

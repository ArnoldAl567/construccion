<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;

abstract class ApiController extends Controller
{
    protected function ok(mixed $datos, string $mensaje = 'Operacion correcta.', int $estado = 200): JsonResponse
    {
        return response()->json([
            'exito' => true,
            'mensaje' => $mensaje,
            'datos' => $datos,
            'errores' => null,
        ], $estado);
    }

    protected function error(string $mensaje, int $estado): JsonResponse
    {
        return response()->json([
            'exito' => false,
            'mensaje' => $mensaje,
            'datos' => null,
            'errores' => [$mensaje],
        ], $estado);
    }
}

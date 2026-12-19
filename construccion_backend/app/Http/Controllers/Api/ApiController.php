<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

abstract class ApiController extends Controller
{
    protected function listadoPaginado(object $pagina, iterable $items): array
    {
        return [
            'items' => collect($items)->values(),
            'pagina' => $pagina->currentPage(),
            'porPagina' => $pagina->perPage(),
            'total' => $pagina->total(),
            'ultimaPagina' => $pagina->lastPage(),
        ];
    }

    protected function porPagina(Request $request, int $predeterminado = 10): int
    {
        return min(100, max(1, $request->integer('porPagina', $predeterminado)));
    }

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

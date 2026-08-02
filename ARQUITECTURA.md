# Arquitectura del sistema de construccion

## Aplicaciones

- `construccion_frontend`: aplicacion Angular y experiencia de usuario.
- `construccion_backend`: API Laravel, reglas de negocio y acceso a PostgreSQL.
- PostgreSQL/Neon: fuente unica de datos. El frontend no genera registros de demostracion cuando la API falla.

## Frontend

La aplicacion se organiza por responsabilidad:

- `src/app/paginas`: pantallas y componentes de cada modulo.
- `src/app/nucleo/modelos`: contratos de datos compartidos con la API.
- `src/app/nucleo/servicios`: acceso HTTP, autenticacion, tema y exportaciones.
- `src/app/compartido`: utilidades visuales reutilizables, como iconos.

El `PanelComponent` es la estructura de navegacion y coordina los modales compartidos. Las vistas nuevas deben implementarse como componentes en `paginas/<modulo>` y no agregarse directamente a la plantilla del panel.

`DatosConstruccionService.cargarVista()` solicita solamente los recursos necesarios para la ruta actual. Si una solicitud falla, conserva el ultimo valor valido y muestra el error de conexion; nunca sustituye la respuesta por datos ficticios.

## Backend

Los endpoints estan separados por dominio:

- `ObraController`: obras, clientes y trabajadores asociados.
- `PlanillaController`: periodos semanales, jornadas, horas extra y estados.
- `TrabajadorController`: trabajadores, filtros, orden y proteccion del historial.
- `GastoController`: egresos y proteccion de movimientos pagados.
- `IngresoController`: cobros, clientes asociados y proteccion de movimientos pagados.
- `CatalogoController`: cargos, clientes, categorias de gasto y tipos de ingreso.
- `ReportesController`: dashboard, alertas y flujo financiero real.
- `AutenticacionController`: sesion, registro y usuarios.
- `ServicioFinanciero`: calculos comunes de ingresos, gastos y planillas por obra.

Las rutas publicas y protegidas se declaran en `routes/api.php`. Los controladores devuelven el formato comun definido por `ApiController`.

## Reglas de mantenimiento

1. Una pantalla no debe cargar todos los recursos del sistema.
2. Una operacion de escritura debe devolver un `Observable` al componente; el modal se cierra solo cuando la API confirma el cambio.
3. Los errores de validacion se muestran debajo del campo correspondiente.
4. Los registros con historial financiero u operativo se desactivan o finalizan; no se eliminan en cascada.
5. Trabajadores, gastos e ingresos deben guardar identificadores de sus catalogos, no nombres duplicados.
6. Los cambios de esquema se realizan con migraciones y nunca editando directamente la base de produccion.
7. Materiales, asistencia y maquinaria fueron retirados mediante una migracion controlada y no deben volver a consultarse desde el frontend.

## Paginacion y filtros

El endpoint `GET /api/v1/trabajadores` acepta:

- `buscar`
- `cargoId`
- `estado`
- `orden=apariciones|nombres|apellidos`
- `paginar=1`
- `pagina`
- `porPagina`

Las listas que superen un volumen pequeno deben seguir este mismo patron para ejecutar busqueda, orden y paginacion en PostgreSQL.

## Flujo de despliegue

1. Ejecutar pruebas de Laravel y comprobacion de tipos de Angular.
2. Publicar los cambios en GitHub.
3. Render despliega el backend y ejecuta las migraciones.
4. Vercel despliega el frontend con la URL publica de la API.
5. Los datos de Neon permanecen separados del codigo y no se borran durante un despliegue normal.

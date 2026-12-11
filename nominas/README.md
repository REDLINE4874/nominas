# Nóminas semanales (PWA)
Para proyectos Supabase existentes, ejecuta `database/migration_control_pagos.sql` en SQL Editor para habilitar el seguimiento individual de pagos.
1. Supabase: crea proyecto → SQL Editor → ejecuta `database/schema.sql`.
Asistencia compartida, historial y bajas: vuelve a ejecutar `database/migration_asistencia_nomina.sql` en SQL Editor.
Comentarios en cualquier celda de la tabla de asistencia: ejecuta `database/migration_comentarios_celda.sql` en SQL Editor.
Cada persona puede eliminar solo sus propios comentarios; eliminar un comentario raíz también elimina sus respuestas.
2. Pon URL y clave **anon** en `js/config.js` (nunca la service_role).
3. Las cuentas se autentican con Supabase Auth; la tabla `usuarios` vincula un nombre de usuario único con el ID de la cuenta en `auth.users`. Para el primer acceso, crea una cuenta en Authentication > Users y asígnale usuario con el SQL de abajo; después puedes crear cuentas desde la app. Todo usuario autenticado tiene permisos administrativos. Para registrar el perfil opcional:
   `insert into profiles(id,nombre,rol) values('<UUID_DEL_USUARIO>','Tu nombre','administrador');`
   Los usuarios no requieren perfil para iniciar sesión. Para permitir que una cuenta existente también inicie con usuario, asígnale uno vinculado a su correo:
   `insert into usuarios(id,usuario) select id,'miusuario' from auth.users where email='correo@ejemplo.com';`
   El tipo de empleado se asigna al agregarlo a Ejecutivos o Administrativos.
4. Local: `npx serve .` (o `python3 -m http.server`) y abre http://localhost:3000. Para PWA en móvil se requiere HTTPS.
5. Android: Chrome > menú > Instalar app. iPhone/iPad: abrir en **Safari** > Compartir > Agregar a pantalla de inicio.
En Asistencia, abre **Incidencias de ejecutivos** para justificar faltas y marcar como máximo un retardo por día. Solo se permiten retardos cuando la asistencia del día está registrada como **Asistió**; las faltas justificadas no se descuentan. La tabla muestra las fechas y señala el día actual; los descuentos se reflejan en el resumen semanal. Las incidencias se transfieren a nómina al registrar las ventas. La captura manual de faltas y retardos ya no está en Capturar nómina.
Cuando una persona se da de baja durante la semana en curso, sus días desde la fecha de baja se marcan automáticamente con **B** y quedan bloqueados; guarda la asistencia antes de registrar las ventas. Los días B no generan productividad ni comisión y reducen el sueldo base semanal en una sexta parte por día (semana laboral de lunes a sábado). Los bonos semanales se conservan completos.
Limitaciones: sin conexión solo carga la interfaz; no se guardan ni generan datos offline. En iOS las notificaciones push no están implementadas.

## Pruebas
- Cálculos: `node tests/calc.test.cjs`
- Base de datos (schema, migración, RLS, RPC y nómina con días B) en Postgres local WASM: `npm i @electric-sql/pglite` y `node tests/db.test.mjs`
- UI (jsdom, Supabase simulado): `npm i jsdom` y `node tests/ui.test.mjs`
- Login por usuario (jsdom): `node tests/login.test.mjs`

## Crear usuarios desde la app
Desde **Configuración** en el menú de la app puedes crear nuevos accesos. Desde la raíz del repositorio, despliega ambas funciones: `supabase functions deploy crear-usuario` y `supabase functions deploy iniciar-sesion-usuario --no-verify-jwt`. La segunda debe aceptar solicitudes sin sesión para permitir iniciar sesión; busca el correo y valida la contraseña solo en el servidor. La primera vincula cada nueva cuenta con el usuario único. Ambas usan la service_role solo en el servidor. Las cuentas existentes pueden seguir iniciando con correo mientras se les asigna un usuario.

## Proyectos ya instalados
Ejecuta `database/migration_usuarios_autenticados_administradores.sql` en Supabase SQL Editor para que los RPC y las políticas que consultan `is_admin()` apliquen la misma regla a todas las sesiones autenticadas.
Ejecuta también `database/migration_inicio_sesion_usuario.sql` para crear la tabla de nombres de usuario.
Para habilitar comentarios en cualquier celda de la tabla de Asistencia y el borrado de comentarios propios, ejecuta `database/migration_comentarios_celda.sql` en Supabase SQL Editor. Si ya ejecutaste una versión anterior, vuelve a ejecutar esta migración; conserva y convierte los comentarios existentes. Eliminar un comentario raíz elimina también sus respuestas.

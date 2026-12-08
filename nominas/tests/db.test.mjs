// Prueba schema.sql en PostgreSQL (PGlite) con auth simulado. Uso: node tests/db.test.mjs
import {PGlite} from '@electric-sql/pglite';import fs from 'fs';import assert from 'assert';
const db=new PGlite();const A='00000000-0000-0000-0000-00000000000a',O='00000000-0000-0000-0000-00000000000b';
await db.exec(`create schema auth;create table auth.users(id uuid primary key);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('app.uid',true),'')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select '{"email":"staff@example.test","user_metadata":{"full_name":"Personal"}}'::jsonb $$;
create role anon;create role authenticated;create role service_role;grant usage on schema auth to authenticated;`);
await db.exec(fs.readFileSync(new URL('../database/schema.sql',import.meta.url),'utf8'));
await db.exec(fs.readFileSync(new URL('../database/migration_asistencia_nomina.sql',import.meta.url),'utf8'));
await db.exec(fs.readFileSync(new URL('../database/migration_comentarios_celda.sql',import.meta.url),'utf8'));
assert.equal((await db.query(`select has_table_privilege('authenticated','public.asistencia_comentarios','DELETE') allowed`)).rows[0].allowed,true);console.log('ok permiso DELETE para comentarios');
await db.exec(`grant usage on schema public to authenticated;grant all on all tables in schema public to authenticated;grant execute on all functions in schema public to authenticated;
insert into auth.users values('${A}'),('${O}');insert into profiles(id,rol) values('${A}','administrador'),('${O}','operador');`);
const as=async(u,sql,p=[])=>{await db.exec(`set role authenticated;set app.uid='${u}'`);try{return await db.query(sql,p)}finally{await db.exec('reset role')}};
const fails=async(u,sql,re)=>{try{await as(u,sql);assert.fail('debía fallar: '+sql)}catch(e){assert.match(e.message,re,e.message)}};
let t=0;const ok=n=>console.log('ok',++t,n);
const commentRoot=(await as(O,`insert into asistencia_comentarios(semana_inicio,tipo,empleado_id,campo,dia,autor_nombre,contenido)
 values('2026-11-16','EJECUTIVO','00000000-0000-0000-0000-00000000000c','asistencia',0,'Operador','Revisar esta falta') returning id`)).rows[0].id;
assert.equal((await as(O,`select autor_nombre from asistencia_comentarios where id='${commentRoot}'`)).rows[0].autor_nombre,'Personal');ok('autor se obtiene del perfil autenticado');
assert.deepEqual((await as(O,`select fila_id,columna_id from asistencia_comentarios where id='${commentRoot}'`)).rows[0],{fila_id:'empleado:EJECUTIVO:00000000-0000-0000-0000-00000000000c',columna_id:'dia:0:asistencia'});ok('comentarios antiguos se traducen a claves genéricas');
await as(O,`insert into asistencia_comentarios(semana_inicio,tipo,empleado_id,campo,dia,autor_nombre,contenido,responde_a)
 values('2026-11-16','EJECUTIVO','00000000-0000-0000-0000-00000000000c','asistencia',0,'Operador','Ya fue revisada','${commentRoot}')`);
assert.equal((await as(O,`select * from asistencia_comentarios where responde_a='${commentRoot}'`)).rows.length,1);ok('comentarios y respuestas se guardan por celda');
const headerComment=(await as(O,`insert into asistencia_comentarios(semana_inicio,fila_id,columna_id,autor_nombre,contenido)
 values('2026-11-16','encabezado','nombre','Operador','Aclarar columna') returning id`)).rows[0].id;
assert.deepEqual((await as(O,`select tipo,empleado_id,campo,dia from asistencia_comentarios where id='${headerComment}'`)).rows[0],{tipo:null,empleado_id:null,campo:null,dia:null});ok('se pueden comentar encabezados sin datos de empleado');
const genericDailyComment=(await as(O,`insert into asistencia_comentarios(semana_inicio,fila_id,columna_id,autor_nombre,contenido)
 values('2026-11-16','empleado:EJECUTIVO:00000000-0000-0000-0000-00000000000e','dia:2:pre','Operador','Revisar preasignadas') returning id`)).rows[0].id;
assert.deepEqual((await as(O,`select tipo,empleado_id::text,campo,dia from asistencia_comentarios where id='${genericDailyComment}'`)).rows[0],{tipo:'EJECUTIVO',empleado_id:'00000000-0000-0000-0000-00000000000e',campo:'pre',dia:2});ok('claves nuevas mantienen compatibles los datos diarios existentes');
await fails(O,`insert into asistencia_comentarios(semana_inicio,fila_id,columna_id,autor_nombre,contenido,responde_a)
 values('2026-11-16','encabezado','rfc','Operador','Respuesta cruzada','${headerComment}')`,/misma celda/);ok('respuestas genéricas no pueden cambiar de celda');
await fails(O,`insert into asistencia_comentarios(semana_inicio,tipo,empleado_id,campo,dia,autor_id,autor_nombre,contenido)
 values('2026-11-16','EJECUTIVO','00000000-0000-0000-0000-00000000000c','asistencia',0,'${A}','Operador','Suplantar autor')`,/autor del comentario/);ok('comentarios validan la identidad de su autor');
await fails(O,`insert into asistencia_comentarios(semana_inicio,tipo,empleado_id,campo,dia,autor_nombre,contenido,responde_a)
 values('2026-11-16','EJECUTIVO','00000000-0000-0000-0000-00000000000c','au',0,'Operador','Respuesta cruzada','${commentRoot}')`,/misma celda/);ok('respuestas no pueden vincularse a otra celda');
const replyToDelete=(await as(O,`select id from asistencia_comentarios where responde_a='${commentRoot}'`)).rows[0].id;
const deniedDelete=await as(A,`delete from asistencia_comentarios where id='${commentRoot}' returning id`);
assert.equal(deniedDelete.rows.length,0);assert.equal((await as(O,`select id from asistencia_comentarios where id='${commentRoot}'`)).rows.length,1);ok('solo el autor puede eliminar sus comentarios');
assert.equal((await as(O,`delete from asistencia_comentarios where id='${replyToDelete}' returning id`)).rows.length,1);
assert.equal((await as(O,`select id from asistencia_comentarios where id='${commentRoot}'`)).rows.length,1);ok('se puede eliminar una respuesta sin borrar el comentario raíz');
const cascadeReply=(await as(O,`insert into asistencia_comentarios(semana_inicio,tipo,empleado_id,campo,dia,autor_nombre,contenido,responde_a)
 values('2026-11-16','EJECUTIVO','00000000-0000-0000-0000-00000000000c','asistencia',0,'Operador','Respuesta en cascada','${commentRoot}') returning id`)).rows[0].id;
assert.equal((await as(O,`delete from asistencia_comentarios where id='${commentRoot}' returning id`)).rows.length,1);
assert.equal((await as(O,`select id from asistencia_comentarios where id in ('${commentRoot}','${cascadeReply}')`)).rows.length,0);ok('eliminar el comentario raíz elimina su hilo');
await db.exec(`drop trigger asistencia_comentarios_validar_padre on asistencia_comentarios;
 alter table asistencia_comentarios alter column fila_id drop not null;
 alter table asistencia_comentarios alter column columna_id drop not null;`);
const legacyComment=(await as(O,`insert into asistencia_comentarios(semana_inicio,tipo,empleado_id,campo,dia,autor_nombre,contenido)
 values('2026-11-16','ADMIN','00000000-0000-0000-0000-00000000000d','au',1,'Operador','Comentario previo a la actualización') returning id`)).rows[0].id;
await db.exec(fs.readFileSync(new URL('../database/migration_comentarios_celda.sql',import.meta.url),'utf8'));
assert.deepEqual((await as(O,`select fila_id,columna_id from asistencia_comentarios where id='${legacyComment}'`)).rows[0],{fila_id:'empleado:ADMIN:00000000-0000-0000-0000-00000000000d',columna_id:'dia:1:au'});ok('la migración repetible conserva y convierte comentarios existentes');
await as(A,`insert into ejecutivos(nombre,esquema,horario) values('E1','BASE','9-3'),('E2','COMISIONISTA',null),('E3','BASE','9-4')`);
await as(A,`insert into administrativos(nombre) values('AD1')`);
assert.equal((await as(A,`select * from usuarios`)).rows.length,0);ok('usuarios no expone las cuentas enlazadas');
await fails(A,`insert into usuarios(id,usuario) values('${O}','otro.usuario')`,/row-level security/);ok('usuarios solo se administra desde el servidor');
await fails(O,`insert into ejecutivos(nombre,esquema,horario) values('X','BASE','9-3')`,/row-level security/);ok('operador no crea plantilla (RLS)');
const pid=(await as(O,`select get_periodo('2026-11-06') p`)).rows[0].p;assert.equal((await as(O,`select inicio::text i from periodos where id='${pid}'`)).rows[0].i,'2026-11-02');ok('periodo = lunes de la semana');
const ids=Object.fromEntries((await as(A,`select nombre,id from ejecutivos`)).rows.map(r=>[r.nombre,r.id]));const ad=(await as(A,`select id from administrativos`)).rows[0].id;
await fails(O,`insert into mov_ejecutivos(periodo_id,ejecutivo_id,ventas,bonos,faltas,retardos) values('${pid}','${ids.E1}',-1,0,0,0)`,/check/);ok('ventas negativas rechazadas');
await fails(A,`select generar_nomina('${pid}')`,/Faltan movimientos/);ok('exige movimientos de activos');
await as(O,`insert into mov_ejecutivos(periodo_id,ejecutivo_id,ventas,bonos,faltas,retardos) values('${pid}','${ids.E1}',6,100,1,2),('${pid}','${ids.E2}',5,100,1,1),('${pid}','${ids.E3}',0,0,0,0)`);
await fails(O,`insert into mov_ejecutivos(periodo_id,ejecutivo_id) values('${pid}','${ids.E1}')`,/duplicate|unique/);ok('movimiento duplicado rechazado');
await as(O,`insert into mov_administrativos(periodo_id,admin_id,ventas,salario_base) values('${pid}','${ad}',5,1500)`);
await fails(O,`select generar_nomina('${pid}')`,/Sin permisos/);ok('operador no genera nómina');
const n=(await as(A,`select generar_nomina('${pid}') n`)).rows[0].n;
const pago=Object.fromEntries((await as(A,`select nombre,pago_final::float p from nomina_detalle where nomina_id='${n}'`)).rows.map(r=>[r.nombre,r.p]));
assert.deepEqual(pago,{E1:2000,E2:1850,E3:1600,AD1:3500});ok('pagos: 2000, 1850, 1600, 3500');
await fails(A,`select generar_nomina('${pid}')`,/Ya existe/);ok('no duplica nómina del periodo');
await fails(O,`update mov_ejecutivos set ventas=9 where periodo_id='${pid}'`,/ya tiene nómina/);ok('movimientos bloqueados tras generar');
assert.equal((await as(A,`delete from nomina_detalle returning id`)).rows.length,0);ok('nadie borra snapshots directamente (RLS)');
const d=(await as(A,`select id from nomina_detalle where nombre='E1'`)).rows[0].id;
await fails(O,`select corregir_detalle('${d}',7,100,1,2,0,'x')`,/Sin permisos/);ok('operador no corrige');
await fails(A,`select corregir_detalle('${d}',7,100,1,2,0,'  ')`,/motivo/);ok('motivo obligatorio');
await as(A,`select corregir_detalle('${d}',7,100,1,2,0,'Venta omitida')`);
const r=(await as(A,`select pago_final::float p,corregido from nomina_detalle where id='${d}'`)).rows[0];assert.deepEqual(r,{p:1300+7*150+100-200-100,corregido:true});ok('corrección recalcula');
const au=(await as(A,`select anterior->>'pago_final' a,nuevo->>'pago_final' n from nomina_auditoria`)).rows[0];assert.equal(+au.a,2000);assert.equal(+au.n,2150);ok('auditoría guarda anterior y nuevo');
assert.equal((await as(O,`select * from nomina_auditoria`)).rows.length,0);ok('operador no ve auditoría');
// Descuentos > positivos
const p2=(await as(A,`select get_periodo('2026-11-09') p`)).rows[0].p;
await as(A,`update ejecutivos set activo=false where nombre in('E1','E3')`);await as(A,`update administrativos set activo=false`);
await as(O,`insert into mov_ejecutivos(periodo_id,ejecutivo_id,ventas,bonos,faltas,retardos) values('${p2}','${ids.E2}',0,0,2,1)`);
await as(A,`select generar_nomina('${p2}')`);const x=(await as(A,`select pago_final::float p,excedente_descuento::float e from nomina_detalle where nombre='E2' and nomina_id=(select id from nominas where periodo_id='${p2}')`)).rows[0];
assert.deepEqual(x,{p:0,e:450});ok('pago mínimo $0 y excedente conservado');
const p3=(await as(A,`select get_periodo('2026-11-16') p`)).rows[0].p;
const b1=(await as(A,`insert into ejecutivos(nombre,esquema,horario) values('B1','BASE','9-3') returning id`)).rows[0].id;
const bad=(await as(A,`insert into administrativos(nombre,salario_base) values('BADMIN',1500) returning id`)).rows[0].id;
await as(A,`update ejecutivos set created_at='2026-11-01' where id='${b1}'`);
await as(A,`update administrativos set created_at='2026-11-01' where id='${bad}'`);
await as(O,`insert into mov_ejecutivos(periodo_id,ejecutivo_id,ventas,bonos,faltas,retardos) values('${p3}','${ids.E2}',0,0,0,0),('${p3}','${b1}',999,100,0,0)`);
await as(O,`insert into mov_administrativos(periodo_id,admin_id,ventas,salario_base,bonos) values('${p3}','${bad}',999,1500,75)`);
await as(O,`insert into asistencia_semanas(inicio,meta) values('2026-11-16',30)`);
await as(O,`insert into asistencia_registros(semana_inicio,tipo,empleado_id,nombre,equipo,dias) values
('2026-11-16','EJECUTIVO','${b1}','B1','EJECUTIVOS','[{"a":"A","p":2},{"a":"B","p":100},{"a":"A","p":3},{"a":"B","p":200},{"a":"A","p":0},{"a":"A","p":0}]'),
('2026-11-16','ADMIN','${bad}','BADMIN','ADMINISTRATIVOS','[{"a":"A","p":1},{"a":"B","p":200},{"a":"A","p":2},{"a":"B","p":100},{"a":"A","p":0},{"a":"A","p":0}]')`);
const n3=(await as(A,`select generar_nomina('${p3}') n`)).rows[0].n;
const bSnapshot=(await as(A,`select nombre,ventas,salario_base::float base,salario_base_semanal::float semanal,dias_baja,bonos::float bonos,pago_final::float pago from nomina_detalle where nomina_id='${n3}' and nombre in('B1','BADMIN') order by nombre`)).rows;
assert.deepEqual(bSnapshot,[
 {nombre:'B1',ventas:5,base:866.67,semanal:1300,dias_baja:2,bonos:100,pago:1466.67},
 {nombre:'BADMIN',ventas:3,base:1000,semanal:1500,dias_baja:2,bonos:75,pago:2275},
]);ok('nómina excluye productividad B y prorratea sueldo sin reducir bonos');
const bExec=(await as(A,`select id from nomina_detalle where nomina_id='${n3}' and nombre='B1'`)).rows[0].id;
const bAdmin=(await as(A,`select id from nomina_detalle where nomina_id='${n3}' and nombre='BADMIN'`)).rows[0].id;
await as(A,`select corregir_detalle('${bExec}',5,100,0,0,0,'Verificar baja')`);
await as(A,`select corregir_detalle('${bAdmin}',3,75,0,0,1500,'Verificar baja')`);
const corrected=(await as(A,`select nombre,salario_base::float base,salario_base_semanal::float semanal,dias_baja,pago_final::float pago from nomina_detalle where id in('${bExec}','${bAdmin}') order by nombre`)).rows;
assert.deepEqual(corrected,[
 {nombre:'B1',base:866.67,semanal:1300,dias_baja:2,pago:1466.67},
 {nombre:'BADMIN',base:1000,semanal:1500,dias_baja:2,pago:2275},
]);ok('corrección conserva prorrateo y base semanal');
console.log('DB OK');

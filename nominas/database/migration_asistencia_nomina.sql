create table if not exists asistencia_semanas (
  inicio date primary key check (extract(isodow from inicio) = 1),
  meta integer not null default 30 check (meta >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists asistencia_registros (
  semana_inicio date not null references asistencia_semanas(inicio) on delete cascade,
  tipo text not null check (tipo in ('EJECUTIVO', 'ADMIN')),
  empleado_id uuid not null,
  nombre text not null,
  usuario text not null default '',
  rfc text not null default '',
  equipo text not null,
  dias jsonb not null default '[]'::jsonb check (jsonb_typeof(dias) = 'array'),
  updated_at timestamptz not null default now(),
  primary key (semana_inicio, tipo, empleado_id)
);

alter table asistencia_semanas enable row level security;
alter table asistencia_registros enable row level security;

drop policy if exists asistencia_semanas_staff on asistencia_semanas;
create policy asistencia_semanas_staff on asistencia_semanas
  for all using (is_staff()) with check (is_staff());
drop policy if exists asistencia_registros_staff on asistencia_registros;
create policy asistencia_registros_staff on asistencia_registros
  for all using (is_staff()) with check (is_staff());

grant select, insert, update, delete on asistencia_semanas, asistencia_registros to authenticated;

alter table ejecutivos add column if not exists usuario text not null default '';
alter table ejecutivos add column if not exists rfc text not null default '';
alter table administrativos add column if not exists usuario text not null default '';
alter table administrativos add column if not exists rfc text not null default '';
update ejecutivos e set
  usuario=coalesce(nullif(e.usuario,''),(select nullif(r.usuario,'') from asistencia_registros r where r.tipo='EJECUTIVO' and r.empleado_id=e.id order by r.semana_inicio desc limit 1),''),
  rfc=coalesce(nullif(e.rfc,''),(select nullif(r.rfc,'') from asistencia_registros r where r.tipo='EJECUTIVO' and r.empleado_id=e.id order by r.semana_inicio desc limit 1),'')
where e.usuario='' or e.rfc='';
update administrativos a set
  usuario=coalesce(nullif(a.usuario,''),(select nullif(r.usuario,'') from asistencia_registros r where r.tipo='ADMIN' and r.empleado_id=a.id order by r.semana_inicio desc limit 1),''),
  rfc=coalesce(nullif(a.rfc,''),(select nullif(r.rfc,'') from asistencia_registros r where r.tipo='ADMIN' and r.empleado_id=a.id order by r.semana_inicio desc limit 1),'')
where a.usuario='' or a.rfc='';
alter table administrativos add column if not exists salario_base numeric(12,2);
alter table mov_administrativos add column if not exists bonos numeric(12,2) not null default 0 check(bonos>=0);
update administrativos a set salario_base=coalesce((
  select m.salario_base from mov_administrativos m join periodos p on p.id=m.periodo_id
  where m.admin_id=a.id order by p.inicio desc limit 1
),0) where a.salario_base is null;
alter table administrativos alter column salario_base set default 0;
alter table administrativos alter column salario_base set not null;
do $$ begin
  if not exists (select 1 from pg_constraint where conname='administrativos_salario_base_check') then
    alter table administrativos add constraint administrativos_salario_base_check check(salario_base>=0);
  end if;
end $$;

create table if not exists personal_archivado (
  tipo text not null check (tipo in ('EJECUTIVO', 'ADMIN')),
  id uuid not null,
  nombre text not null,
  usuario text not null default '',
  rfc text not null default '',
  esquema text,
  horario text,
  salario_base numeric(12,2),
  created_at timestamptz not null,
  fecha_baja date not null,
  primary key (tipo, id)
);
alter table personal_archivado add column if not exists salario_base numeric(12,2);
alter table personal_archivado add column if not exists usuario text not null default '';
alter table personal_archivado add column if not exists rfc text not null default '';
update personal_archivado a set salario_base=coalesce((
  select m.salario_base from mov_administrativos m join periodos p on p.id=m.periodo_id
  where m.admin_id=a.id order by p.inicio desc limit 1
),0) where a.tipo='ADMIN' and a.salario_base is null;
update personal_archivado a set
  usuario=coalesce(nullif(a.usuario,''),(select nullif(r.usuario,'') from asistencia_registros r where r.tipo=a.tipo and r.empleado_id=a.id order by r.semana_inicio desc limit 1),''),
  rfc=coalesce(nullif(a.rfc,''),(select nullif(r.rfc,'') from asistencia_registros r where r.tipo=a.tipo and r.empleado_id=a.id order by r.semana_inicio desc limit 1),'')
where a.usuario='' or a.rfc='';
alter table personal_archivado enable row level security;
drop policy if exists personal_archivado_staff on personal_archivado;
create policy personal_archivado_staff on personal_archivado
  for all using (is_staff()) with check (is_staff());
grant select, insert, update, delete on personal_archivado to authenticated;

-- Se conservan los movimientos históricos al retirar el FK del padrón activo.
alter table mov_ejecutivos drop constraint if exists mov_ejecutivos_ejecutivo_id_fkey;
alter table mov_administrativos drop constraint if exists mov_administrativos_admin_id_fkey;

create or replace function archivar_personal(p_tipo text, p_id uuid, p_fecha date)
returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_admin() then raise exception 'Sin permisos'; end if;
  if p_tipo = 'EJECUTIVO' then
    insert into personal_archivado(tipo,id,nombre,usuario,rfc,esquema,horario,created_at,fecha_baja)
    select 'EJECUTIVO',id,nombre,usuario,rfc,esquema,horario,created_at,p_fecha from ejecutivos where id=p_id;
    if not found then raise exception 'Ejecutivo inexistente'; end if;
    delete from ejecutivos where id=p_id;
  elsif p_tipo = 'ADMIN' then
    insert into personal_archivado(tipo,id,nombre,usuario,rfc,salario_base,created_at,fecha_baja)
    select 'ADMIN',id,nombre,usuario,rfc,salario_base,created_at,p_fecha from administrativos where id=p_id;
    if not found then raise exception 'Administrativo inexistente'; end if;
    delete from administrativos where id=p_id;
  else raise exception 'Tipo de personal inválido';
  end if;
end $$;
revoke all on function archivar_personal(text,uuid,date) from public;
grant execute on function archivar_personal(text,uuid,date) to authenticated;

create or replace function generar_nomina(p_periodo uuid) returns uuid language plpgsql security definer set search_path=public as $$
declare n uuid; faltan int; p periodos; begin
  if not is_admin() then raise exception 'Sin permisos'; end if;
  select * into p from periodos where id=p_periodo for update;
  if not found then raise exception 'Periodo inexistente'; end if;
  if exists(select 1 from nominas where periodo_id=p_periodo) then raise exception 'Ya existe nómina para este periodo'; end if;
  select
    (select count(*) from (
      select e.id from ejecutivos e where e.activo and e.created_at::date<=p.fin
      union all
      select a.id from personal_archivado a where a.tipo='EJECUTIVO' and a.created_at::date<=p.fin and a.fecha_baja>=p.inicio and exists(select 1 from asistencia_registros r where r.semana_inicio=p.inicio and r.tipo=a.tipo and r.empleado_id=a.id)
    ) e where not exists(select 1 from mov_ejecutivos m where m.ejecutivo_id=e.id and m.periodo_id=p_periodo))
    +
    (select count(*) from (
      select a.id from administrativos a where a.activo and a.created_at::date<=p.fin
      union all
      select a.id from personal_archivado a where a.tipo='ADMIN' and a.created_at::date<=p.fin and a.fecha_baja>=p.inicio and exists(select 1 from asistencia_registros r where r.semana_inicio=p.inicio and r.tipo=a.tipo and r.empleado_id=a.id)
    ) a where not exists(select 1 from mov_administrativos m where m.admin_id=a.id and m.periodo_id=p_periodo))
  into faltan;
  if faltan>0 then raise exception 'Faltan movimientos de % empleado(s) activo(s)',faltan; end if;
  if not exists(select 1 from mov_ejecutivos where periodo_id=p_periodo) and not exists(select 1 from mov_administrativos where periodo_id=p_periodo) then raise exception 'No hay movimientos'; end if;
  insert into nominas(periodo_id,generado_por) values(p_periodo,auth.uid()) returning id into n;
  insert into nomina_detalle(nomina_id,tipo,empleado_id,nombre,esquema,horario,salario_base,ventas,tarifa,comision,bonos,faltas,retardos,descuentos,excedente_descuento,pago_final)
  select n,'EJECUTIVO',e.id,e.nombre,e.esquema,e.horario,case when lower(split_part(trim(e.nombre),' ',1))='luis' then 0 else c.salario end,m.ventas,case when lower(split_part(trim(e.nombre),' ',1))='luis' then 0 else c.tarifa end,case when lower(split_part(trim(e.nombre),' ',1))='luis' then 0 else c.comision end,case when lower(split_part(trim(e.nombre),' ',1))='luis' then 0 else m.bonos end,case when lower(split_part(trim(e.nombre),' ',1))='luis' then 0 else m.faltas end,case when lower(split_part(trim(e.nombre),' ',1))='luis' then 0 else m.retardos end,case when lower(split_part(trim(e.nombre),' ',1))='luis' then 0 else c.descuentos end,case when lower(split_part(trim(e.nombre),' ',1))='luis' then 0 else c.excedente end,case when lower(split_part(trim(e.nombre),' ',1))='luis' then 0 else c.pago end
  from mov_ejecutivos m
  join lateral (
    select e.id,e.nombre,e.esquema,e.horario from ejecutivos e where e.id=m.ejecutivo_id and e.activo and e.created_at::date<=p.fin
    union all
    select a.id,a.nombre,a.esquema,a.horario from personal_archivado a where a.tipo='EJECUTIVO' and a.id=m.ejecutivo_id and a.created_at::date<=p.fin and a.fecha_baja>=p.inicio and exists(select 1 from asistencia_registros r where r.semana_inicio=p.inicio and r.tipo=a.tipo and r.empleado_id=a.id)
  ) e on true
  cross join lateral calc_ejecutivo(e.esquema,e.horario,m.ventas,m.bonos,m.faltas,m.retardos) c
  where m.periodo_id=p_periodo;
  insert into nomina_detalle(nomina_id,tipo,empleado_id,nombre,salario_base,ventas,tarifa,comision,bonos,pago_final)
  select n,'ADMIN',a.id,a.nombre,case when lower(split_part(trim(a.nombre),' ',1))='luis' then 0 else m.salario_base end,m.ventas,case when lower(split_part(trim(a.nombre),' ',1))='luis' then 0 else 400 end,case when lower(split_part(trim(a.nombre),' ',1))='luis' then 0 else m.ventas*400 end,case when lower(split_part(trim(a.nombre),' ',1))='luis' then 0 else m.bonos end,case when lower(split_part(trim(a.nombre),' ',1))='luis' then 0 else m.salario_base+m.bonos+m.ventas*400 end
  from mov_administrativos m
  join lateral (
    select a.id,a.nombre from administrativos a where a.id=m.admin_id and a.activo and a.created_at::date<=p.fin
    union all
    select x.id,x.nombre from personal_archivado x where x.tipo='ADMIN' and x.id=m.admin_id and x.created_at::date<=p.fin and x.fecha_baja>=p.inicio and exists(select 1 from asistencia_registros r where r.semana_inicio=p.inicio and r.tipo=x.tipo and r.empleado_id=x.id)
  ) a on true
  where m.periodo_id=p_periodo;
  return n;
end $$;
insert into personal_archivado(tipo,id,nombre,usuario,rfc,esquema,horario,created_at,fecha_baja)
select 'EJECUTIVO',id,nombre,usuario,rfc,esquema,horario,created_at,coalesce(updated_at::date,current_date)
from ejecutivos where not activo on conflict(tipo,id) do nothing;
insert into personal_archivado(tipo,id,nombre,usuario,rfc,salario_base,created_at,fecha_baja)
select 'ADMIN',id,nombre,usuario,rfc,salario_base,created_at,coalesce(updated_at::date,current_date)
from administrativos where not activo on conflict(tipo,id) do nothing;
delete from ejecutivos where not activo;
delete from administrativos where not activo;


create or replace function corregir_detalle(p_detalle uuid,p_ventas int,p_bonos numeric,p_faltas int,p_retardos int,p_salario numeric,p_motivo text) returns void language plpgsql security definer set search_path=public as $$
declare d nomina_detalle; c record; old jsonb; begin
 if not is_admin() then raise exception 'Sin permisos'; end if;
 if p_motivo is null or length(trim(p_motivo))=0 then raise exception 'El motivo es obligatorio'; end if;
 if least(p_ventas,p_faltas,p_retardos)<0 or least(p_bonos,p_salario)<0 then raise exception 'Valores invalidos'; end if;
 select * into d from nomina_detalle where id=p_detalle for update; if not found then raise exception 'Detalle inexistente'; end if;
 old:=to_jsonb(d);
 if d.tipo='EJECUTIVO' then
  select * into c from calc_ejecutivo(d.esquema,d.horario,p_ventas,p_bonos,p_faltas,p_retardos);
  if lower(split_part(trim(d.nombre),' ',1))='luis' then
   update nomina_detalle set ventas=p_ventas,salario_base=0,bonos=0,faltas=0,retardos=0,tarifa=0,comision=0,descuentos=0,excedente_descuento=0,pago_final=0,corregido=true where id=p_detalle;
  else
   update nomina_detalle set ventas=p_ventas,bonos=p_bonos,faltas=p_faltas,retardos=p_retardos,salario_base=c.salario,tarifa=c.tarifa,comision=c.comision,descuentos=c.descuentos,excedente_descuento=c.excedente,pago_final=c.pago,corregido=true where id=p_detalle;
  end if;
 else
  if lower(split_part(trim(d.nombre),' ',1))='luis' then
   update nomina_detalle set ventas=p_ventas,salario_base=0,bonos=0,faltas=0,retardos=0,tarifa=0,comision=0,descuentos=0,excedente_descuento=0,pago_final=0,corregido=true where id=p_detalle;
  else
   update nomina_detalle set ventas=p_ventas,salario_base=p_salario,bonos=p_bonos,tarifa=400,comision=p_ventas*400,pago_final=p_salario+p_bonos+p_ventas*400,corregido=true where id=p_detalle;
  end if;
 end if;
 insert into nomina_auditoria(detalle_id,usuario,motivo,anterior,nuevo) select p_detalle,auth.uid(),p_motivo,old,to_jsonb(x) from nomina_detalle x where id=p_detalle;
end $$;

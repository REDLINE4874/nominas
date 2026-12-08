create table if not exists asistencia_comentarios (
  id uuid primary key default gen_random_uuid(),
  semana_inicio date not null check (extract(isodow from semana_inicio) = 1),
  fila_id text,
  columna_id text,
  tipo text check (tipo in ('EJECUTIVO', 'ADMIN')),
  empleado_id uuid,
  campo text check (campo in ('asistencia', 'au', 'pre')),
  dia smallint check (dia between 0 and 5),
  autor_id uuid not null default auth.uid() references auth.users(id),
  autor_nombre text not null check (length(trim(autor_nombre)) > 0),
  contenido text not null check (char_length(trim(contenido)) between 1 and 1000),
  responde_a uuid references asistencia_comentarios(id) on delete cascade,
  created_at timestamptz not null default now()
);

alter table asistencia_comentarios add column if not exists fila_id text;
alter table asistencia_comentarios add column if not exists columna_id text;
alter table asistencia_comentarios alter column tipo drop not null;
alter table asistencia_comentarios alter column empleado_id drop not null;
alter table asistencia_comentarios alter column campo drop not null;
alter table asistencia_comentarios alter column dia drop not null;

update asistencia_comentarios
set fila_id = 'empleado:' || tipo || ':' || empleado_id::text
where fila_id is null and tipo is not null and empleado_id is not null;
update asistencia_comentarios
set columna_id = 'dia:' || dia::text || ':' || campo
where columna_id is null and dia is not null and campo is not null;

alter table asistencia_comentarios alter column fila_id set not null;
alter table asistencia_comentarios alter column columna_id set not null;

create index if not exists asistencia_comentarios_clave_idx
  on asistencia_comentarios(semana_inicio, fila_id, columna_id, created_at);
create index if not exists asistencia_comentarios_responde_a_idx
  on asistencia_comentarios(responde_a);

create or replace function validar_padre_asistencia_comentario()
returns trigger language plpgsql security definer set search_path=public,pg_temp as $$
declare
  padre asistencia_comentarios%rowtype;
  tipo_legacy text;
  empleado_legacy text;
  campo_legacy text;
  dia_legacy text;
begin
  if new.autor_id is distinct from auth.uid() then
    raise exception 'El autor del comentario debe ser el usuario autenticado';
  end if;
  new.autor_nombre := coalesce(
    (select nullif(trim(nombre), '') from public.profiles where id=auth.uid()),
    nullif(trim(auth.jwt()->'user_metadata'->>'nombre'), ''),
    nullif(trim(auth.jwt()->'user_metadata'->>'full_name'), ''),
    nullif(trim(auth.jwt()->'user_metadata'->>'name'), ''),
    nullif(trim(auth.jwt()->>'email'), ''),
    auth.uid()::text
  );

  if new.fila_id is null then
    if new.tipo is null or new.empleado_id is null then
      raise exception 'La fila de la celda es obligatoria';
    end if;
    new.fila_id := 'empleado:' || new.tipo || ':' || new.empleado_id::text;
  end if;
  if new.columna_id is null then
    if new.campo is null or new.dia is null then
      raise exception 'La columna de la celda es obligatoria';
    end if;
    new.columna_id := 'dia:' || new.dia::text || ':' || new.campo;
  end if;

  if new.tipo is not null or new.empleado_id is not null then
    if new.tipo is null or new.empleado_id is null
      or new.fila_id is distinct from ('empleado:' || new.tipo || ':' || new.empleado_id::text) then
      raise exception 'La fila no coincide con los datos del empleado';
    end if;
  end if;
  if new.campo is not null or new.dia is not null then
    if new.campo is null or new.dia is null
      or new.columna_id is distinct from ('dia:' || new.dia::text || ':' || new.campo) then
      raise exception 'La columna no coincide con los datos del día';
    end if;
  end if;

  tipo_legacy := split_part(new.fila_id, ':', 2);
  empleado_legacy := split_part(new.fila_id, ':', 3);
  if new.tipo is null and tipo_legacy in ('EJECUTIVO', 'ADMIN')
    and empleado_legacy ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
    new.tipo := tipo_legacy;
    new.empleado_id := empleado_legacy::uuid;
  end if;

  campo_legacy := split_part(new.columna_id, ':', 3);
  dia_legacy := split_part(new.columna_id, ':', 2);
  if new.campo is null and new.columna_id ~ '^dia:[0-5]:(asistencia|au|pre)$' then
    new.dia := dia_legacy::smallint;
    new.campo := campo_legacy;
  end if;

  if new.responde_a is null then return new; end if;
  select * into padre from asistencia_comentarios where id=new.responde_a;
  if not found or padre.responde_a is not null then
    raise exception 'La respuesta debe apuntar a un comentario raíz';
  end if;
  if (new.semana_inicio, new.fila_id, new.columna_id)
    is distinct from
     (padre.semana_inicio, padre.fila_id, padre.columna_id) then
    raise exception 'La respuesta debe pertenecer a la misma celda';
  end if;
  return new;
end $$;

drop trigger if exists asistencia_comentarios_validar_padre on asistencia_comentarios;
create trigger asistencia_comentarios_validar_padre
  before insert on asistencia_comentarios
  for each row execute function validar_padre_asistencia_comentario();

alter table asistencia_comentarios enable row level security;

drop policy if exists asistencia_comentarios_select on asistencia_comentarios;
create policy asistencia_comentarios_select on asistencia_comentarios
  for select using (is_staff());
drop policy if exists asistencia_comentarios_insert on asistencia_comentarios;
create policy asistencia_comentarios_insert on asistencia_comentarios
  for insert with check (is_staff() and autor_id = auth.uid());
drop policy if exists asistencia_comentarios_delete on asistencia_comentarios;
create policy asistencia_comentarios_delete on asistencia_comentarios
  for delete using (is_staff() and autor_id = auth.uid());

grant select, insert, delete on asistencia_comentarios to authenticated;

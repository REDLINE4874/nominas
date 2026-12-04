-- Ejecutar en Supabase SQL Editor para proyectos ya instalados.
create table if not exists public.usuarios (
  id uuid primary key references auth.users(id) on delete cascade,
  usuario text not null unique
    check (usuario ~ '^[a-z0-9][a-z0-9._-]{2,29}$'),
  created_at timestamptz not null default now()
);

alter table public.usuarios enable row level security;
revoke all on public.usuarios from anon, authenticated;
grant all on public.usuarios to service_role;

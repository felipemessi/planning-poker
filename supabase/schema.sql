-- Rode no SQL Editor do Supabase (uma vez).
create table if not exists public.sessions (
  id          text primary key,
  data        jsonb       not null,
  version     integer     not null default 1,   -- controle otimista de concorrência
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null default now() + interval '30 days'
);

create index if not exists sessions_expires_at_idx on public.sessions (expires_at);

-- Só o backend (service_role) acessa; nenhuma policy = anon/authenticated sem acesso.
alter table public.sessions enable row level security;

-- Limpeza automática diária dos dados com mais de 30 dias.
-- (Habilite a extensão em Database > Extensions > pg_cron, ou rode a linha abaixo.)
create extension if not exists pg_cron;
select cron.schedule(
  'purge-expired-poker-sessions',
  '0 3 * * *',
  $$ delete from public.sessions where expires_at < now() $$
);

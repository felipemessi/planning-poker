# Planning Poker

Next.js + Supabase.

## Configuração
1. Crie um projeto no Supabase e rode `supabase/schema.sql` no SQL Editor (cria a tabela `sessions` e o job diário que apaga dados com mais de 30 dias).
2. `cp .env.example .env.local` e preencha `SUPABASE_URL` e `SUPABASE_SERVICE_ROLE_KEY` (Project Settings > API). A chave service role fica só no servidor.
3. `npm install && npm run dev`

## Acesso
O agilista cria a sessão com uma senha. O time acessa o link da sessão, informa a senha e escolhe seu nome.
Sessões expiram 30 dias após a criação (apagadas pelo `pg_cron` e também ao serem acessadas).

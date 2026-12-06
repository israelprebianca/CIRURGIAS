-- =====================================================================
-- Sistema de gestão da clínica
-- 01_schema.sql: tabelas, funções, permissões (RLS), gatilhos e storage
-- Execute no Supabase: SQL Editor → cole este arquivo → Run.
-- Depois execute 02_dados_iniciais.sql.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------
do $$ begin
  create type public.papel as enum ('gestor', 'financeiro', 'secretaria', 'medico');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------
-- Configuração geral (linha única)
-- ---------------------------------------------------------------------
create table if not exists public.config (
  id                     int primary key default 1 check (id = 1),
  nome_clinica           text not null default 'Minha Clínica',
  repasse_medico_padrao  numeric(5,2) not null default 70 check (repasse_medico_padrao between 0 and 100),
  nf_alerta_dias         int not null default 3,
  pendencia_prazo_dias   int not null default 2,
  atualizado_em          timestamptz not null default now()
);
insert into public.config (id) values (1) on conflict do nothing;

-- Identidade da clínica (Configurações → Clínica). Ver também 08_personalizacao.sql
alter table public.config add column if not exists medico_principal text;
alter table public.config add column if not exists cidade text;
alter table public.config add column if not exists cor_primaria text not null default '#185FA5';
alter table public.config add column if not exists logo text;          -- imagem pequena (data URL)
alter table public.config add column if not exists fuso text not null default 'America/Sao_Paulo';
alter table public.config add column if not exists email_dono text;    -- quem vira gestor ao se cadastrar

create or replace function public.fuso() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select fuso from public.config where id = 1), 'America/Sao_Paulo')
$$;

-- ---------------------------------------------------------------------
-- Usuários (perfil ligado ao login do Supabase)
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id                  uuid primary key references auth.users (id) on delete cascade,
  nome                text not null,
  email               text,
  telefone            text,
  papel               public.papel,                 -- null = aguardando aprovação
  ativo               boolean not null default false,
  atende              boolean not null default false, -- realiza atendimentos (aparece como profissional)
  conselho            text,                           -- CRM / CREFITO etc.
  repasse_percentual  numeric(5,2) check (repasse_percentual between 0 and 100), -- null = padrão da clínica
  created_at          timestamptz not null default now()
);

-- Data de hoje no fuso da clínica
create or replace function public.hoje() returns date
language sql stable as $$ select (now() at time zone public.fuso())::date $$;

-- Papel do usuário logado (somente se ativo)
create or replace function public.meu_papel() returns public.papel
language sql stable security definer set search_path = public as $$
  select papel from public.profiles where id = auth.uid() and ativo
$$;

create or replace function public.usuario_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles where id = auth.uid() and ativo and papel is not null)
$$;

create or replace function public.eh_gestor() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() = 'gestor', false)
$$;

-- Gestor ou financeiro: acesso aos números da clínica
create or replace function public.ve_financeiro() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() in ('gestor', 'financeiro'), false)
$$;

-- Equipe administrativa: gestor, financeiro e secretaria
create or replace function public.eh_equipe() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.meu_papel() in ('gestor', 'financeiro', 'secretaria'), false)
$$;

-- Novo cadastro → cria perfil. O PRIMEIRO cadastro do sistema vira gestor ativo.
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  primeiro boolean;
begin
  select not exists (select 1 from public.profiles) into primeiro;
  insert into public.profiles (id, nome, email, papel, ativo, atende)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), split_part(new.email, '@', 1)),
    new.email,
    case when primeiro then 'gestor'::public.papel end,
    primeiro,
    primeiro
  );
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.novo_usuario();

-- Somente gestor altera papel, ativo, atende e repasse
create or replace function public.protege_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or public.eh_gestor() then
    return new;
  end if;
  if new.papel is distinct from old.papel or new.ativo is distinct from old.ativo
     or new.atende is distinct from old.atende
     or new.repasse_percentual is distinct from old.repasse_percentual
     or new.email is distinct from old.email then
    raise exception 'Somente o gestor pode alterar papel, status ou repasse.';
  end if;
  return new;
end $$;

drop trigger if exists profiles_protege on public.profiles;
create trigger profiles_protege before update on public.profiles
  for each row execute function public.protege_profile();

-- Impede que o sistema fique sem nenhum gestor ativo
create or replace function public.garante_gestor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.profiles where papel = 'gestor' and ativo) then
    raise exception 'O sistema precisa de pelo menos um gestor ativo.';
  end if;
  return null;
end $$;

drop trigger if exists profiles_garante_gestor on public.profiles;
create constraint trigger profiles_garante_gestor after update or delete on public.profiles
  deferrable initially deferred
  for each row execute function public.garante_gestor();

-- ---------------------------------------------------------------------
-- Cadastros
-- ---------------------------------------------------------------------
create table if not exists public.convenios (
  id                     uuid primary key default gen_random_uuid(),
  nome                   text not null unique,
  prazo_pagamento_dias   int,
  ativo                  boolean not null default true,
  ordem                  int not null default 0,
  created_at             timestamptz not null default now()
);

-- Categorias de atendimento (editáveis em Configurações → Categorias)
-- reavaliacao = entra no rastreio "pós-procedimento"; sistema = usada internamente, não editável
create table if not exists public.categorias_atendimento (
  chave        text primary key default substr(md5(random()::text), 1, 10),
  nome         text not null,
  reavaliacao  boolean not null default false,
  ordem        int not null default 0,
  ativo        boolean not null default true,
  sistema      boolean not null default false
);
insert into public.categorias_atendimento (chave, nome, ordem, sistema)
values ('plano', 'Plano de acompanhamento', 900, true) on conflict (chave) do nothing;

-- Procedimentos e exames do consultório
create table if not exists public.procedimentos (
  id                uuid primary key default gen_random_uuid(),
  nome              text not null,
  categoria         text not null references public.categorias_atendimento (chave) on update cascade,
  codigo_tuss       text,
  valor_particular  numeric(12,2),
  botao_rapido      boolean not null default false, -- aparece como atalho na tela da secretária
  ativo             boolean not null default true,
  ordem             int not null default 0,
  created_at        timestamptz not null default now()
);

-- Valor por convênio (se não houver, o valor fica em branco para digitar)
create table if not exists public.precos_convenio (
  procedimento_id  uuid not null references public.procedimentos (id) on delete cascade,
  convenio_id      uuid not null references public.convenios (id) on delete cascade,
  valor            numeric(12,2) not null,
  primary key (procedimento_id, convenio_id)
);

create table if not exists public.origens (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null unique,
  pede_quem   boolean not null default false, -- pede "quem indicou"
  ativo       boolean not null default true,
  ordem       int not null default 0
);

create table if not exists public.tipos_pendencia (
  id     uuid primary key default gen_random_uuid(),
  nome   text not null unique,
  ativo  boolean not null default true,
  ordem  int not null default 0
);

create table if not exists public.categorias_despesa (
  id     uuid primary key default gen_random_uuid(),
  nome   text not null unique,
  ativo  boolean not null default true,
  ordem  int not null default 0
);

create table if not exists public.hospitais (
  id          uuid primary key default gen_random_uuid(),
  nome        text not null unique,
  telefone    text,
  contato     text,
  observacoes text,
  ativo       boolean not null default true
);

create table if not exists public.procedimentos_cirurgicos (
  id                uuid primary key default gen_random_uuid(),
  codigo            text,
  nome              text not null,
  valor_referencia  numeric(12,2),
  ativo             boolean not null default true,
  created_at        timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Pacientes (dados mínimos — o prontuário fica no outro sistema)
-- ---------------------------------------------------------------------
create table if not exists public.pacientes (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  cpf           text,
  telefone      text,
  email         text,
  origem_id     uuid references public.origens (id),
  indicado_por  text,
  criado_por    uuid default auth.uid() references public.profiles (id),
  created_at    timestamptz not null default now()
);
create index if not exists pacientes_nome_idx on public.pacientes (lower(nome));

-- ---------------------------------------------------------------------
-- Atendimentos (alimentam o financeiro)
-- ---------------------------------------------------------------------
create table if not exists public.atendimentos (
  id                  uuid primary key default gen_random_uuid(),
  data                date not null default public.hoje(),
  paciente_id         uuid references public.pacientes (id),
  profissional_id     uuid not null references public.profiles (id),
  procedimento_id     uuid references public.procedimentos (id),
  descricao           text,                 -- nome do procedimento no momento do lançamento
  categoria           text not null references public.categorias_atendimento (chave) on update cascade,
  tipo                text not null check (tipo in ('particular', 'convenio', 'cortesia')),
  convenio_id         uuid references public.convenios (id),
  valor               numeric(12,2) not null default 0 check (valor >= 0),
  forma_pagamento     text check (forma_pagamento in ('pix', 'dinheiro', 'debito', 'credito', 'boleto', 'transferencia', 'convenio', 'cortesia')),
  parcelas            int not null default 1 check (parcelas between 1 and 24),
  repasse_percentual  numeric(5,2),         -- % do profissional, gravado no lançamento
  observacoes         text,
  criado_por          uuid not null default auth.uid() references public.profiles (id),
  created_at          timestamptz not null default now(),
  constraint convenio_obrigatorio check (tipo <> 'convenio' or convenio_id is not null)
);
create index if not exists atendimentos_data_idx on public.atendimentos (data);
create index if not exists atendimentos_prof_idx on public.atendimentos (profissional_id, data);

-- Grava o % de repasse vigente para o profissional
create or replace function public.atendimento_repasse() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.profissional_id is distinct from old.profissional_id then
    select coalesce(p.repasse_percentual, c.repasse_medico_padrao)
      into new.repasse_percentual
      from public.profiles p cross join public.config c
     where p.id = new.profissional_id;
  end if;
  if tg_op = 'UPDATE' then
    new.criado_por := old.criado_por;
  end if;
  return new;
end $$;

drop trigger if exists atendimentos_repasse on public.atendimentos;
create trigger atendimentos_repasse before insert or update on public.atendimentos
  for each row execute function public.atendimento_repasse();

-- Fechamento de caixa "às cegas": a secretária informa o que contou,
-- somente gestor/financeiro veem a comparação com o lançado.
create table if not exists public.caixa_fechamentos (
  id           uuid primary key default gen_random_uuid(),
  data         date not null default public.hoje(),
  usuario_id   uuid not null default auth.uid() references public.profiles (id),
  dinheiro     numeric(12,2) not null default 0,
  pix          numeric(12,2) not null default 0,
  debito       numeric(12,2) not null default 0,
  credito      numeric(12,2) not null default 0,
  observacoes  text,
  conferido    boolean not null default false,
  created_at   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Pendências dos profissionais
-- ---------------------------------------------------------------------
create table if not exists public.pendencias (
  id               uuid primary key default gen_random_uuid(),
  tipo             text not null,
  profissional_id  uuid not null references public.profiles (id),
  paciente_nome    text,
  paciente_tel     text,
  descricao        text,
  prazo            date,
  prioridade       text not null default 'normal' check (prioridade in ('baixa', 'normal', 'alta', 'urgente')),
  status           text not null default 'aberta' check (status in ('aberta', 'resolvida', 'cancelada')),
  resposta         text,
  criado_por       uuid not null default auth.uid() references public.profiles (id),
  created_at       timestamptz not null default now(),
  resolvido_por    uuid references public.profiles (id),
  resolvido_em     timestamptz,
  ciente_em        timestamptz        -- quem pediu marcou como "visto"
);
create index if not exists pendencias_prof_idx on public.pendencias (profissional_id, status);

create or replace function public.pendencia_resolucao() returns trigger
language plpgsql as $$
begin
  if new.status = 'resolvida' and old.status is distinct from 'resolvida' then
    new.resolvido_por := auth.uid();
    new.resolvido_em := now();
    new.ciente_em := null;
  elsif new.status = 'aberta' and old.status <> 'aberta' then
    new.resolvido_por := null;
    new.resolvido_em := null;
  end if;
  new.criado_por := old.criado_por;
  return new;
end $$;

drop trigger if exists pendencias_resolucao on public.pendencias;
create trigger pendencias_resolucao before update on public.pendencias
  for each row execute function public.pendencia_resolucao();

-- ---------------------------------------------------------------------
-- Notas fiscais
-- ---------------------------------------------------------------------
create table if not exists public.notas_fiscais (
  id                  uuid primary key default gen_random_uuid(),
  paciente_nome       text not null,
  cpf_cnpj            text,
  email               text,
  telefone            text,
  valor               numeric(12,2),
  data_atendimento    date,
  descricao_servico   text,
  numero_nf           text,
  status              text not null default 'solicitada_paciente'
                      check (status in ('solicitada_paciente', 'solicitada_contabilidade', 'recebida_contabilidade', 'enviada_paciente')),
  solicitada_em       timestamptz not null default now(),
  contabilidade_em    timestamptz,
  recebida_em         timestamptz,
  enviada_em          timestamptz,
  status_em           timestamptz not null default now(),
  observacoes         text,
  criado_por          uuid not null default auth.uid() references public.profiles (id),
  created_at          timestamptz not null default now()
);

create or replace function public.nf_datas() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    new.status_em := now();
    if new.status = 'solicitada_contabilidade' then new.contabilidade_em := coalesce(new.contabilidade_em, now()); end if;
    if new.status = 'recebida_contabilidade' then new.recebida_em := coalesce(new.recebida_em, now()); end if;
    if new.status = 'enviada_paciente' then new.enviada_em := coalesce(new.enviada_em, now()); end if;
  end if;
  return new;
end $$;

drop trigger if exists notas_fiscais_datas on public.notas_fiscais;
create trigger notas_fiscais_datas before insert or update on public.notas_fiscais
  for each row execute function public.nf_datas();

-- ---------------------------------------------------------------------
-- Mensagens de WhatsApp (quebra de objeções)
-- ---------------------------------------------------------------------
create table if not exists public.mensagens (
  id          uuid primary key default gen_random_uuid(),
  categoria   text not null,
  titulo      text not null,
  texto       text not null,
  ordem       int not null default 0,
  ativo       boolean not null default true,
  usos        int not null default 0,
  created_at  timestamptz not null default now()
);

create or replace function public.registrar_uso_mensagem(mensagem uuid) returns void
language sql security definer set search_path = public as $$
  update public.mensagens set usos = usos + 1 where id = mensagem and public.usuario_ativo();
$$;

-- ---------------------------------------------------------------------
-- Despesas
-- ---------------------------------------------------------------------
create table if not exists public.despesas (
  id               uuid primary key default gen_random_uuid(),
  data             date not null default public.hoje(),   -- competência
  vencimento       date,
  descricao        text not null,
  categoria        text not null,
  fornecedor       text,
  valor            numeric(12,2) not null check (valor >= 0),
  forma_pagamento  text,
  pago             boolean not null default false,
  pago_em          date,
  observacoes      text,
  criado_por       uuid not null default auth.uid() references public.profiles (id),
  created_at       timestamptz not null default now()
);
create index if not exists despesas_data_idx on public.despesas (data);

-- ---------------------------------------------------------------------
-- Cirurgias: autorização e agendamento
-- ---------------------------------------------------------------------
create table if not exists public.cirurgias (
  id                     uuid primary key default gen_random_uuid(),
  paciente_id            uuid not null references public.pacientes (id),
  medico_id              uuid not null references public.profiles (id),
  tipo                   text not null default 'convenio' check (tipo in ('convenio', 'particular')),
  convenio_id            uuid references public.convenios (id),
  carteirinha            text,
  hospital_id            uuid references public.hospitais (id),
  procedimentos          jsonb not null default '[]'::jsonb, -- [{id, codigo, nome}]
  cid                    text,
  lateralidade           text,
  opme                   text,
  etapa                  text not null default 'indicada'
                         check (etapa in ('indicada', 'autorizacao', 'a_agendar', 'agendada', 'realizada', 'negada', 'desistencia')),
  prioridade             text not null default 'normal' check (prioridade in ('normal', 'alta', 'urgente')),
  -- autorização
  enviado_convenio_em    date,
  protocolo              text,
  prazo_resposta         date,
  senha_autorizacao      text,
  autorizada_em          date,
  validade_autorizacao   date,
  motivo_negativa        text,
  -- agendamento
  preferencias           jsonb not null default '{}'::jsonb, -- {datas:[], indisponiveis:[], dias_semana:[], turnos:[], obs}
  data_cirurgia          date,
  hora_cirurgia          time,
  equipe                 jsonb not null default '{}'::jsonb, -- {auxiliar, anestesista, instrumentador}
  checklist              jsonb not null default '{}'::jsonb, -- {exames_preop, risco_cirurgico, jejum, termo, materiais}
  observacoes            text,
  etapa_em               timestamptz not null default now(),
  criado_por             uuid not null default auth.uid() references public.profiles (id),
  created_at             timestamptz not null default now(),
  constraint cirurgia_convenio check (tipo <> 'convenio' or convenio_id is not null)
);
create index if not exists cirurgias_etapa_idx on public.cirurgias (etapa);

create or replace function public.cirurgia_etapa() returns trigger
language plpgsql as $$
begin
  if tg_op = 'INSERT' or new.etapa is distinct from old.etapa then
    new.etapa_em := now();
  end if;
  if tg_op = 'UPDATE' then new.criado_por := old.criado_por; end if;
  return new;
end $$;

drop trigger if exists cirurgias_etapa on public.cirurgias;
create trigger cirurgias_etapa before insert or update on public.cirurgias
  for each row execute function public.cirurgia_etapa();

-- Valores ficam em tabela separada: a secretária NÃO enxerga.
create table if not exists public.cirurgia_valores (
  cirurgia_id     uuid primary key references public.cirurgias (id) on delete cascade,
  valor_cobrado   numeric(12,2),
  honorario       numeric(12,2),
  observacoes     text,
  atualizado_em   timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- Anexos (arquivos no Storage, bucket "anexos")
-- ---------------------------------------------------------------------
create table if not exists public.anexos (
  id           uuid primary key default gen_random_uuid(),
  entidade     text not null check (entidade in ('pendencia', 'nota_fiscal', 'cirurgia', 'despesa')),
  entidade_id  uuid not null,
  path         text not null unique,
  nome         text not null,
  tamanho      bigint,
  tipo_mime    text,
  enviado_por  uuid not null default auth.uid() references public.profiles (id),
  created_at   timestamptz not null default now()
);
create index if not exists anexos_entidade_idx on public.anexos (entidade, entidade_id);

-- ---------------------------------------------------------------------
-- Notificações internas
-- ---------------------------------------------------------------------
create table if not exists public.notificacoes (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references public.profiles (id) on delete cascade,
  titulo      text not null,
  corpo       text,
  link        text,
  lida        boolean not null default false,
  created_at  timestamptz not null default now()
);
create index if not exists notificacoes_usuario_idx on public.notificacoes (usuario_id, lida);

create or replace function public.notificar(destino uuid, titulo text, corpo text, link text)
returns void language sql security definer set search_path = public as $$
  insert into public.notificacoes (usuario_id, titulo, corpo, link)
  select destino, titulo, corpo, link
  where destino is not null and destino is distinct from auth.uid();
$$;

create or replace function public.pendencia_notifica() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  quem text;
begin
  select nome into quem from public.profiles where id = auth.uid();
  if tg_op = 'INSERT' then
    perform public.notificar(new.profissional_id,
      'Nova pendência: ' || new.tipo,
      coalesce(new.paciente_nome || ' — ', '') || coalesce(new.descricao, '') || ' (por ' || coalesce(quem, '?') || ')',
      '/pendencias?id=' || new.id);
  elsif new.status = 'resolvida' and old.status is distinct from 'resolvida' then
    perform public.notificar(new.criado_por,
      'Pendência resolvida: ' || new.tipo,
      coalesce(new.paciente_nome || ' — ', '') || 'resolvida por ' || coalesce(quem, '?')
        || coalesce('. ' || new.resposta, ''),
      '/pendencias?id=' || new.id);
  end if;
  return null;
end $$;

drop trigger if exists pendencias_notifica on public.pendencias;
create trigger pendencias_notifica after insert or update on public.pendencias
  for each row execute function public.pendencia_notifica();

create or replace function public.cirurgia_notifica() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  pac text;
  rotulo text;
begin
  if tg_op = 'UPDATE' and new.etapa is not distinct from old.etapa then
    return null;
  end if;
  select nome into pac from public.pacientes where id = new.paciente_id;
  rotulo := case new.etapa
    when 'indicada' then 'Cirurgia indicada'
    when 'autorizacao' then 'Enviada para autorização'
    when 'a_agendar' then 'Pronta para agendar'
    when 'agendada' then 'Cirurgia agendada'
    when 'realizada' then 'Cirurgia realizada'
    when 'negada' then 'Autorização negada'
    when 'desistencia' then 'Paciente desistiu' end;
  perform public.notificar(new.medico_id, rotulo || ': ' || coalesce(pac, ''),
    case when new.etapa = 'agendada' then 'Data: ' || coalesce(to_char(new.data_cirurgia, 'DD/MM/YYYY'), 'a definir') else null end,
    '/cirurgias?id=' || new.id);
  return null;
end $$;

drop trigger if exists cirurgias_notifica on public.cirurgias;
create trigger cirurgias_notifica after insert or update on public.cirurgias
  for each row execute function public.cirurgia_notifica();

-- ---------------------------------------------------------------------
-- Auditoria
-- ---------------------------------------------------------------------
create table if not exists public.auditoria (
  id           bigint generated always as identity primary key,
  tabela       text not null,
  registro_id  text,
  acao         text not null,
  usuario_id   uuid,
  antes        jsonb,
  depois       jsonb,
  em           timestamptz not null default now()
);

create or replace function public.audita() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.auditoria (tabela, registro_id, acao, usuario_id, antes, depois)
  values (
    tg_table_name,
    coalesce(to_jsonb(new), to_jsonb(old)) ->> (case when tg_table_name = 'cirurgia_valores' then 'cirurgia_id' else 'id' end),
    tg_op,
    auth.uid(),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['profiles', 'atendimentos', 'caixa_fechamentos', 'despesas', 'notas_fiscais',
                           'cirurgias', 'cirurgia_valores', 'procedimentos', 'precos_convenio', 'config']
  loop
    execute format('drop trigger if exists %I_audita on public.%I', t, t);
    execute format('create trigger %I_audita after insert or update or delete on public.%I
                    for each row execute function public.audita()', t, t);
  end loop;
end $$;

-- =====================================================================
-- PERMISSÕES (Row Level Security)
-- =====================================================================
alter table public.config                   enable row level security;
alter table public.profiles                 enable row level security;
alter table public.convenios                enable row level security;
alter table public.procedimentos            enable row level security;
alter table public.precos_convenio          enable row level security;
alter table public.origens                  enable row level security;
alter table public.categorias_atendimento   enable row level security;
alter table public.tipos_pendencia          enable row level security;
alter table public.categorias_despesa       enable row level security;
alter table public.hospitais                enable row level security;
alter table public.procedimentos_cirurgicos enable row level security;
alter table public.pacientes                enable row level security;
alter table public.atendimentos             enable row level security;
alter table public.caixa_fechamentos        enable row level security;
alter table public.pendencias               enable row level security;
alter table public.notas_fiscais            enable row level security;
alter table public.mensagens                enable row level security;
alter table public.despesas                 enable row level security;
alter table public.cirurgias                enable row level security;
alter table public.cirurgia_valores         enable row level security;
alter table public.anexos                   enable row level security;
alter table public.notificacoes             enable row level security;
alter table public.auditoria                enable row level security;

-- Remove políticas antigas (permite rodar o arquivo de novo)
do $$
declare r record;
begin
  for r in select policyname, tablename from pg_policies where schemaname = 'public' loop
    execute format('drop policy %I on public.%I', r.policyname, r.tablename);
  end loop;
end $$;

-- Config: todos leem, gestor altera
create policy config_ler on public.config for select using (public.usuario_ativo());
create policy config_gestor on public.config for update using (public.eh_gestor()) with check (public.eh_gestor());

-- Perfis
create policy profiles_ler on public.profiles for select
  using (id = auth.uid() or public.usuario_ativo());
create policy profiles_editar on public.profiles for update
  using (id = auth.uid() or public.eh_gestor()) with check (id = auth.uid() or public.eh_gestor());
create policy profiles_excluir on public.profiles for delete using (public.eh_gestor());

-- Cadastros: todos os ativos leem; gestor mantém
do $$
declare t text;
begin
  foreach t in array array['convenios', 'procedimentos', 'precos_convenio', 'origens', 'tipos_pendencia',
                           'hospitais', 'procedimentos_cirurgicos', 'mensagens', 'categorias_atendimento']
  loop
    execute format('create policy %I_ler on public.%I for select using (public.usuario_ativo())', t, t);
    execute format('create policy %I_gestor on public.%I for all using (public.eh_gestor()) with check (public.eh_gestor())', t, t);
  end loop;
end $$;

create policy categorias_despesa_ler on public.categorias_despesa for select using (public.ve_financeiro());
create policy categorias_despesa_gestor on public.categorias_despesa for all
  using (public.eh_gestor()) with check (public.eh_gestor());

-- Pacientes: equipe e profissionais usam
create policy pacientes_ler on public.pacientes for select using (public.usuario_ativo());
create policy pacientes_criar on public.pacientes for insert with check (public.usuario_ativo());
create policy pacientes_editar on public.pacientes for update using (public.usuario_ativo()) with check (public.usuario_ativo());
create policy pacientes_excluir on public.pacientes for delete using (public.eh_gestor());

-- Atendimentos
--   gestor/financeiro: tudo
--   profissional: os próprios
--   secretária: somente o que ELA lançou HOJE (sem totais da clínica)
create policy atendimentos_ler on public.atendimentos for select using (
  public.ve_financeiro()
  or profissional_id = auth.uid()
  or (criado_por = auth.uid() and data = public.hoje() and public.usuario_ativo())
);
create policy atendimentos_criar on public.atendimentos for insert with check (
  criado_por = auth.uid()
  and (public.eh_equipe() or (public.usuario_ativo() and profissional_id = auth.uid()))
);
create policy atendimentos_editar on public.atendimentos for update using (
  public.ve_financeiro() or (criado_por = auth.uid() and data = public.hoje() and public.usuario_ativo())
) with check (
  public.ve_financeiro() or (criado_por = auth.uid() and data = public.hoje())
);
create policy atendimentos_excluir on public.atendimentos for delete using (
  public.eh_gestor() or (criado_por = auth.uid() and data = public.hoje() and public.usuario_ativo())
);

-- Caixa
create policy caixa_ler on public.caixa_fechamentos for select
  using (public.ve_financeiro() or (usuario_id = auth.uid() and public.usuario_ativo()));
create policy caixa_criar on public.caixa_fechamentos for insert
  with check (usuario_id = auth.uid() and public.eh_equipe() and conferido = false);
create policy caixa_editar on public.caixa_fechamentos for update
  using (public.ve_financeiro() or (usuario_id = auth.uid() and data = public.hoje() and not conferido))
  with check (public.ve_financeiro() or (usuario_id = auth.uid() and conferido = false));
create policy caixa_excluir on public.caixa_fechamentos for delete using (public.eh_gestor());

-- Pendências
create policy pendencias_ler on public.pendencias for select using (
  public.meu_papel() in ('gestor', 'secretaria')
  or (public.usuario_ativo() and (profissional_id = auth.uid() or criado_por = auth.uid()))
);
create policy pendencias_criar on public.pendencias for insert
  with check (public.usuario_ativo() and criado_por = auth.uid());
create policy pendencias_editar on public.pendencias for update using (
  public.meu_papel() in ('gestor', 'secretaria')
  or (public.usuario_ativo() and (profissional_id = auth.uid() or criado_por = auth.uid()))
);
create policy pendencias_excluir on public.pendencias for delete
  using (public.eh_gestor() or (criado_por = auth.uid() and public.usuario_ativo()));

-- Notas fiscais: equipe administrativa
create policy nf_ler on public.notas_fiscais for select using (public.eh_equipe());
create policy nf_criar on public.notas_fiscais for insert with check (public.eh_equipe() and criado_por = auth.uid());
create policy nf_editar on public.notas_fiscais for update using (public.eh_equipe()) with check (public.eh_equipe());
create policy nf_excluir on public.notas_fiscais for delete using (public.eh_gestor());

-- Despesas: somente gestor e financeiro
create policy despesas_tudo on public.despesas for all
  using (public.ve_financeiro()) with check (public.ve_financeiro());

-- Cirurgias: equipe vê todas; médico vê as suas
create policy cirurgias_ler on public.cirurgias for select
  using (public.eh_equipe() or (public.usuario_ativo() and medico_id = auth.uid()));
create policy cirurgias_criar on public.cirurgias for insert with check (
  criado_por = auth.uid() and (public.eh_equipe() or (public.usuario_ativo() and medico_id = auth.uid()))
);
create policy cirurgias_editar on public.cirurgias for update
  using (public.eh_equipe() or (public.usuario_ativo() and medico_id = auth.uid()))
  with check (public.eh_equipe() or (public.usuario_ativo() and medico_id = auth.uid()));
create policy cirurgias_excluir on public.cirurgias for delete using (public.eh_gestor());

-- Valores das cirurgias: gestor/financeiro; médico vê os seus
create policy cir_valores_ler on public.cirurgia_valores for select using (
  public.ve_financeiro()
  or exists (select 1 from public.cirurgias c where c.id = cirurgia_id and c.medico_id = auth.uid() and public.usuario_ativo())
);
create policy cir_valores_escrever on public.cirurgia_valores for all
  using (public.ve_financeiro()) with check (public.ve_financeiro());

-- Anexos: quem enxerga o registro, enxerga o arquivo
create or replace function public.pode_ver_entidade(ent text, ent_id uuid) returns boolean
language plpgsql stable security invoker set search_path = public as $$
begin
  return case ent
    when 'pendencia'   then exists (select 1 from public.pendencias where id = ent_id)
    when 'nota_fiscal' then exists (select 1 from public.notas_fiscais where id = ent_id)
    when 'cirurgia'    then exists (select 1 from public.cirurgias where id = ent_id)
    when 'despesa'     then exists (select 1 from public.despesas where id = ent_id)
    else false end;
end $$;

create policy anexos_ler on public.anexos for select using (public.pode_ver_entidade(entidade, entidade_id));
create policy anexos_criar on public.anexos for insert with check (
  enviado_por = auth.uid() and public.usuario_ativo() and public.pode_ver_entidade(entidade, entidade_id)
  and path like entidade || '/' || entidade_id::text || '/%'
);
create policy anexos_excluir on public.anexos for delete using (
  public.pode_ver_entidade(entidade, entidade_id) and (enviado_por = auth.uid() or public.eh_gestor())
);

-- Notificações: cada um vê as suas
create policy notif_ler on public.notificacoes for select using (usuario_id = auth.uid());
create policy notif_editar on public.notificacoes for update using (usuario_id = auth.uid()) with check (usuario_id = auth.uid());
create policy notif_excluir on public.notificacoes for delete using (usuario_id = auth.uid());

-- Auditoria: somente gestor
create policy auditoria_ler on public.auditoria for select using (public.eh_gestor());

-- =====================================================================
-- STORAGE: bucket privado "anexos"
-- Caminho: <entidade>/<id do registro>/<arquivo>
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('anexos', 'anexos', false, 20971520)
on conflict (id) do update set public = false, file_size_limit = 20971520;

drop policy if exists anexos_storage_ler on storage.objects;
drop policy if exists anexos_storage_enviar on storage.objects;
drop policy if exists anexos_storage_excluir on storage.objects;

create policy anexos_storage_ler on storage.objects for select to authenticated using (
  bucket_id = 'anexos'
  and public.usuario_ativo()
  and public.pode_ver_entidade((storage.foldername(name))[1], ((storage.foldername(name))[2])::uuid)
);
create policy anexos_storage_enviar on storage.objects for insert to authenticated with check (
  bucket_id = 'anexos'
  and public.usuario_ativo()
  and public.pode_ver_entidade((storage.foldername(name))[1], ((storage.foldername(name))[2])::uuid)
);
create policy anexos_storage_excluir on storage.objects for delete to authenticated using (
  bucket_id = 'anexos'
  and public.usuario_ativo()
  and public.pode_ver_entidade((storage.foldername(name))[1], ((storage.foldername(name))[2])::uuid)
);

-- Notificações em tempo real
do $$ begin
  alter publication supabase_realtime add table public.notificacoes;
exception when others then null; end $$;

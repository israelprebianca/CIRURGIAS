-- =====================================================================
-- 03_planos_e_pendencias.sql
-- • Planos de acompanhamento (modelos padrão + vendas + consultas usadas)
-- • Pendências com status Pendente / Em resolução / Resolvido para todos os perfis
-- • Link para o Controle Cirúrgico (aplicativo separado, não é alterado)
-- Execute depois de 01_schema.sql e 02_dados_iniciais.sql. Pode rodar de novo sem problema.
-- =====================================================================

-- ---------- Config: link do Controle Cirúrgico ----------
alter table public.config add column if not exists link_controle_cirurgico text;

-- ---------- Pendências: novo status "em_resolucao" ----------
alter table public.pendencias drop constraint if exists pendencias_status_check;
alter table public.pendencias add constraint pendencias_status_check
  check (status in ('aberta', 'em_resolucao', 'resolvida', 'cancelada'));
alter table public.pendencias add column if not exists em_resolucao_em timestamptz;

create or replace function public.pendencia_resolucao() returns trigger
language plpgsql as $$
begin
  if new.status = 'resolvida' and old.status is distinct from 'resolvida' then
    new.resolvido_por := auth.uid();
    new.resolvido_em := now();
    new.ciente_em := null;
  elsif new.status in ('aberta', 'em_resolucao') and old.status in ('resolvida', 'cancelada') then
    new.resolvido_por := null;
    new.resolvido_em := null;
  end if;
  if new.status = 'em_resolucao' and old.status is distinct from 'em_resolucao' then
    new.em_resolucao_em := now();
  end if;
  new.criado_por := old.criado_por;
  return new;
end $$;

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
  elsif new.status = 'em_resolucao' and old.status is distinct from 'em_resolucao' then
    perform public.notificar(new.criado_por,
      'Pendência em resolução: ' || new.tipo,
      coalesce(new.paciente_nome || ' — ', '') || coalesce(quem, '?') || ' está resolvendo',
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

-- Pendências: todos os perfis veem as que são PARA si ou que criaram
drop policy if exists pendencias_ler on public.pendencias;
create policy pendencias_ler on public.pendencias for select using (
  public.meu_papel() in ('gestor', 'secretaria')
  or (public.usuario_ativo() and (profissional_id = auth.uid() or criado_por = auth.uid()))
);

-- ---------- Atendimentos: categoria/tipo/forma "plano" ----------
alter table public.atendimentos drop constraint if exists atendimentos_categoria_check;
alter table public.atendimentos add constraint atendimentos_categoria_check
  check (categoria in ('consulta', 'retorno', 'dor', 'regenerativa', 'exame', 'outro', 'plano'));
alter table public.atendimentos drop constraint if exists atendimentos_tipo_check;
alter table public.atendimentos add constraint atendimentos_tipo_check
  check (tipo in ('particular', 'convenio', 'cortesia', 'plano'));
alter table public.atendimentos drop constraint if exists atendimentos_forma_pagamento_check;
alter table public.atendimentos add constraint atendimentos_forma_pagamento_check
  check (forma_pagamento in ('pix', 'dinheiro', 'debito', 'credito', 'boleto', 'transferencia', 'convenio', 'cortesia', 'plano'));

-- ---------- Planos de acompanhamento ----------
create table if not exists public.planos_modelo (
  id              uuid primary key default gen_random_uuid(),
  nome            text not null,
  descricao       text,                 -- o que está incluído
  qtd_consultas   int not null default 1 check (qtd_consultas >= 0),
  duracao_dias    int not null default 90 check (duracao_dias > 0),
  valor           numeric(12,2),
  ativo           boolean not null default true,
  ordem           int not null default 0,
  created_at      timestamptz not null default now()
);

create table if not exists public.planos (
  id               uuid primary key default gen_random_uuid(),
  paciente_id      uuid not null references public.pacientes (id),
  modelo_id        uuid references public.planos_modelo (id),
  nome             text not null,
  descricao        text,
  profissional_id  uuid not null references public.profiles (id),
  data_venda       date not null default public.hoje(),
  data_inicio      date not null default public.hoje(),
  data_fim         date not null,
  qtd_consultas    int not null check (qtd_consultas >= 0),
  valor            numeric(12,2) not null default 0 check (valor >= 0),
  forma_pagamento  text check (forma_pagamento in ('pix', 'dinheiro', 'debito', 'credito', 'boleto', 'transferencia', 'cortesia')),
  parcelas         int not null default 1 check (parcelas between 1 and 24),
  status           text not null default 'ativo' check (status in ('ativo', 'concluido', 'cancelado')),
  observacoes      text,
  atendimento_id   uuid references public.atendimentos (id) on delete set null, -- lançamento financeiro da venda
  vendido_por      uuid not null default auth.uid() references public.profiles (id),
  created_at       timestamptz not null default now(),
  constraint plano_datas check (data_fim >= data_inicio)
);
create index if not exists planos_paciente_idx on public.planos (paciente_id, status);

-- Consultas usadas do plano
create table if not exists public.plano_usos (
  id              uuid primary key default gen_random_uuid(),
  plano_id        uuid not null references public.planos (id) on delete cascade,
  data            date not null default public.hoje(),
  atendimento_id  uuid references public.atendimentos (id) on delete cascade,
  observacao      text,
  registrado_por  uuid not null default auth.uid() references public.profiles (id),
  created_at      timestamptz not null default now()
);
create index if not exists plano_usos_plano_idx on public.plano_usos (plano_id);

alter table public.atendimentos add column if not exists plano_id uuid references public.planos (id) on delete set null;

-- Venda do plano entra no financeiro como um atendimento (categoria "plano")
create or replace function public.plano_lanca_venda() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  at_id uuid;
begin
  if new.valor > 0 and new.atendimento_id is null then
    insert into public.atendimentos (data, paciente_id, profissional_id, descricao, categoria, tipo, valor,
                                     forma_pagamento, parcelas, observacoes, criado_por, plano_id)
    values (new.data_venda, new.paciente_id, new.profissional_id, 'Plano: ' || new.nome, 'plano', 'particular',
            new.valor, coalesce(new.forma_pagamento, 'pix'), new.parcelas, 'Venda de plano de acompanhamento',
            new.vendido_por, new.id)
    returning id into at_id;
    update public.planos set atendimento_id = at_id where id = new.id;
  end if;
  return null;
end $$;

drop trigger if exists planos_lanca_venda on public.planos;
create trigger planos_lanca_venda after insert on public.planos
  for each row execute function public.plano_lanca_venda();

-- Atendimento "pelo plano" registra uma consulta usada (uma por dia)
create or replace function public.atendimento_usa_plano() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.plano_id is not null and new.tipo = 'plano'
     and not exists (select 1 from public.plano_usos where plano_id = new.plano_id and data = new.data) then
    insert into public.plano_usos (plano_id, data, atendimento_id, registrado_por)
    values (new.plano_id, new.data, new.id, new.criado_por);
  end if;
  return null;
end $$;

drop trigger if exists atendimentos_usa_plano on public.atendimentos;
create trigger atendimentos_usa_plano after insert on public.atendimentos
  for each row execute function public.atendimento_usa_plano();

-- Resumo por plano: consultas usadas e restantes
create or replace view public.planos_resumo with (security_invoker = true) as
select p.*,
       (select count(*) from public.plano_usos u where u.plano_id = p.id)::int as usadas,
       greatest(p.qtd_consultas - (select count(*) from public.plano_usos u where u.plano_id = p.id), 0)::int as restantes
from public.planos p;

-- Auditoria
drop trigger if exists planos_audita on public.planos;
create trigger planos_audita after insert or update or delete on public.planos
  for each row execute function public.audita();
drop trigger if exists plano_usos_audita on public.plano_usos;
create trigger plano_usos_audita after insert or update or delete on public.plano_usos
  for each row execute function public.audita();

-- Permissões
alter table public.planos_modelo enable row level security;
alter table public.planos        enable row level security;
alter table public.plano_usos    enable row level security;

drop policy if exists planos_modelo_ler on public.planos_modelo;
drop policy if exists planos_modelo_gestor on public.planos_modelo;
create policy planos_modelo_ler on public.planos_modelo for select using (public.usuario_ativo());
create policy planos_modelo_gestor on public.planos_modelo for all using (public.eh_gestor()) with check (public.eh_gestor());

drop policy if exists planos_ler on public.planos;
drop policy if exists planos_criar on public.planos;
drop policy if exists planos_editar on public.planos;
drop policy if exists planos_excluir on public.planos;
create policy planos_ler on public.planos for select
  using (public.eh_equipe() or (public.usuario_ativo() and profissional_id = auth.uid()));
create policy planos_criar on public.planos for insert
  with check (public.eh_equipe() and vendido_por = auth.uid());
create policy planos_editar on public.planos for update
  using (public.eh_equipe()) with check (public.eh_equipe());
create policy planos_excluir on public.planos for delete using (public.eh_gestor());

drop policy if exists plano_usos_ler on public.plano_usos;
drop policy if exists plano_usos_criar on public.plano_usos;
drop policy if exists plano_usos_excluir on public.plano_usos;
create policy plano_usos_ler on public.plano_usos for select
  using (exists (select 1 from public.planos p where p.id = plano_id));
create policy plano_usos_criar on public.plano_usos for insert
  with check (public.usuario_ativo() and registrado_por = auth.uid() and exists (select 1 from public.planos p where p.id = plano_id));
create policy plano_usos_excluir on public.plano_usos for delete
  using (public.eh_equipe() and exists (select 1 from public.planos p where p.id = plano_id));

grant select on public.planos_resumo to authenticated;

-- Exemplos de planos padrão (edite em Configurações → Planos padrão)
insert into public.planos_modelo (nome, descricao, qtd_consultas, duracao_dias, ordem)
select v.nome, v.descricao, v.qtd, v.dias, v.ordem
from (values
  ('Acompanhamento trimestral', 'Consultas de acompanhamento durante 3 meses', 3, 90, 1),
  ('Acompanhamento semestral', 'Consultas de acompanhamento durante 6 meses', 6, 180, 2)
) as v(nome, descricao, qtd, dias, ordem)
where not exists (select 1 from public.planos_modelo);

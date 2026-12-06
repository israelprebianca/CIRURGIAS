-- =====================================================================
-- 05 — Leads e relatório de marketing, mensagens editáveis pela secretária
-- Rode depois do 04_rastreio.sql. Pode rodar de novo sem problema.
-- =====================================================================

-- Canais de entrada pedidos pela clínica
insert into public.origens (nome, pede_quem, ordem) values
  ('Site', false, 3), ('Facebook', false, 4), ('Rádio', false, 7)
on conflict (nome) do nothing;
update public.origens set ordem = 1 where nome = 'Instagram';
update public.origens set ordem = 2 where nome = 'Google';
update public.origens set ordem = 5 where nome = 'Indicação de paciente';
update public.origens set ordem = 6 where nome = 'Indicação médica';

-- Dados de lead no cadastro do paciente
alter table public.pacientes add column if not exists campanha text;      -- anúncio/campanha/post
alter table public.pacientes add column if not exists interesse text;     -- o que procurou (ex.: PRP joelho)
alter table public.pacientes add column if not exists situacao_lead text not null default 'novo';
alter table public.pacientes drop constraint if exists pacientes_situacao_lead_check;
alter table public.pacientes add constraint pacientes_situacao_lead_check
  check (situacao_lead in ('novo', 'agendou', 'sem_interesse'));
create index if not exists pacientes_created_idx on public.pacientes (created_at);

-- Relatório de leads: um registro por paciente cadastrado no período.
-- Faturamento só aparece para gestor e financeiro.
drop function if exists public.marketing_leads(date, date);
create function public.marketing_leads(inicio date, fim date)
returns table (
  paciente_id uuid, nome text, telefone text, cadastrado_em date, origem text, indicado_por text,
  campanha text, interesse text, situacao_lead text, primeira_consulta date, atendimentos int,
  faturamento numeric, criado_por uuid
)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.telefone, (p.created_at at time zone 'America/Sao_Paulo')::date,
         coalesce(o.nome, 'Não informado'), p.indicado_por, p.campanha, p.interesse, p.situacao_lead,
         a.primeira, coalesce(a.qtd, 0)::int,
         case when public.ve_financeiro() then coalesce(a.valor, 0) end,
         p.criado_por
  from public.pacientes p
  left join public.origens o on o.id = p.origem_id
  left join lateral (
    select min(x.data) primeira, count(*) qtd, sum(x.valor) valor
    from public.atendimentos x where x.paciente_id = p.id
  ) a on true
  where public.eh_equipe()
    and (p.created_at at time zone 'America/Sao_Paulo')::date between inicio and fim
  order by p.created_at desc
$$;
revoke all on function public.marketing_leads(date, date) from public, anon;
grant execute on function public.marketing_leads(date, date) to authenticated;

-- Mensagens: secretária também cria e edita modelos (excluir continua só com o gestor)
drop policy if exists mensagens_equipe_criar on public.mensagens;
drop policy if exists mensagens_equipe_editar on public.mensagens;
create policy mensagens_equipe_criar on public.mensagens for insert
  with check (public.meu_papel() in ('gestor', 'secretaria'));
create policy mensagens_equipe_editar on public.mensagens for update
  using (public.meu_papel() in ('gestor', 'secretaria')) with check (public.meu_papel() in ('gestor', 'secretaria'));

-- Exemplo de plano padrão por procedimento
insert into public.planos_modelo (nome, descricao, qtd_consultas, duracao_dias, valor, ordem)
select 'PRP — 3 sessões', '3 sessões de PRP com reavaliação', 3, 120, null, 10
where not exists (select 1 from public.planos_modelo where nome ilike 'PRP%');

-- Atualiza o cache da API
notify pgrst, 'reload schema';

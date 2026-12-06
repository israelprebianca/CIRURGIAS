-- =====================================================================
-- 04_rastreio.sql: rastreio de pacientes que não retornaram
-- Regras (dias configuráveis em Configurações):
--   • sem_retorno      : última consulta particular há 45+ dias sem voltar
--   • pos_procedimento : fez procedimento de dor / medicina regenerativa há 30+ dias sem reavaliação
--   • plano_encerrado  : plano de acompanhamento terminou e não foi renovado
-- Contatos registrados tiram o paciente da lista conforme o resultado.
-- Execute depois do 03. Pode rodar de novo sem problema.
-- =====================================================================

alter table public.config add column if not exists rastreio_dias int not null default 45;
alter table public.config add column if not exists rastreio_proc_dias int not null default 30;
alter table public.config add column if not exists rastreio_incluir_convenio boolean not null default false;
alter table public.config add column if not exists rastreio_reaparece_dias int not null default 7;

create table if not exists public.contatos_rastreio (
  id           uuid primary key default gen_random_uuid(),
  paciente_id  uuid not null references public.pacientes (id) on delete cascade,
  motivo       text,
  canal        text not null default 'whatsapp' check (canal in ('whatsapp', 'ligacao', 'outro')),
  resultado    text not null check (resultado in ('agendou', 'sem_resposta', 'retornar_depois', 'nao_quer', 'numero_errado', 'outro')),
  retornar_em  date,
  observacao   text,
  usuario_id   uuid not null default auth.uid() references public.profiles (id),
  created_at   timestamptz not null default now()
);
create index if not exists contatos_rastreio_pac_idx on public.contatos_rastreio (paciente_id, created_at desc);

alter table public.contatos_rastreio enable row level security;
drop policy if exists contatos_ler on public.contatos_rastreio;
drop policy if exists contatos_criar on public.contatos_rastreio;
drop policy if exists contatos_excluir on public.contatos_rastreio;
create policy contatos_ler on public.contatos_rastreio for select using (public.usuario_ativo());
create policy contatos_criar on public.contatos_rastreio for insert
  with check (public.usuario_ativo() and usuario_id = auth.uid());
create policy contatos_excluir on public.contatos_rastreio for delete
  using (public.eh_gestor() or (usuario_id = auth.uid() and created_at > now() - interval '1 day'));

-- ---------------------------------------------------------------------
-- Lista de rastreio. Não expõe valores (a secretária pode usar).
-- Médico vê apenas pacientes cujo último atendimento foi com ele.
-- ---------------------------------------------------------------------
drop function if exists public.rastreio_pacientes();
create or replace function public.rastreio_pacientes()
returns table (
  paciente_id uuid, nome text, telefone text,
  ultima_data date, dias int, ultimo_procedimento text, ultima_categoria text, ultimo_tipo text,
  profissional_id uuid, visitas int, motivo text,
  plano_nome text, plano_fim date,
  ultimo_contato_em timestamptz, ultimo_contato_resultado text, ultimo_contato_obs text, tentativas int
)
language sql stable security definer set search_path = public as $$
  with cfg as (select * from public.config where id = 1),
  ult as (
    select distinct on (a.paciente_id)
           a.paciente_id, a.data, a.descricao, a.categoria, a.tipo, a.profissional_id
      from public.atendimentos a
     where a.paciente_id is not null and a.categoria <> 'plano'
     order by a.paciente_id, a.data desc, a.created_at desc
  ),
  vis as (
    select paciente_id, count(distinct data)::int as visitas
      from public.atendimentos where paciente_id is not null and categoria <> 'plano'
     group by paciente_id
  ),
  -- último plano de cada paciente (não cancelado)
  pl as (
    select distinct on (paciente_id) paciente_id, nome, data_fim, status, profissional_id
      from public.planos where status <> 'cancelado'
     order by paciente_id, data_fim desc
  ),
  candidatos as (
    -- plano encerrado: tem prioridade sobre as demais regras
    select pl.paciente_id, 'plano_encerrado'::text as motivo, 1 as ordem
      from pl
     where pl.data_fim < public.hoje() and pl.data_fim >= public.hoje() - 180
    union all
    select u.paciente_id,
           case when exists (select 1 from public.categorias_atendimento k where k.chave = u.categoria and k.reavaliacao) then 'pos_procedimento' else 'sem_retorno' end,
           2
      from ult u, cfg
     where (u.tipo in ('particular', 'plano') or (cfg.rastreio_incluir_convenio and u.tipo = 'convenio'))
       and u.data <= public.hoje() - case when exists (select 1 from public.categorias_atendimento k where k.chave = u.categoria and k.reavaliacao)
                                          then cfg.rastreio_proc_dias else cfg.rastreio_dias end
  ),
  escolhido as (
    select distinct on (paciente_id) paciente_id, motivo from candidatos order by paciente_id, ordem
  ),
  contato as (
    select distinct on (c.paciente_id) c.paciente_id, c.created_at, c.resultado, c.observacao, c.retornar_em
      from public.contatos_rastreio c
     order by c.paciente_id, c.created_at desc
  )
  select p.id, p.nome, p.telefone,
         u.data, (public.hoje() - u.data)::int, u.descricao, u.categoria, u.tipo,
         coalesce(u.profissional_id, pl.profissional_id), coalesce(v.visitas, 0),
         e.motivo, pl.nome, pl.data_fim,
         ct.created_at, ct.resultado, ct.observacao,
         (select count(*)::int from public.contatos_rastreio c2
           where c2.paciente_id = p.id and c2.created_at::date >= coalesce(u.data, '1900-01-01'))
    from escolhido e
    join public.pacientes p on p.id = e.paciente_id
    left join ult u on u.paciente_id = p.id
    left join vis v on v.paciente_id = p.id
    left join pl on pl.paciente_id = p.id
    left join contato ct on ct.paciente_id = p.id
    cross join cfg
   where (public.eh_equipe() or (public.usuario_ativo() and coalesce(u.profissional_id, pl.profissional_id) = auth.uid()))
     -- não tem plano ativo em andamento
     and not exists (select 1 from public.planos x where x.paciente_id = p.id and x.status = 'ativo' and x.data_fim >= public.hoje())
     -- plano encerrado só entra se não voltou depois do fim do plano
     and (e.motivo <> 'plano_encerrado' or u.data is null or u.data <= pl.data_fim)
     -- regras do último contato (só valem se o contato foi depois da última visita)
     and (
       ct.created_at is null
       or ct.created_at::date < coalesce(u.data, '1900-01-01')
       or (ct.resultado = 'sem_resposta' and ct.created_at < now() - make_interval(days => cfg.rastreio_reaparece_dias))
       or (ct.resultado = 'retornar_depois' and coalesce(ct.retornar_em, public.hoje()) <= public.hoje())
       or (ct.resultado = 'agendou' and ct.created_at < now() - interval '30 days')
       or (ct.resultado = 'outro' and ct.created_at < now() - make_interval(days => cfg.rastreio_reaparece_dias))
     )
   order by (public.hoje() - u.data) nulls last
$$;

-- Contatos feitos e retornos conseguidos (mês corrente)
drop function if exists public.rastreio_resumo();
create or replace function public.rastreio_resumo()
returns table (contatos int, pacientes_contatados int, agendaram int, retornaram int)
language sql stable security definer set search_path = public as $$
  select count(*)::int,
         count(distinct c.paciente_id)::int,
         count(distinct c.paciente_id) filter (where c.resultado = 'agendou')::int,
         count(distinct c.paciente_id) filter (where exists (
           select 1 from public.atendimentos a
            where a.paciente_id = c.paciente_id and a.data >= c.created_at::date and a.categoria <> 'plano'))::int
    from public.contatos_rastreio c
   where c.created_at >= date_trunc('month', now() at time zone public.fuso())
     and public.usuario_ativo()
$$;

grant execute on function public.rastreio_pacientes() to authenticated;
grant execute on function public.rastreio_resumo() to authenticated;

-- Mensagens de WhatsApp do rastreio (editáveis no menu Mensagens)
insert into public.mensagens (categoria, titulo, texto, ordem)
select v.categoria, v.titulo, v.texto, v.ordem
from (values
('Rastreio', 'Rastreio: sem retorno',
'Olá, {paciente}! Aqui é da {clinica} 😊

O {medico} pediu para saber como você está desde a sua última consulta. A dor melhorou?

Se quiser, posso verificar um horário para uma consulta de reavaliação. Assim ele acompanha sua evolução e ajusta o tratamento, se for preciso.', 70),
('Rastreio', 'Rastreio: pós-procedimento',
'Olá, {paciente}! Tudo bem? Aqui é da {clinica}.

Já faz algumas semanas do seu procedimento e o {medico} gostaria de saber como você está. Como está a dor?

A reavaliação é importante para ver o resultado e planejar os próximos passos. Posso agendar um horário para você?', 71),
('Rastreio', 'Rastreio: plano encerrado',
'Olá, {paciente}! Aqui é da {clinica} 😊

Seu plano de acompanhamento terminou e queremos saber como você está. Para manter os resultados, podemos renovar o acompanhamento com o {medico}.

Quer que eu te passe as opções e já reserve seu próximo horário?', 72)
) as v(categoria, titulo, texto, ordem)
where not exists (select 1 from public.mensagens m where m.categoria = 'Rastreio');

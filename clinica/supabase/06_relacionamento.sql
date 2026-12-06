-- =====================================================================
-- 06 — Relacionamento com o paciente (mais rastreios)
--   • Leads que ainda não agendaram (entram na lista de Rastreio)
--   • Orçamentos de procedimento em aberto
--   • Pesquisa de satisfação (NPS) e pedido de avaliação no Google
--   • Aniversariantes
--   • Agradecimento a quem indicou
-- Rode depois do 05. Pode rodar de novo sem problema.
-- =====================================================================

alter table public.config add column if not exists link_avaliacao_google text;
alter table public.config add column if not exists nps_dias int not null default 2;
alter table public.config add column if not exists lead_dias int not null default 2;
alter table public.config add column if not exists orcamento_dias int not null default 3;

alter table public.pacientes add column if not exists data_nascimento date;
alter table public.pacientes add column if not exists aniversario_msg_ano int;
alter table public.pacientes add column if not exists indicacao_agradecida_em timestamptz;

-- ---------------------------------------------------------------------
-- Orçamentos de procedimento
-- ---------------------------------------------------------------------
create table if not exists public.orcamentos (
  id               uuid primary key default gen_random_uuid(),
  paciente_id      uuid not null references public.pacientes (id) on delete cascade,
  profissional_id  uuid references public.profiles (id),
  descricao        text not null,
  valor            numeric(12,2),
  data             date not null default public.hoje(),
  status           text not null default 'aberto' check (status in ('aberto', 'fechado', 'perdido')),
  motivo_perda     text,
  proximo_contato  date,
  ultimo_contato_em timestamptz,
  contatos         int not null default 0,
  observacoes      text,
  fechado_em       date,
  criado_por       uuid default auth.uid() references public.profiles (id),
  created_at       timestamptz not null default now()
);
create index if not exists orcamentos_status_idx on public.orcamentos (status, data);

create or replace function public.orcamento_status() returns trigger
language plpgsql as $$
begin
  if new.status <> 'aberto' and (tg_op = 'INSERT' or old.status = 'aberto') then new.fechado_em := public.hoje(); end if;
  if new.status = 'aberto' then new.fechado_em := null; new.motivo_perda := null; end if;
  return new;
end $$;
drop trigger if exists orcamentos_status on public.orcamentos;
create trigger orcamentos_status before insert or update on public.orcamentos
  for each row execute function public.orcamento_status();

alter table public.orcamentos enable row level security;
drop policy if exists orcamentos_ler on public.orcamentos;
drop policy if exists orcamentos_criar on public.orcamentos;
drop policy if exists orcamentos_editar on public.orcamentos;
drop policy if exists orcamentos_excluir on public.orcamentos;
create policy orcamentos_ler on public.orcamentos for select
  using (public.eh_equipe() or (public.usuario_ativo() and profissional_id = auth.uid()));
create policy orcamentos_criar on public.orcamentos for insert with check (public.usuario_ativo());
create policy orcamentos_editar on public.orcamentos for update
  using (public.eh_equipe() or (public.usuario_ativo() and profissional_id = auth.uid()))
  with check (public.eh_equipe() or (public.usuario_ativo() and profissional_id = auth.uid()));
create policy orcamentos_excluir on public.orcamentos for delete using (public.eh_gestor() or criado_por = auth.uid());

-- ---------------------------------------------------------------------
-- Pesquisa de satisfação (NPS: nota de 0 a 10)
-- ---------------------------------------------------------------------
create table if not exists public.pesquisas_satisfacao (
  id               uuid primary key default gen_random_uuid(),
  paciente_id      uuid not null references public.pacientes (id) on delete cascade,
  atendimento_id   uuid references public.atendimentos (id) on delete set null,
  profissional_id  uuid references public.profiles (id),
  enviada_em       timestamptz not null default now(),
  nota             int check (nota between 0 and 10),
  comentario       text,
  respondida_em    timestamptz,
  pediu_avaliacao  boolean not null default false,
  usuario_id       uuid default auth.uid() references public.profiles (id),
  created_at       timestamptz not null default now()
);
create index if not exists pesquisas_pac_idx on public.pesquisas_satisfacao (paciente_id, enviada_em desc);

create or replace function public.pesquisa_resposta() returns trigger
language plpgsql security definer set search_path = public as $$
declare g record; nome_p text;
begin
  if new.nota is not null and (tg_op = 'INSERT' or old.nota is distinct from new.nota) then
    new.respondida_em := coalesce(new.respondida_em, now());
    if new.nota <= 6 then
      select nome into nome_p from public.pacientes where id = new.paciente_id;
      for g in select id from public.profiles where papel = 'gestor' and ativo loop
        perform public.notificar(g.id, 'Paciente insatisfeito: nota ' || new.nota,
          coalesce(nome_p, 'Paciente') || coalesce(' — ' || new.comentario, ''), '/rastreio?aba=nps');
      end loop;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists pesquisas_resposta on public.pesquisas_satisfacao;
create trigger pesquisas_resposta before insert or update on public.pesquisas_satisfacao
  for each row execute function public.pesquisa_resposta();

alter table public.pesquisas_satisfacao enable row level security;
drop policy if exists pesquisas_ler on public.pesquisas_satisfacao;
drop policy if exists pesquisas_criar on public.pesquisas_satisfacao;
drop policy if exists pesquisas_editar on public.pesquisas_satisfacao;
drop policy if exists pesquisas_excluir on public.pesquisas_satisfacao;
create policy pesquisas_ler on public.pesquisas_satisfacao for select
  using (public.eh_equipe() or (public.usuario_ativo() and profissional_id = auth.uid()));
create policy pesquisas_criar on public.pesquisas_satisfacao for insert with check (public.eh_equipe());
create policy pesquisas_editar on public.pesquisas_satisfacao for update using (public.eh_equipe()) with check (public.eh_equipe());
create policy pesquisas_excluir on public.pesquisas_satisfacao for delete using (public.eh_gestor());

-- Quem deve receber a pesquisa: atendidos há nps_dias (até +7 dias), sem pesquisa nos últimos 90 dias
drop function if exists public.nps_para_enviar();
create function public.nps_para_enviar()
returns table (paciente_id uuid, nome text, telefone text, atendimento_id uuid, data date, descricao text, profissional_id uuid)
language sql stable security definer set search_path = public as $$
  select distinct on (a.paciente_id) a.paciente_id, p.nome, p.telefone, a.id, a.data, a.descricao, a.profissional_id
    from public.atendimentos a
    join public.pacientes p on p.id = a.paciente_id
    cross join (select nps_dias from public.config where id = 1) c
   where public.eh_equipe()
     and a.categoria <> 'plano'
     and a.data between public.hoje() - c.nps_dias - 7 and public.hoje() - c.nps_dias
     and not exists (select 1 from public.pesquisas_satisfacao s
                      where s.paciente_id = a.paciente_id and s.enviada_em > now() - interval '90 days')
   order by a.paciente_id, a.data desc
$$;
revoke all on function public.nps_para_enviar() from public, anon;
grant execute on function public.nps_para_enviar() to authenticated;

-- ---------------------------------------------------------------------
-- Indicações a agradecer: paciente indicado que já consultou
-- ---------------------------------------------------------------------
drop function if exists public.indicacoes_para_agradecer();
create function public.indicacoes_para_agradecer()
returns table (paciente_id uuid, nome text, indicado_por text, origem text, primeira_consulta date,
               indicador_id uuid, indicador_telefone text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.indicado_por, o.nome, a.primeira, ind.id, ind.telefone
    from public.pacientes p
    left join public.origens o on o.id = p.origem_id
    join lateral (select min(x.data) primeira from public.atendimentos x where x.paciente_id = p.id) a on a.primeira is not null
    -- tenta achar quem indicou entre os pacientes (só se o nome for único)
    left join lateral (
      select (array_agg(q.id))[1] id, (array_agg(q.telefone))[1] telefone
        from public.pacientes q
       where lower(trim(q.nome)) = lower(trim(p.indicado_por)) and q.id <> p.id
      having count(*) = 1
    ) ind on true
   where public.eh_equipe()
     and nullif(trim(p.indicado_por), '') is not null
     and p.indicacao_agradecida_em is null
     and a.primeira >= public.hoje() - 120
   order by a.primeira desc
$$;
revoke all on function public.indicacoes_para_agradecer() from public, anon;
grant execute on function public.indicacoes_para_agradecer() to authenticated;

-- ---------------------------------------------------------------------
-- Contato de rastreio atualiza a situação do lead
-- ---------------------------------------------------------------------
create or replace function public.contato_atualiza_lead() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.atendimentos a where a.paciente_id = new.paciente_id) then
    if new.resultado = 'agendou' then
      update public.pacientes set situacao_lead = 'agendou' where id = new.paciente_id;
    elsif new.resultado in ('nao_quer', 'numero_errado') then
      update public.pacientes set situacao_lead = 'sem_interesse' where id = new.paciente_id;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists contatos_atualiza_lead on public.contatos_rastreio;
create trigger contatos_atualiza_lead after insert on public.contatos_rastreio
  for each row execute function public.contato_atualiza_lead();

-- ---------------------------------------------------------------------
-- Lista de rastreio (substitui a do 04) + leads sem agendamento
-- ---------------------------------------------------------------------
drop function if exists public.rastreio_pacientes();
create function public.rastreio_pacientes()
returns table (
  paciente_id uuid, nome text, telefone text,
  ultima_data date, dias int, ultimo_procedimento text, ultima_categoria text, ultimo_tipo text,
  profissional_id uuid, visitas int, motivo text,
  plano_nome text, plano_fim date,
  ultimo_contato_em timestamptz, ultimo_contato_resultado text, ultimo_contato_obs text, tentativas int,
  cadastrado_em date, origem text, interesse text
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
  pl as (
    select distinct on (paciente_id) paciente_id, nome, data_fim, status, profissional_id
      from public.planos where status <> 'cancelado'
     order by paciente_id, data_fim desc
  ),
  candidatos as (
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
    union all
    -- lead: cadastrado, nunca consultou, ainda "novo contato"
    select p.id, 'lead_sem_agendamento', 3
      from public.pacientes p, cfg
     where p.situacao_lead = 'novo'
       and (p.created_at at time zone public.fuso())::date between public.hoje() - 60 and public.hoje() - cfg.lead_dias
       and not exists (select 1 from public.atendimentos a where a.paciente_id = p.id)
       and not exists (select 1 from public.planos x where x.paciente_id = p.id)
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
         u.data, coalesce(public.hoje() - u.data, public.hoje() - (p.created_at at time zone public.fuso())::date)::int,
         u.descricao, u.categoria, u.tipo,
         coalesce(u.profissional_id, pl.profissional_id), coalesce(v.visitas, 0),
         e.motivo, pl.nome, pl.data_fim,
         ct.created_at, ct.resultado, ct.observacao,
         (select count(*)::int from public.contatos_rastreio c2
           where c2.paciente_id = p.id and c2.created_at::date >= coalesce(u.data, '1900-01-01')),
         (p.created_at at time zone public.fuso())::date, o.nome, p.interesse
    from escolhido e
    join public.pacientes p on p.id = e.paciente_id
    left join public.origens o on o.id = p.origem_id
    left join ult u on u.paciente_id = p.id
    left join vis v on v.paciente_id = p.id
    left join pl on pl.paciente_id = p.id
    left join contato ct on ct.paciente_id = p.id
    cross join cfg
   where (public.eh_equipe() or (public.usuario_ativo() and coalesce(u.profissional_id, pl.profissional_id) = auth.uid()))
     and not exists (select 1 from public.planos x where x.paciente_id = p.id and x.status = 'ativo' and x.data_fim >= public.hoje())
     and (e.motivo <> 'plano_encerrado' or u.data is null or u.data <= pl.data_fim)
     and (
       ct.created_at is null
       or ct.created_at::date < coalesce(u.data, '1900-01-01')
       or (ct.resultado = 'sem_resposta' and ct.created_at < now() - make_interval(days => cfg.rastreio_reaparece_dias))
       or (ct.resultado = 'retornar_depois' and coalesce(ct.retornar_em, public.hoje()) <= public.hoje())
       or (ct.resultado = 'agendou' and ct.created_at < now() - interval '30 days')
       or (ct.resultado = 'outro' and ct.created_at < now() - make_interval(days => cfg.rastreio_reaparece_dias))
     )
   order by e.motivo = 'lead_sem_agendamento' desc, (public.hoje() - u.data) nulls last
$$;
grant execute on function public.rastreio_pacientes() to authenticated;

-- ---------------------------------------------------------------------
-- Mensagens (editáveis no menu Mensagens)
-- ---------------------------------------------------------------------
insert into public.mensagens (categoria, titulo, texto, ordem)
select v.categoria, v.titulo, v.texto, v.ordem
from (values
('Rastreio', 'Rastreio: lead sem agendamento',
'Olá, {paciente}! Aqui é da {clinica} 😊

Você entrou em contato com a gente há alguns dias. Conseguiu resolver? Se ainda estiver com dor, posso ver um horário com o {medico} para você.

Fico à disposição para tirar qualquer dúvida.', 73),
('Rastreio', 'Rastreio: orçamento em aberto',
'Olá, {paciente}! Aqui é da {clinica}.

Passando para saber se ficou alguma dúvida sobre o {procedimento} que o {medico} indicou. Posso explicar como funciona, as formas de pagamento ou já reservar uma data para você.', 74),
('Relacionamento', 'Pesquisa de satisfação',
'Olá, {paciente}! Aqui é da {clinica} 😊

Queremos saber como foi seu atendimento. De 0 a 10, quanto você recomendaria a clínica para um amigo ou familiar?

Se quiser, conte também o que podemos melhorar. Sua opinião é muito importante para nós!', 80),
('Relacionamento', 'Pedido de avaliação no Google',
'Que bom saber disso, {paciente}! Muito obrigado 🙏

Se puder, deixe sua avaliação no Google. Leva menos de 1 minuto e ajuda outras pessoas com dor a encontrarem a clínica:
{link}', 81),
('Relacionamento', 'Aniversário',
'Feliz aniversário, {paciente}! 🎉

Toda a equipe da {clinica} e o {medico} desejam um novo ano com muita saúde e sem dor. Conte sempre com a gente!', 82),
('Relacionamento', 'Agradecimento por indicação',
'Olá, {paciente}! Aqui é da {clinica} 😊

Queremos agradecer de coração por indicar {indicado} para o {medico}. A sua confiança é o maior reconhecimento do nosso trabalho. Muito obrigado!', 83)
) as v(categoria, titulo, texto, ordem)
where not exists (select 1 from public.mensagens m where m.titulo = v.titulo);

notify pgrst, 'reload schema';

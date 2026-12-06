-- =====================================================================
-- 08 — Personalização: o sistema deixa de ter dados fixos de uma clínica
--   • Identidade em Configurações: nome, médico principal, cidade, cor, logo, fuso horário
--   • Categorias de atendimento editáveis (com "gera reavaliação" no rastreio)
--   • Mensagens usam {clinica} e {medico}
--   • Cadastro seguro: só o e-mail do dono vira gestor; equipe entra por convite
-- Rode depois do 07. Pode rodar de novo sem problema.
-- =====================================================================

-- ---------- Identidade ----------
alter table public.config add column if not exists medico_principal text;
alter table public.config add column if not exists cidade text;
alter table public.config add column if not exists cor_primaria text not null default '#185FA5';
alter table public.config add column if not exists logo text;
alter table public.config add column if not exists fuso text not null default 'America/Sao_Paulo';
alter table public.config add column if not exists email_dono text;

-- Instalação que já existia (Clínica da Dor Medianeira): mantém o médico principal
update public.config set medico_principal = 'Dr. Israel'
 where id = 1 and medico_principal is null and nome_clinica = 'Clínica da Dor Medianeira';

create or replace function public.fuso() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select fuso from public.config where id = 1), 'America/Sao_Paulo')
$$;
create or replace function public.hoje() returns date
language sql stable as $$ select (now() at time zone public.fuso())::date $$;

-- Nome, cor e logo para telas sem login (entrada e pesquisa de satisfação)
drop function if exists public.marca_publica();
create function public.marca_publica()
returns table (nome text, cor text, logo text)
language sql stable security definer set search_path = public as $$
  select nome_clinica, cor_primaria, logo from public.config where id = 1
$$;
revoke all on function public.marca_publica() from public;
grant execute on function public.marca_publica() to anon, authenticated;

-- ---------- Categorias de atendimento ----------
create table if not exists public.categorias_atendimento (
  chave        text primary key default substr(md5(random()::text), 1, 10),
  nome         text not null,
  reavaliacao  boolean not null default false,
  ordem        int not null default 0,
  ativo        boolean not null default true,
  sistema      boolean not null default false
);
insert into public.categorias_atendimento (chave, nome, reavaliacao, ordem, sistema) values
  ('consulta', 'Consulta', false, 1, false),
  ('retorno', 'Retorno', false, 2, false),
  ('exame', 'Exame', false, 5, false),
  ('outro', 'Outros', false, 99, false),
  ('plano', 'Plano de acompanhamento', false, 900, true)
on conflict (chave) do nothing;
-- categorias já usadas nesta instalação
insert into public.categorias_atendimento (chave, nome, reavaliacao, ordem)
select c, case c when 'dor' then 'Procedimento de dor' when 'regenerativa' then 'Medicina regenerativa' else initcap(c) end,
       c in ('dor', 'regenerativa'), 3
  from (select categoria c from public.procedimentos union select categoria from public.atendimentos) u
on conflict (chave) do nothing;
update public.categorias_atendimento set nome = 'Exame (ultrassom)'
 where chave = 'exame' and nome = 'Exame' and exists (select 1 from public.categorias_atendimento where chave = 'regenerativa');

alter table public.procedimentos drop constraint if exists procedimentos_categoria_check;
alter table public.atendimentos  drop constraint if exists atendimentos_categoria_check;
alter table public.procedimentos drop constraint if exists procedimentos_categoria_fkey;
alter table public.atendimentos  drop constraint if exists atendimentos_categoria_fkey;
alter table public.procedimentos add constraint procedimentos_categoria_fkey
  foreign key (categoria) references public.categorias_atendimento (chave) on update cascade;
alter table public.atendimentos add constraint atendimentos_categoria_fkey
  foreign key (categoria) references public.categorias_atendimento (chave) on update cascade;

alter table public.categorias_atendimento enable row level security;
drop policy if exists categorias_atendimento_ler on public.categorias_atendimento;
drop policy if exists categorias_atendimento_gestor on public.categorias_atendimento;
create policy categorias_atendimento_ler on public.categorias_atendimento for select using (public.usuario_ativo());
create policy categorias_atendimento_gestor on public.categorias_atendimento for all
  using (public.eh_gestor() and not sistema) with check (public.eh_gestor() and not sistema);

-- ---------- Mensagens com {clinica} e {medico} ----------
update public.mensagens m set
  titulo = replace(replace(m.titulo, c.medico_principal, '{medico}'), c.nome_clinica, '{clinica}'),
  texto  = replace(replace(m.texto,  c.medico_principal, '{medico}'), c.nome_clinica, '{clinica}')
from public.config c
where c.id = 1 and coalesce(c.medico_principal, '') <> ''
  and (m.texto like '%' || c.medico_principal || '%' or m.texto like '%' || c.nome_clinica || '%'
       or m.titulo like '%' || c.medico_principal || '%');

-- ---------- Convites e cadastro do dono ----------
create table if not exists public.convites (
  email       text primary key,
  nome        text,
  papel       public.papel not null,
  atende      boolean not null default false,
  criado_por  uuid default auth.uid() references public.profiles (id),
  created_at  timestamptz not null default now(),
  usado_em    timestamptz
);
alter table public.convites enable row level security;
drop policy if exists convites_gestor on public.convites;
create policy convites_gestor on public.convites for all using (public.eh_gestor()) with check (public.eh_gestor());

create or replace function public.convite_minusculo() returns trigger language plpgsql as $$
begin new.email := lower(trim(new.email)); return new; end $$;
drop trigger if exists convites_minusculo on public.convites;
create trigger convites_minusculo before insert or update on public.convites
  for each row execute function public.convite_minusculo();

-- Novo cadastro:
--   • e-mail com convite → entra já liberado, com o perfil do convite
--   • e-mail do dono (Configurações) → gestor, se ainda não houver gestor
--   • sem e-mail do dono definido: o primeiro cadastro vira gestor (instalação nova)
--   • demais → aguardam liberação
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cv public.convites;
  dono text;
  papel_novo public.papel;
  ativo_novo boolean := false;
  atende_novo boolean := false;
begin
  select lower(trim(email_dono)) into dono from public.config where id = 1;
  select * into cv from public.convites where email = lower(trim(new.email)) and usado_em is null;
  if found then
    papel_novo := cv.papel; ativo_novo := true; atende_novo := cv.atende;
    update public.convites set usado_em = now() where email = cv.email;
  elsif not exists (select 1 from public.profiles where papel = 'gestor')
        and ((dono is not null and dono = lower(new.email)) or (dono is null and not exists (select 1 from public.profiles))) then
    papel_novo := 'gestor'; ativo_novo := true; atende_novo := true;
  end if;
  insert into public.profiles (id, nome, email, papel, ativo, atende)
  values (
    new.id,
    coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), cv.nome, split_part(new.email, '@', 1)),
    new.email, papel_novo, ativo_novo, atende_novo
  );
  return new;
end $$;

-- ---------- Rastreio: "pós-procedimento" segue a marcação da categoria ----------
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

drop function if exists public.marketing_leads(date, date);
create function public.marketing_leads(inicio date, fim date)
returns table (
  paciente_id uuid, nome text, telefone text, cadastrado_em date, origem text, indicado_por text,
  campanha text, interesse text, situacao_lead text, primeira_consulta date, atendimentos int,
  faturamento numeric, criado_por uuid
)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.telefone, (p.created_at at time zone public.fuso())::date,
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
    and (p.created_at at time zone public.fuso())::date between inicio and fim
  order by p.created_at desc
$$;
revoke all on function public.marketing_leads(date, date) from public, anon;
grant execute on function public.marketing_leads(date, date) to authenticated;

notify pgrst, 'reload schema';

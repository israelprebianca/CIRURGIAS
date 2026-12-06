-- =====================================================================
-- 07 — Pesquisa de satisfação por link
-- O paciente recebe pelo WhatsApp um link e responde numa página da clínica,
-- sem login. A nota cai direto no sistema.
-- Rode depois do 06. Pode rodar de novo sem problema.
-- =====================================================================

alter table public.pesquisas_satisfacao add column if not exists token uuid not null default gen_random_uuid();
create unique index if not exists pesquisas_token_idx on public.pesquisas_satisfacao (token);
alter table public.pesquisas_satisfacao add column if not exists respondida_pelo_link boolean not null default false;

-- Dados mínimos para a página pública (só o primeiro nome do paciente)
drop function if exists public.pesquisa_publica(uuid);
create function public.pesquisa_publica(t uuid)
returns table (primeiro_nome text, clinica text, respondida boolean, expirada boolean)
language sql stable security definer set search_path = public as $$
  select split_part(trim(p.nome), ' ', 1), c.nome_clinica, s.nota is not null,
         s.enviada_em < now() - interval '30 days'
    from public.pesquisas_satisfacao s
    join public.pacientes p on p.id = s.paciente_id
    cross join (select nome_clinica from public.config where id = 1) c
   where s.token = t
$$;

-- Grava a resposta (uma vez, até 30 dias após o envio). Devolve o link do Google para notas 9–10.
drop function if exists public.responder_pesquisa(uuid, int, text);
create function public.responder_pesquisa(t uuid, nota int, comentario text)
returns text
language plpgsql security definer set search_path = public as $$
declare s public.pesquisas_satisfacao;
begin
  if nota is null or nota < 0 or nota > 10 then raise exception 'Nota inválida'; end if;
  select * into s from public.pesquisas_satisfacao where token = t for update;
  if not found then raise exception 'Pesquisa não encontrada'; end if;
  if s.nota is not null then raise exception 'Esta pesquisa já foi respondida'; end if;
  if s.enviada_em < now() - interval '30 days' then raise exception 'Este link expirou'; end if;
  update public.pesquisas_satisfacao
     set nota = responder_pesquisa.nota,
         comentario = nullif(left(trim(responder_pesquisa.comentario), 1000), ''),
         respondida_pelo_link = true
   where id = s.id;
  if nota >= 9 then
    return (select link_avaliacao_google from public.config where id = 1);
  end if;
  return null;
end $$;

-- Paciente clicou em "Avaliar no Google"
drop function if exists public.pesquisa_clicou_google(uuid);
create function public.pesquisa_clicou_google(t uuid)
returns void language sql security definer set search_path = public as $$
  update public.pesquisas_satisfacao set pediu_avaliacao = true where token = t and nota >= 9;
$$;

revoke all on function public.pesquisa_publica(uuid) from public;
revoke all on function public.responder_pesquisa(uuid, int, text) from public;
revoke all on function public.pesquisa_clicou_google(uuid) from public;
grant execute on function public.pesquisa_publica(uuid) to anon, authenticated;
grant execute on function public.responder_pesquisa(uuid, int, text) to anon, authenticated;
grant execute on function public.pesquisa_clicou_google(uuid) to anon, authenticated;

-- Mensagem da pesquisa passa a levar o link
update public.mensagens
   set texto = 'Olá, {paciente}! Aqui é da Clínica da Dor Medianeira 😊

Queremos saber como foi seu atendimento. Responda em 10 segundos pelo link:
{link}

Sua opinião é muito importante para nós!'
 where titulo = 'Pesquisa de satisfação' and texto not like '%{link}%';

notify pgrst, 'reload schema';

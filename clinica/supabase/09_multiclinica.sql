-- =====================================================================
-- 09 — Várias clínicas no mesmo sistema (multiclínica)
-- Um só site e um só banco para todas as clínicas. Cada registro pertence a
-- uma clínica e o próprio banco impede que uma clínica veja dados de outra.
--
-- Rode UMA vez, depois do 08 (e do arquivo de modelo da sua clínica, se usar).
-- Os dados que já existem passam a pertencer à clínica atual.
-- Depois do 09, NÃO rode de novo os arquivos 01 a 08 nem os modelos:
-- as próximas mudanças virão em arquivos novos (10, 11…).
-- =====================================================================

-- ---------- Clínicas ----------
create table if not exists public.clinicas (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null,
  ativa        boolean not null default true,     -- false = acesso suspenso
  plano        text not null default 'teste',
  teste_ate    date,
  observacoes  text,                              -- anotações do administrador da plataforma
  created_at   timestamptz not null default now()
);

alter table public.profiles add column if not exists clinica_id uuid references public.clinicas (id) on delete cascade;
alter table public.profiles add column if not exists admin_plataforma boolean not null default false;
create index if not exists profiles_clinica_idx on public.profiles (clinica_id);

-- Clínica do usuário logado
create or replace function public.minha_clinica() returns uuid
language sql stable security definer set search_path = public as $$
  select clinica_id from public.profiles where id = auth.uid()
$$;

-- Perfil só vale se a clínica estiver ativa
create or replace function public.meu_papel() returns public.papel
language sql stable security definer set search_path = public as $$
  select p.papel from public.profiles p join public.clinicas c on c.id = p.clinica_id and c.ativa
   where p.id = auth.uid() and p.ativo
$$;
create or replace function public.usuario_ativo() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.profiles p join public.clinicas c on c.id = p.clinica_id and c.ativa
                  where p.id = auth.uid() and p.ativo and p.papel is not null)
$$;
create or replace function public.eh_admin_plataforma() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select admin_plataforma from public.profiles where id = auth.uid()), false)
$$;

-- ---------- Marca cada tabela com a clínica ----------
do $$
declare
  t text;
  cid uuid;
  tabelas text[] := array['config', 'convenios', 'categorias_atendimento', 'procedimentos', 'precos_convenio', 'origens',
    'tipos_pendencia', 'categorias_despesa', 'hospitais', 'procedimentos_cirurgicos', 'pacientes', 'atendimentos',
    'caixa_fechamentos', 'pendencias', 'notas_fiscais', 'mensagens', 'despesas', 'cirurgias', 'cirurgia_valores',
    'anexos', 'notificacoes', 'auditoria', 'planos_modelo', 'planos', 'plano_usos', 'contatos_rastreio', 'orcamentos',
    'pesquisas_satisfacao', 'convites'];
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'public' and table_name = 'pacientes' and column_name = 'clinica_id') then
    raise notice 'O 09 já foi aplicado neste banco.';
    return;
  end if;

  if exists (select 1 from public.profiles) then
    -- instalação em uso: tudo o que existe vira a primeira clínica
    insert into public.clinicas (nome, plano)
    values (coalesce((select nome_clinica from public.config limit 1), 'Minha Clínica'), 'fundador')
    returning id into cid;
    update public.profiles set clinica_id = cid;
  else
    -- instalação nova: as listas iniciais serão criadas para cada clínica ao se cadastrar
    execute 'truncate ' || (select string_agg('public.' || quote_ident(x), ', ') from unnest(tabelas) x) || ' cascade';
  end if;

  foreach t in array tabelas loop
    execute format('alter table public.%I add column clinica_id uuid references public.clinicas (id) on delete cascade', t);
    if cid is not null then
      execute format('update public.%I set clinica_id = %L', t, cid);
    end if;
    if t <> 'auditoria' then
      execute format('alter table public.%I alter column clinica_id set not null', t);
    end if;
    execute format('alter table public.%I alter column clinica_id set default public.minha_clinica()', t);
    execute format('create index if not exists %I on public.%I (clinica_id)', t || '_clinica_idx', t);
  end loop;
end $$;

-- Fuso da clínica do usuário
create or replace function public.fuso() returns text
language sql stable security definer set search_path = public as $$
  select coalesce((select fuso from public.config where clinica_id = public.minha_clinica()), 'America/Sao_Paulo')
$$;

-- Isolamento: política RESTRITIVA (soma-se às permissões de cada perfil).
-- Mesmo um gestor só enxerga e grava registros da própria clínica.
do $$
declare t text;
begin
  foreach t in array array['config', 'convenios', 'categorias_atendimento', 'procedimentos', 'precos_convenio', 'origens',
    'tipos_pendencia', 'categorias_despesa', 'hospitais', 'procedimentos_cirurgicos', 'pacientes', 'atendimentos',
    'caixa_fechamentos', 'pendencias', 'notas_fiscais', 'mensagens', 'despesas', 'cirurgias', 'cirurgia_valores',
    'anexos', 'notificacoes', 'auditoria', 'planos_modelo', 'planos', 'plano_usos', 'contatos_rastreio', 'orcamentos',
    'pesquisas_satisfacao', 'convites']
  loop
    execute format('drop policy if exists isola_clinica on public.%I', t);
    execute format('create policy isola_clinica on public.%I as restrictive for all
                    using (clinica_id = public.minha_clinica()) with check (clinica_id = public.minha_clinica())', t);
  end loop;
end $$;

drop policy if exists isola_clinica on public.profiles;
create policy isola_clinica on public.profiles as restrictive for all
  using (id = auth.uid() or clinica_id = public.minha_clinica())
  with check (id = auth.uid() or clinica_id = public.minha_clinica());

alter table public.clinicas enable row level security;
drop policy if exists clinicas_ler on public.clinicas;
create policy clinicas_ler on public.clinicas for select
  using (id = public.minha_clinica() or public.eh_admin_plataforma());

-- ---------- Chaves e nomes únicos por clínica ----------
alter table public.config drop constraint if exists config_id_check;
alter table public.config drop constraint if exists config_pkey;
alter table public.config add primary key (clinica_id);

alter table public.convenios          drop constraint if exists convenios_nome_key;
alter table public.origens            drop constraint if exists origens_nome_key;
alter table public.tipos_pendencia    drop constraint if exists tipos_pendencia_nome_key;
alter table public.categorias_despesa drop constraint if exists categorias_despesa_nome_key;
alter table public.hospitais          drop constraint if exists hospitais_nome_key;
alter table public.convenios          add constraint convenios_nome_key unique (clinica_id, nome);
alter table public.origens            add constraint origens_nome_key unique (clinica_id, nome);
alter table public.tipos_pendencia    add constraint tipos_pendencia_nome_key unique (clinica_id, nome);
alter table public.categorias_despesa add constraint categorias_despesa_nome_key unique (clinica_id, nome);
alter table public.hospitais          add constraint hospitais_nome_key unique (clinica_id, nome);

-- categoria: a mesma chave (ex.: "consulta") existe em cada clínica
alter table public.procedimentos drop constraint if exists procedimentos_categoria_fkey;
alter table public.atendimentos  drop constraint if exists atendimentos_categoria_fkey;
alter table public.categorias_atendimento drop constraint if exists categorias_atendimento_pkey;
alter table public.categorias_atendimento add primary key (clinica_id, chave);
alter table public.procedimentos add constraint procedimentos_categoria_fkey
  foreign key (clinica_id, categoria) references public.categorias_atendimento (clinica_id, chave) on update cascade;
alter table public.atendimentos add constraint atendimentos_categoria_fkey
  foreign key (clinica_id, categoria) references public.categorias_atendimento (clinica_id, chave) on update cascade;

-- o mesmo e-mail pode ser convidado por clínicas diferentes
alter table public.convites drop constraint if exists convites_pkey;
alter table public.convites add primary key (clinica_id, email);

-- ---------- Listas iniciais de uma clínica nova ----------
create or replace function public.semear_clinica(cid uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.convenios (clinica_id, nome, ordem) values (cid, 'Outros', 99);
  insert into public.origens (clinica_id, nome, pede_quem, ordem) values
    (cid, 'Instagram', 'f', 1),
    (cid, 'Google', 'f', 2),
    (cid, 'Site', 'f', 3),
    (cid, 'Facebook', 'f', 4),
    (cid, 'Indicação de paciente', 't', 5),
    (cid, 'Indicação médica', 't', 6),
    (cid, 'Rádio', 'f', 7),
    (cid, 'Convênio / lista do plano', 'f', 8),
    (cid, 'Fachada / passou em frente', 'f', 9),
    (cid, 'Já era paciente do médico', 'f', 10),
    (cid, 'Outros', 't', 99);
  insert into public.tipos_pendencia (clinica_id, nome, ordem) values
    (cid, 'Receita', 1),
    (cid, 'Atestado', 2),
    (cid, 'Laudo', 3),
    (cid, 'Relatório médico', 4),
    (cid, 'Pedido de exame', 5),
    (cid, 'Retornar ligação do paciente', 6),
    (cid, 'Assinatura de documento', 7),
    (cid, 'Guia / autorização de convênio', 8),
    (cid, 'Outro', 99);
  insert into public.categorias_despesa (clinica_id, nome, ordem) values
    (cid, 'Aluguel / condomínio', 1),
    (cid, 'Folha de pagamento', 2),
    (cid, 'Pró-labore', 3),
    (cid, 'Impostos e taxas', 4),
    (cid, 'Contabilidade', 5),
    (cid, 'Insumos médicos', 6),
    (cid, 'Material de escritório e limpeza', 7),
    (cid, 'Marketing', 8),
    (cid, 'Energia, água, internet e telefone', 9),
    (cid, 'Manutenção', 10),
    (cid, 'Sistemas e software', 11),
    (cid, 'Equipamentos', 12),
    (cid, 'Taxas de cartão / bancárias', 13),
    (cid, 'Outros', 99);
  insert into public.categorias_atendimento (clinica_id, chave, nome, reavaliacao, ordem, sistema) values
    (cid, 'consulta', 'Consulta', 'f', 1, 'f'),
    (cid, 'retorno', 'Retorno', 'f', 2, 'f'),
    (cid, 'procedimento', 'Procedimento', 't', 3, 'f'),
    (cid, 'exame', 'Exame', 'f', 4, 'f'),
    (cid, 'outro', 'Outros', 'f', 99, 'f'),
    (cid, 'plano', 'Plano de acompanhamento', 'f', 900, 't');
  insert into public.procedimentos (clinica_id, nome, categoria, botao_rapido, ordem) values
    (cid, 'Consulta', 'consulta', 't', 1),
    (cid, 'Retorno', 'retorno', 't', 2);
  insert into public.planos_modelo (clinica_id, nome, descricao, qtd_consultas, duracao_dias, ordem) values
    (cid, 'Acompanhamento trimestral', 'Consultas de acompanhamento durante 3 meses', 3, 90, 1),
    (cid, 'Acompanhamento semestral', 'Consultas de acompanhamento durante 6 meses', 6, 180, 2),
    (cid, 'PRP — 3 sessões', '3 sessões de PRP com reavaliação', 3, 120, 10);
  insert into public.mensagens (clinica_id, categoria, titulo, texto, ordem) values
    (cid, 'Apresentação', 'Quem é o {medico}', 'Olá, {paciente}! Que bom falar com você 😊

Quero te apresentar o {medico}, que vai cuidar de você aqui na {clinica}:

👨‍⚕️ [Formação: faculdade de medicina, residência e especialização]
🏅 [Títulos e registros: ex. título de especialista, RQE]
📍 [Experiência: anos de atuação, onde atua/atuou]
🔬 [Técnicas que realiza: ex. procedimentos guiados por ultrassom, medicina regenerativa]

O que nossos pacientes mais valorizam:
✅ Consulta sem pressa, com tempo para ouvir toda a sua história
✅ Diagnóstico e procedimentos com ultrassom no próprio consultório
✅ Plano de tratamento explicado passo a passo, para você entender cada etapa
✅ Acompanhamento próximo depois da consulta

Posso verificar um horário para você?', 1),
    (cid, 'Apresentação', 'Diferenciais da clínica', '{paciente}, aqui na {clinica} o atendimento é focado em encontrar a causa da sua dor, e não apenas aliviar o sintoma.

✅ Avaliação completa com o {medico}
✅ Ultrassom no consultório, muitas vezes já na mesma consulta
✅ Tratamentos modernos para dor e medicina regenerativa
✅ [Outro diferencial: estacionamento, acessibilidade, horários estendidos…]

Quer que eu veja os próximos horários disponíveis?', 2),
    (cid, 'Objeção: preço', 'Achei caro', 'Entendo totalmente, {paciente}. É natural comparar valores.

Na consulta com o {medico} você tem [tempo médio] de atendimento, avaliação completa e, quando indicado, o ultrassom já no consultório. Isso costuma evitar idas e vindas e gastos com tratamentos que não resolvem a causa da dor.

Temos pagamento no Pix, débito ou crédito [em até X vezes]. Quer que eu reserve um horário?', 10),
    (cid, 'Objeção: preço', 'Por que não atende pelo meu convênio?', '{paciente}, hoje atendemos pelos convênios [convênios atendidos]. Para os demais, o atendimento é particular e emitimos nota fiscal e recibo para você solicitar reembolso ao seu plano, se ele oferecer essa opção.

Posso te enviar as informações para o pedido de reembolso?', 11),
    (cid, 'Objeção: indecisão', 'Vou pensar', 'Claro, {paciente}, fique à vontade! Só te conto que a agenda do {medico} costuma preencher com antecedência.

Se quiser, posso deixar um horário pré-reservado para você até [dia], sem compromisso. Assim você não perde a vaga enquanto decide. Pode ser?', 20),
    (cid, 'Objeção: indecisão', 'Retomar contato (sem resposta)', 'Oi, {paciente}! Tudo bem? Passando para saber se você ainda tem interesse em agendar sua avaliação com o {medico}. Ainda temos horários [nesta semana / na próxima]. Posso te ajudar?', 21),
    (cid, 'Objeção: confiança', 'Isso funciona mesmo?', 'Ótima pergunta, {paciente}. Cada caso é avaliado individualmente: na consulta o {medico} examina, pode usar o ultrassom para ver exatamente o que está acontecendo e explica quais são as opções de tratamento para o seu caso, com os benefícios e limitações de cada uma.

Assim você decide com segurança e com todas as informações. Quer agendar essa avaliação?', 30),
    (cid, 'Objeção: confiança', 'Já tentei de tudo', 'Imagino como é cansativo, {paciente}. Muitos pacientes chegam até nós depois de vários tratamentos.

A proposta da avaliação com o {medico} é olhar o seu caso com calma, entender a origem da dor e montar um plano específico para você. Posso reservar um horário?', 31),
    (cid, 'Objeção: medo', 'Medo do procedimento / de agulha', 'É super normal ter esse receio, {paciente}. Os procedimentos são feitos com ultrassom, o que permite ao {medico} enxergar a região em tempo real e ter mais precisão. Antes de qualquer coisa ele explica tudo com calma e tira todas as suas dúvidas; nada é feito sem você estar de acordo.

Quer que eu agende primeiro só a consulta de avaliação?', 40),
    (cid, 'Agendamento', 'Confirmação de consulta', 'Olá, {paciente}! Confirmando sua consulta com o {medico}:

📅 [data] às [horário]
📍 {clinica} — [endereço]

Traga, se tiver, exames anteriores e a lista de medicamentos em uso. Por favor, confirme respondendo esta mensagem 😊', 50),
    (cid, 'Agendamento', 'Orientações para cirurgia', 'Olá, {paciente}! Sua cirurgia está agendada:

📅 [data] às [horário]
🏥 [hospital e endereço]

Orientações:
• Jejum de [X] horas antes do horário marcado
• Leve documento com foto, carteirinha do convênio e exames
• Venha com um acompanhante
• [Medicamentos a suspender, se houver]

Qualquer dúvida, estamos à disposição.', 51),
    (cid, 'Pós-atendimento', 'Pedido de avaliação no Google', '{paciente}, foi um prazer te atender! Se puder, deixe sua opinião sobre o atendimento no Google, isso ajuda muito outras pessoas a nos encontrarem: [link da avaliação]. Obrigado! 🙏', 60),
    (cid, 'Rastreio', 'Rastreio: sem retorno', 'Olá, {paciente}! Aqui é da {clinica} 😊

O {medico} pediu para saber como você está desde a sua última consulta. A dor melhorou?

Se quiser, posso verificar um horário para uma consulta de reavaliação. Assim ele acompanha sua evolução e ajusta o tratamento, se for preciso.', 70),
    (cid, 'Rastreio', 'Rastreio: pós-procedimento', 'Olá, {paciente}! Tudo bem? Aqui é da {clinica}.

Já faz algumas semanas do seu procedimento e o {medico} gostaria de saber como você está. Como está a dor?

A reavaliação é importante para ver o resultado e planejar os próximos passos. Posso agendar um horário para você?', 71),
    (cid, 'Rastreio', 'Rastreio: plano encerrado', 'Olá, {paciente}! Aqui é da {clinica} 😊

Seu plano de acompanhamento terminou e queremos saber como você está. Para manter os resultados, podemos renovar o acompanhamento com o {medico}.

Quer que eu te passe as opções e já reserve seu próximo horário?', 72),
    (cid, 'Rastreio', 'Rastreio: lead sem agendamento', 'Olá, {paciente}! Aqui é da {clinica} 😊

Você entrou em contato com a gente há alguns dias. Conseguiu resolver? Se ainda estiver com dor, posso ver um horário com o {medico} para você.

Fico à disposição para tirar qualquer dúvida.', 73),
    (cid, 'Rastreio', 'Rastreio: orçamento em aberto', 'Olá, {paciente}! Aqui é da {clinica}.

Passando para saber se ficou alguma dúvida sobre o {procedimento} que o {medico} indicou. Posso explicar como funciona, as formas de pagamento ou já reservar uma data para você.', 74),
    (cid, 'Relacionamento', 'Pesquisa de satisfação', 'Olá, {paciente}! Aqui é da {clinica} 😊

Queremos saber como foi seu atendimento. Responda em 10 segundos pelo link:
{link}

Sua opinião é muito importante para nós!', 80),
    (cid, 'Relacionamento', 'Aniversário', 'Feliz aniversário, {paciente}! 🎉

Toda a equipe da {clinica} e o {medico} desejam um novo ano com muita saúde e sem dor. Conte sempre com a gente!', 82),
    (cid, 'Relacionamento', 'Agradecimento por indicação', 'Olá, {paciente}! Aqui é da {clinica} 😊

Queremos agradecer de coração por indicar {indicado} para o {medico}. A sua confiança é o maior reconhecimento do nosso trabalho. Muito obrigado!', 83);
end $$;
revoke all on function public.semear_clinica(uuid) from public, anon, authenticated;

create or replace function public.criar_clinica(nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid;
begin
  insert into public.clinicas (nome, teste_ate) values (trim(nome), current_date + 30) returning id into cid;
  insert into public.config (clinica_id, nome_clinica) values (cid, trim(nome));
  perform public.semear_clinica(cid);
  return cid;
end $$;
revoke all on function public.criar_clinica(text) from public, anon, authenticated;

-- ---------- Cadastro de usuários ----------
-- • e-mail com convite → entra na clínica que convidou, já liberado
-- • "Cadastrar minha clínica" (informa o nome da clínica) → cria a clínica e vira gestor
-- • demais → ficam sem clínica até receberem um convite
create or replace function public.novo_usuario() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  cv public.convites;
  nova_clinica text := nullif(trim(new.raw_user_meta_data ->> 'clinica'), '');
  nome_pessoa text;
  cid uuid;
begin
  select * into cv from public.convites
   where email = lower(trim(new.email)) and usado_em is null
   order by created_at desc limit 1;
  nome_pessoa := coalesce(nullif(new.raw_user_meta_data ->> 'nome', ''), cv.nome, split_part(new.email, '@', 1));
  if cv.email is not null then
    update public.convites set usado_em = now() where clinica_id = cv.clinica_id and email = cv.email;
    insert into public.profiles (id, nome, email, papel, ativo, atende, clinica_id)
    values (new.id, nome_pessoa, new.email, cv.papel, true, cv.atende, cv.clinica_id);
  elsif nova_clinica is not null then
    cid := public.criar_clinica(nova_clinica);
    update public.config set email_dono = lower(new.email) where clinica_id = cid;
    insert into public.profiles (id, nome, email, papel, ativo, atende, clinica_id)
    values (new.id, nome_pessoa, new.email, 'gestor', true, true, cid);
  else
    insert into public.profiles (id, nome, email) values (new.id, nome_pessoa, new.email);
  end if;
  return new;
end $$;

-- Quem já tem login mas ainda não tem clínica: aceitar convite ou cadastrar a própria clínica
create or replace function public.aceitar_convite() returns boolean
language plpgsql security definer set search_path = public as $$
declare cv public.convites; eu public.profiles;
begin
  select * into eu from public.profiles where id = auth.uid();
  if eu.id is null or eu.clinica_id is not null then return false; end if;
  select * into cv from public.convites
   where email = lower(trim(eu.email)) and usado_em is null order by created_at desc limit 1;
  if cv.email is null then return false; end if;
  perform set_config('app.sistema', 'on', true);
  update public.convites set usado_em = now() where clinica_id = cv.clinica_id and email = cv.email;
  update public.profiles set clinica_id = cv.clinica_id, papel = cv.papel, ativo = true, atende = cv.atende
   where id = eu.id;
  return true;
end $$;

create or replace function public.criar_minha_clinica(nome text) returns uuid
language plpgsql security definer set search_path = public as $$
declare cid uuid; eu public.profiles;
begin
  select * into eu from public.profiles where id = auth.uid();
  if eu.id is null then raise exception 'Faça login primeiro.'; end if;
  if eu.clinica_id is not null then raise exception 'Você já faz parte de uma clínica.'; end if;
  if coalesce(trim(nome), '') = '' then raise exception 'Informe o nome da clínica.'; end if;
  cid := public.criar_clinica(nome);
  update public.config set email_dono = lower(eu.email) where clinica_id = cid;
  perform set_config('app.sistema', 'on', true);
  update public.profiles set clinica_id = cid, papel = 'gestor', ativo = true, atende = true where id = eu.id;
  return cid;
end $$;
revoke all on function public.aceitar_convite() from public, anon;
revoke all on function public.criar_minha_clinica(text) from public, anon;
grant execute on function public.aceitar_convite() to authenticated;
grant execute on function public.criar_minha_clinica(text) to authenticated;

-- Ninguém muda a própria clínica nem vira administrador da plataforma pelo sistema
create or replace function public.protege_profile() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null or current_setting('app.sistema', true) = 'on' then
    return new;
  end if;
  if new.clinica_id is distinct from old.clinica_id or new.admin_plataforma is distinct from old.admin_plataforma then
    raise exception 'Não é permitido alterar a clínica ou o acesso de administrador.';
  end if;
  if public.eh_gestor() then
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

-- Cada clínica precisa de pelo menos um gestor ativo
create or replace function public.garante_gestor() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if old.clinica_id is not null
     and exists (select 1 from public.clinicas where id = old.clinica_id)
     and not exists (select 1 from public.profiles where clinica_id = old.clinica_id and papel = 'gestor' and ativo) then
    raise exception 'O sistema precisa de pelo menos um gestor ativo.';
  end if;
  return null;
end $$;

-- ---------- Funções internas que agora olham só a clínica certa ----------
create or replace function public.notificar(destino uuid, titulo text, corpo text, link text)
returns void language sql security definer set search_path = public as $$
  insert into public.notificacoes (usuario_id, titulo, corpo, link, clinica_id)
  select destino, titulo, corpo, link, p.clinica_id
    from public.profiles p
   where p.id = destino and destino is distinct from auth.uid() and p.clinica_id is not null
     and (auth.uid() is null or p.clinica_id = public.minha_clinica());
$$;

create or replace function public.audita() returns trigger
language plpgsql security definer set search_path = public as $$
declare linha jsonb := coalesce(to_jsonb(new), to_jsonb(old));
begin
  insert into public.auditoria (tabela, registro_id, acao, usuario_id, antes, depois, clinica_id)
  values (
    tg_table_name,
    linha ->> (case when tg_table_name = 'cirurgia_valores' then 'cirurgia_id' else 'id' end),
    tg_op,
    auth.uid(),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end,
    coalesce((linha ->> 'clinica_id')::uuid, public.minha_clinica())
  );
  return null;
end $$;

create or replace function public.registrar_uso_mensagem(mensagem uuid) returns void
language sql security definer set search_path = public as $$
  update public.mensagens set usos = usos + 1
   where id = mensagem and clinica_id = public.minha_clinica() and public.usuario_ativo();
$$;

create or replace function public.atendimento_repasse() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.profissional_id is distinct from old.profissional_id then
    select coalesce(p.repasse_percentual, c.repasse_medico_padrao)
      into new.repasse_percentual
      from public.profiles p join public.config c on c.clinica_id = new.clinica_id
     where p.id = new.profissional_id;
  end if;
  if tg_op = 'UPDATE' then
    new.criado_por := old.criado_por;
  end if;
  return new;
end $$;

create or replace function public.plano_lanca_venda() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  at_id uuid;
begin
  if new.valor > 0 and new.atendimento_id is null then
    insert into public.atendimentos (clinica_id, data, paciente_id, profissional_id, descricao, categoria, tipo, valor,
                                     forma_pagamento, parcelas, observacoes, criado_por, plano_id)
    values (new.clinica_id, new.data_venda, new.paciente_id, new.profissional_id, 'Plano: ' || new.nome, 'plano', 'particular',
            new.valor, coalesce(new.forma_pagamento, 'pix'), new.parcelas, 'Venda de plano de acompanhamento',
            new.vendido_por, new.id)
    returning id into at_id;
    update public.planos set atendimento_id = at_id where id = new.id;
  end if;
  return null;
end $$;

create or replace function public.atendimento_usa_plano() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.plano_id is not null and new.tipo = 'plano'
     and not exists (select 1 from public.plano_usos where plano_id = new.plano_id and data = new.data) then
    insert into public.plano_usos (clinica_id, plano_id, data, atendimento_id, registrado_por)
    values (new.clinica_id, new.plano_id, new.data, new.id, new.criado_por);
  end if;
  return null;
end $$;

create or replace function public.contato_atualiza_lead() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.atendimentos a where a.paciente_id = new.paciente_id and a.clinica_id = new.clinica_id) then
    if new.resultado = 'agendou' then
      update public.pacientes set situacao_lead = 'agendou' where id = new.paciente_id and clinica_id = new.clinica_id;
    elsif new.resultado in ('nao_quer', 'numero_errado') then
      update public.pacientes set situacao_lead = 'sem_interesse' where id = new.paciente_id and clinica_id = new.clinica_id;
    end if;
  end if;
  return new;
end $$;

create or replace function public.pesquisa_resposta() returns trigger
language plpgsql security definer set search_path = public as $$
declare g record; nome_p text;
begin
  if new.nota is not null and (tg_op = 'INSERT' or old.nota is distinct from new.nota) then
    new.respondida_em := coalesce(new.respondida_em, now());
    if new.nota <= 6 then
      select nome into nome_p from public.pacientes where id = new.paciente_id and clinica_id = new.clinica_id;
      for g in select id from public.profiles where clinica_id = new.clinica_id and papel = 'gestor' and ativo loop
        perform public.notificar(g.id, 'Paciente insatisfeito: nota ' || new.nota,
          coalesce(nome_p, 'Paciente') || coalesce(' — ' || new.comentario, ''), '/rastreio?aba=nps');
      end loop;
    end if;
  end if;
  return new;
end $$;

-- ---------- Relatórios (rodam com permissão ampliada: filtram a clínica explicitamente) ----------
drop function if exists public.rastreio_resumo();
create function public.rastreio_resumo()
returns table (contatos int, pacientes_contatados int, agendaram int, retornaram int)
language sql stable security definer set search_path = public as $$
  select count(*)::int,
         count(distinct c.paciente_id)::int,
         count(distinct c.paciente_id) filter (where c.resultado = 'agendou')::int,
         count(distinct c.paciente_id) filter (where exists (
           select 1 from public.atendimentos a
            where a.clinica_id = c.clinica_id and a.paciente_id = c.paciente_id
              and a.data >= c.created_at::date and a.categoria <> 'plano'))::int
    from public.contatos_rastreio c
   where c.clinica_id = public.minha_clinica()
     and c.created_at >= date_trunc('month', now() at time zone public.fuso())
     and public.usuario_ativo()
$$;
revoke all on function public.rastreio_resumo() from public, anon;
grant execute on function public.rastreio_resumo() to authenticated;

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
  left join public.origens o on o.id = p.origem_id and o.clinica_id = p.clinica_id
  left join lateral (
    select min(x.data) primeira, count(*) qtd, sum(x.valor) valor
    from public.atendimentos x where x.paciente_id = p.id and x.clinica_id = p.clinica_id
  ) a on true
  where p.clinica_id = public.minha_clinica()
    and public.eh_equipe()
    and (p.created_at at time zone public.fuso())::date between inicio and fim
  order by p.created_at desc
$$;
revoke all on function public.marketing_leads(date, date) from public, anon;
grant execute on function public.marketing_leads(date, date) to authenticated;

drop function if exists public.nps_para_enviar();
create function public.nps_para_enviar()
returns table (paciente_id uuid, nome text, telefone text, atendimento_id uuid, data date, descricao text, profissional_id uuid)
language sql stable security definer set search_path = public as $$
  select distinct on (a.paciente_id) a.paciente_id, p.nome, p.telefone, a.id, a.data, a.descricao, a.profissional_id
    from public.atendimentos a
    join public.pacientes p on p.id = a.paciente_id and p.clinica_id = a.clinica_id
    join public.config c on c.clinica_id = a.clinica_id
   where a.clinica_id = public.minha_clinica()
     and public.eh_equipe()
     and a.categoria <> 'plano'
     and a.data between public.hoje() - c.nps_dias - 7 and public.hoje() - c.nps_dias
     and not exists (select 1 from public.pesquisas_satisfacao s
                      where s.clinica_id = a.clinica_id and s.paciente_id = a.paciente_id
                        and s.enviada_em > now() - interval '90 days')
   order by a.paciente_id, a.data desc
$$;
revoke all on function public.nps_para_enviar() from public, anon;
grant execute on function public.nps_para_enviar() to authenticated;

drop function if exists public.indicacoes_para_agradecer();
create function public.indicacoes_para_agradecer()
returns table (paciente_id uuid, nome text, indicado_por text, origem text, primeira_consulta date,
               indicador_id uuid, indicador_telefone text)
language sql stable security definer set search_path = public as $$
  select p.id, p.nome, p.indicado_por, o.nome, a.primeira, ind.id, ind.telefone
    from public.pacientes p
    left join public.origens o on o.id = p.origem_id and o.clinica_id = p.clinica_id
    join lateral (select min(x.data) primeira from public.atendimentos x
                   where x.paciente_id = p.id and x.clinica_id = p.clinica_id) a on a.primeira is not null
    left join lateral (
      select (array_agg(q.id))[1] id, (array_agg(q.telefone))[1] telefone
        from public.pacientes q
       where q.clinica_id = p.clinica_id and lower(trim(q.nome)) = lower(trim(p.indicado_por)) and q.id <> p.id
      having count(*) = 1
    ) ind on true
   where p.clinica_id = public.minha_clinica()
     and public.eh_equipe()
     and nullif(trim(p.indicado_por), '') is not null
     and p.indicacao_agradecida_em is null
     and a.primeira >= public.hoje() - 120
   order by a.primeira desc
$$;
revoke all on function public.indicacoes_para_agradecer() from public, anon;
grant execute on function public.indicacoes_para_agradecer() to authenticated;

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
  with cfg as (select * from public.config where clinica_id = public.minha_clinica()),
  reav as (select chave from public.categorias_atendimento k, cfg where k.clinica_id = cfg.clinica_id and k.reavaliacao),
  ult as (
    select distinct on (a.paciente_id)
           a.paciente_id, a.data, a.descricao, a.categoria, a.tipo, a.profissional_id
      from public.atendimentos a, cfg
     where a.clinica_id = cfg.clinica_id and a.paciente_id is not null and a.categoria <> 'plano'
     order by a.paciente_id, a.data desc, a.created_at desc
  ),
  vis as (
    select a.paciente_id, count(distinct a.data)::int as visitas
      from public.atendimentos a, cfg
     where a.clinica_id = cfg.clinica_id and a.paciente_id is not null and a.categoria <> 'plano'
     group by a.paciente_id
  ),
  pl as (
    select distinct on (x.paciente_id) x.paciente_id, x.nome, x.data_fim, x.status, x.profissional_id
      from public.planos x, cfg
     where x.clinica_id = cfg.clinica_id and x.status <> 'cancelado'
     order by x.paciente_id, x.data_fim desc
  ),
  candidatos as (
    select pl.paciente_id, 'plano_encerrado'::text as motivo, 1 as ordem
      from pl
     where pl.data_fim < public.hoje() and pl.data_fim >= public.hoje() - 180
    union all
    select u.paciente_id,
           case when u.categoria in (select chave from reav) then 'pos_procedimento' else 'sem_retorno' end,
           2
      from ult u, cfg
     where (u.tipo in ('particular', 'plano') or (cfg.rastreio_incluir_convenio and u.tipo = 'convenio'))
       and u.data <= public.hoje() - case when u.categoria in (select chave from reav)
                                          then cfg.rastreio_proc_dias else cfg.rastreio_dias end
    union all
    -- lead: cadastrado, nunca consultou, ainda "novo contato"
    select p.id, 'lead_sem_agendamento', 3
      from public.pacientes p, cfg
     where p.clinica_id = cfg.clinica_id
       and p.situacao_lead = 'novo'
       and (p.created_at at time zone public.fuso())::date between public.hoje() - 60 and public.hoje() - cfg.lead_dias
       and not exists (select 1 from public.atendimentos a where a.clinica_id = p.clinica_id and a.paciente_id = p.id)
       and not exists (select 1 from public.planos x where x.clinica_id = p.clinica_id and x.paciente_id = p.id)
  ),
  escolhido as (
    select distinct on (paciente_id) paciente_id, motivo from candidatos order by paciente_id, ordem
  ),
  contato as (
    select distinct on (c.paciente_id) c.paciente_id, c.created_at, c.resultado, c.observacao, c.retornar_em
      from public.contatos_rastreio c, cfg
     where c.clinica_id = cfg.clinica_id
     order by c.paciente_id, c.created_at desc
  )
  select p.id, p.nome, p.telefone,
         u.data, coalesce(public.hoje() - u.data, public.hoje() - (p.created_at at time zone public.fuso())::date)::int,
         u.descricao, u.categoria, u.tipo,
         coalesce(u.profissional_id, pl.profissional_id), coalesce(v.visitas, 0),
         e.motivo, pl.nome, pl.data_fim,
         ct.created_at, ct.resultado, ct.observacao,
         (select count(*)::int from public.contatos_rastreio c2
           where c2.clinica_id = p.clinica_id and c2.paciente_id = p.id
             and c2.created_at::date >= coalesce(u.data, '1900-01-01')),
         (p.created_at at time zone public.fuso())::date, o.nome, p.interesse
    from escolhido e
    cross join cfg
    join public.pacientes p on p.id = e.paciente_id and p.clinica_id = cfg.clinica_id
    left join public.origens o on o.id = p.origem_id and o.clinica_id = p.clinica_id
    left join ult u on u.paciente_id = p.id
    left join vis v on v.paciente_id = p.id
    left join pl on pl.paciente_id = p.id
    left join contato ct on ct.paciente_id = p.id
   where (public.eh_equipe() or (public.usuario_ativo() and coalesce(u.profissional_id, pl.profissional_id) = auth.uid()))
     and not exists (select 1 from public.planos x where x.clinica_id = p.clinica_id and x.paciente_id = p.id
                        and x.status = 'ativo' and x.data_fim >= public.hoje())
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
revoke all on function public.rastreio_pacientes() from public, anon;
grant execute on function public.rastreio_pacientes() to authenticated;

-- ---------- Páginas públicas (pesquisa de satisfação) ----------
drop function if exists public.pesquisa_publica(uuid);
create function public.pesquisa_publica(t uuid)
returns table (primeiro_nome text, clinica text, respondida boolean, expirada boolean, cor text, logo text)
language sql stable security definer set search_path = public as $$
  select split_part(trim(p.nome), ' ', 1), c.nome_clinica, s.nota is not null,
         s.enviada_em < now() - interval '30 days', c.cor_primaria, c.logo
    from public.pesquisas_satisfacao s
    join public.pacientes p on p.id = s.paciente_id and p.clinica_id = s.clinica_id
    join public.config c on c.clinica_id = s.clinica_id
   where s.token = t
$$;

create or replace function public.responder_pesquisa(t uuid, nota int, comentario text)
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
    return (select link_avaliacao_google from public.config where clinica_id = s.clinica_id);
  end if;
  return null;
end $$;

revoke all on function public.pesquisa_publica(uuid) from public;
revoke all on function public.responder_pesquisa(uuid, int, text) from public;
grant execute on function public.pesquisa_publica(uuid) to anon, authenticated;
grant execute on function public.responder_pesquisa(uuid, int, text) to anon, authenticated;

-- A tela de entrada é a mesma para todas as clínicas: não expõe mais a marca de nenhuma
drop function if exists public.marca_publica();

-- ---------- Administração da plataforma (você, dono do sistema) ----------
-- Vê as clínicas cadastradas e números de uso, nunca dados de pacientes.
create or replace function public.admin_clinicas()
returns table (id uuid, nome text, ativa boolean, plano text, teste_ate date, observacoes text, created_at timestamptz,
               responsavel text, email text, usuarios int, pacientes int, atendimentos_30d int, ultimo_uso date)
language sql stable security definer set search_path = public as $$
  select c.id, coalesce(cfg.nome_clinica, c.nome), c.ativa, c.plano, c.teste_ate, c.observacoes, c.created_at,
         g.nome, g.email,
         (select count(*)::int from public.profiles p where p.clinica_id = c.id and p.ativo),
         (select count(*)::int from public.pacientes p where p.clinica_id = c.id),
         (select count(*)::int from public.atendimentos a where a.clinica_id = c.id and a.data >= current_date - 30),
         (select max(a.created_at)::date from public.atendimentos a where a.clinica_id = c.id)
    from public.clinicas c
    left join public.config cfg on cfg.clinica_id = c.id
    left join lateral (select p.nome, p.email from public.profiles p
                        where p.clinica_id = c.id and p.papel = 'gestor' order by p.created_at limit 1) g on true
   where public.eh_admin_plataforma()
   order by c.created_at desc
$$;

create or replace function public.admin_atualiza_clinica(c uuid, ativa boolean, plano text, teste_ate date, observacoes text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_admin_plataforma() then raise exception 'Acesso restrito ao administrador da plataforma.'; end if;
  update public.clinicas
     set ativa = admin_atualiza_clinica.ativa, plano = coalesce(nullif(trim(admin_atualiza_clinica.plano), ''), 'teste'),
         teste_ate = admin_atualiza_clinica.teste_ate, observacoes = nullif(trim(admin_atualiza_clinica.observacoes), '')
   where id = c;
end $$;
revoke all on function public.admin_clinicas() from public, anon;
revoke all on function public.admin_atualiza_clinica(uuid, boolean, text, date, text) from public, anon;
grant execute on function public.admin_clinicas() to authenticated;
grant execute on function public.admin_atualiza_clinica(uuid, boolean, text, date, text) to authenticated;

-- ---------- Você como administrador da plataforma ----------
-- Troque pelo SEU e-mail e rode esta linha (pode rodar a qualquer momento):
-- update public.profiles set admin_plataforma = true where email = 'seu.email@exemplo.com';

notify pgrst, 'reload schema';

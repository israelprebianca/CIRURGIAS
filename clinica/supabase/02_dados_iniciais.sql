-- =====================================================================
-- 02_dados_iniciais.sql: listas iniciais (todas editáveis em Configurações)
-- Pode ser executado mais de uma vez sem duplicar.
-- Dados genéricos, servem para qualquer clínica. Os dados próprios de cada clínica
-- (convênios da região, procedimentos, identidade) ficam em supabase/modelos/.
-- =====================================================================

insert into public.convenios (nome, ordem) values
  ('Outros', 99)
on conflict (nome) do nothing;

insert into public.origens (nome, pede_quem, ordem) values
  ('Instagram', false, 1),
  ('Google', false, 2),
  ('Site', false, 3),
  ('Facebook', false, 4),
  ('Indicação de paciente', true, 5),
  ('Indicação médica', true, 6),
  ('Rádio', false, 7),
  ('Convênio / lista do plano', false, 8),
  ('Fachada / passou em frente', false, 9),
  ('Já era paciente do médico', false, 10),
  ('Outros', true, 99)
on conflict (nome) do nothing;

insert into public.tipos_pendencia (nome, ordem) values
  ('Receita', 1), ('Atestado', 2), ('Laudo', 3), ('Relatório médico', 4),
  ('Pedido de exame', 5), ('Retornar ligação do paciente', 6),
  ('Assinatura de documento', 7), ('Guia / autorização de convênio', 8), ('Outro', 99)
on conflict (nome) do nothing;

insert into public.categorias_despesa (nome, ordem) values
  ('Aluguel / condomínio', 1), ('Folha de pagamento', 2), ('Pró-labore', 3),
  ('Impostos e taxas', 4), ('Contabilidade', 5), ('Insumos médicos', 6),
  ('Material de escritório e limpeza', 7), ('Marketing', 8),
  ('Energia, água, internet e telefone', 9), ('Manutenção', 10),
  ('Sistemas e software', 11), ('Equipamentos', 12),
  ('Taxas de cartão / bancárias', 13), ('Outros', 99)
on conflict (nome) do nothing;

-- Categorias de atendimento (renomeie, crie ou desative em Configurações → Categorias)
insert into public.categorias_atendimento (chave, nome, reavaliacao, ordem) values
  ('consulta', 'Consulta', false, 1),
  ('retorno', 'Retorno', false, 2),
  ('procedimento', 'Procedimento', true, 3),
  ('exame', 'Exame', false, 4),
  ('outro', 'Outros', false, 99)
on conflict (chave) do nothing;

-- Procedimentos básicos (cadastre os seus em Configurações → Procedimentos e exames)
insert into public.procedimentos (nome, categoria, botao_rapido, ordem)
select v.nome, v.categoria, true, v.ordem
from (values ('Consulta', 'consulta', 1), ('Retorno', 'retorno', 2)) as v(nome, categoria, ordem)
where not exists (select 1 from public.procedimentos p where p.nome = v.nome);

-- Mensagens de WhatsApp (modelos para revisar e completar)
-- {paciente}, {clinica} e {medico} são trocados na hora de enviar ({clinica} e {medico} vêm de Configurações → Clínica).
-- Trechos entre [colchetes] precisam ser preenchidos pelo gestor.
insert into public.mensagens (categoria, titulo, texto, ordem)
select v.categoria, v.titulo, v.texto, v.ordem
from (values
('Apresentação', 'Quem é o {medico}',
'Olá, {paciente}! Que bom falar com você 😊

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

('Apresentação', 'Diferenciais da clínica',
'{paciente}, aqui na {clinica} o atendimento é focado em encontrar a causa da sua dor, e não apenas aliviar o sintoma.

✅ Avaliação completa com o {medico}
✅ Ultrassom no consultório, muitas vezes já na mesma consulta
✅ Tratamentos modernos para dor e medicina regenerativa
✅ [Outro diferencial: estacionamento, acessibilidade, horários estendidos…]

Quer que eu veja os próximos horários disponíveis?', 2),

('Objeção: preço', 'Achei caro',
'Entendo totalmente, {paciente}. É natural comparar valores.

Na consulta com o {medico} você tem [tempo médio] de atendimento, avaliação completa e, quando indicado, o ultrassom já no consultório. Isso costuma evitar idas e vindas e gastos com tratamentos que não resolvem a causa da dor.

Temos pagamento no Pix, débito ou crédito [em até X vezes]. Quer que eu reserve um horário?', 10),

('Objeção: preço', 'Por que não atende pelo meu convênio?',
'{paciente}, hoje atendemos pelos convênios [convênios atendidos]. Para os demais, o atendimento é particular e emitimos nota fiscal e recibo para você solicitar reembolso ao seu plano, se ele oferecer essa opção.

Posso te enviar as informações para o pedido de reembolso?', 11),

('Objeção: indecisão', 'Vou pensar',
'Claro, {paciente}, fique à vontade! Só te conto que a agenda do {medico} costuma preencher com antecedência.

Se quiser, posso deixar um horário pré-reservado para você até [dia], sem compromisso. Assim você não perde a vaga enquanto decide. Pode ser?', 20),

('Objeção: indecisão', 'Retomar contato (sem resposta)',
'Oi, {paciente}! Tudo bem? Passando para saber se você ainda tem interesse em agendar sua avaliação com o {medico}. Ainda temos horários [nesta semana / na próxima]. Posso te ajudar?', 21),

('Objeção: confiança', 'Isso funciona mesmo?',
'Ótima pergunta, {paciente}. Cada caso é avaliado individualmente: na consulta o {medico} examina, pode usar o ultrassom para ver exatamente o que está acontecendo e explica quais são as opções de tratamento para o seu caso, com os benefícios e limitações de cada uma.

Assim você decide com segurança e com todas as informações. Quer agendar essa avaliação?', 30),

('Objeção: confiança', 'Já tentei de tudo',
'Imagino como é cansativo, {paciente}. Muitos pacientes chegam até nós depois de vários tratamentos.

A proposta da avaliação com o {medico} é olhar o seu caso com calma, entender a origem da dor e montar um plano específico para você. Posso reservar um horário?', 31),

('Objeção: medo', 'Medo do procedimento / de agulha',
'É super normal ter esse receio, {paciente}. Os procedimentos são feitos com ultrassom, o que permite ao {medico} enxergar a região em tempo real e ter mais precisão. Antes de qualquer coisa ele explica tudo com calma e tira todas as suas dúvidas; nada é feito sem você estar de acordo.

Quer que eu agende primeiro só a consulta de avaliação?', 40),

('Agendamento', 'Confirmação de consulta',
'Olá, {paciente}! Confirmando sua consulta com o {medico}:

📅 [data] às [horário]
📍 {clinica} — [endereço]

Traga, se tiver, exames anteriores e a lista de medicamentos em uso. Por favor, confirme respondendo esta mensagem 😊', 50),

('Agendamento', 'Orientações para cirurgia',
'Olá, {paciente}! Sua cirurgia está agendada:

📅 [data] às [horário]
🏥 [hospital e endereço]

Orientações:
• Jejum de [X] horas antes do horário marcado
• Leve documento com foto, carteirinha do convênio e exames
• Venha com um acompanhante
• [Medicamentos a suspender, se houver]

Qualquer dúvida, estamos à disposição.', 51),

('Pós-atendimento', 'Pedido de avaliação no Google',
'{paciente}, foi um prazer te atender! Se puder, deixe sua opinião sobre o atendimento no Google, isso ajuda muito outras pessoas a nos encontrarem: [link da avaliação]. Obrigado! 🙏', 60)
) as v(categoria, titulo, texto, ordem)
where not exists (select 1 from public.mensagens);

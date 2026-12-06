-- =====================================================================
-- 02_dados_iniciais.sql: listas iniciais (todas editáveis em Configurações)
-- Pode ser executado mais de uma vez sem duplicar.
-- =====================================================================

insert into public.convenios (nome, ordem) values
  ('Unimed', 1), ('LAR', 2), ('Frimesa', 3), ('Outros', 99)
on conflict (nome) do nothing;

insert into public.origens (nome, pede_quem, ordem) values
  ('Instagram', false, 1),
  ('Google', false, 2),
  ('Indicação de paciente', true, 3),
  ('Indicação médica', true, 4),
  ('Convênio / lista do plano', false, 5),
  ('Fachada / passou em frente', false, 6),
  ('Já era paciente do Dr. Israel', false, 7),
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

-- Exemplos para começar (edite valores, apague ou adicione em Configurações)
insert into public.procedimentos (nome, categoria, botao_rapido, ordem)
select v.nome, v.categoria, v.rapido, v.ordem
from (values
  ('Consulta', 'consulta', true, 1),
  ('Retorno', 'retorno', true, 2),
  ('Ultrassom', 'exame', true, 3),
  ('Infiltração guiada por ultrassom', 'dor', true, 4),
  ('PRP (plasma rico em plaquetas)', 'regenerativa', true, 5)
) as v(nome, categoria, rapido, ordem)
where not exists (select 1 from public.procedimentos);

-- Procedimentos cirúrgicos (lista do Controle Cirúrgico anterior)
insert into public.procedimentos_cirurgicos (codigo, nome, valor_referencia)
select v.codigo, v.nome, v.valor
from (values
('04.08.02.001-6', 'AMPUTAÇÃO / DESARTICULAÇÃO DE MÃO E PUNHO', null),
('04.08.02.002-4', 'AMPUTAÇÃO / DESARTICULAÇÃO DE MEMBROS SUPERIORES', null),
('04.08.05.001-2', 'AMPUTAÇÃO / DESARTICULAÇÃO DE MEMBROS INFERIORES', null),
('04.08.06.004-2', 'AMPUTAÇÃO / DESARTICULAÇÃO DE DEDO', null),
('04.08.05.002-0', 'AMPUTAÇÃO / DESARTICULAÇÃO DE PE E TARSO', null),
('04.08.05.003-9', 'ARTRODESE DE MEDIA/GRANDES ARTICULAÇÕES MEMBRO INFERIOR', null),
('04.08.02.003-2', 'ARTRODESE DE MÉDIAS/GRANDES ARTICULAÇÕES MEMBRO SUPERIOR', null),
('04.08.06.005-0', 'ARTRODESE DE PEQUENAS ARTICULAÇÕES', null),
('04.08.02.005-9', 'ARTROPLASTIA DE CABEÇA DO RÁDIO', null),
('04.08.06.006-9', 'ARTROPLASTIA DE RESSECÇÃO MÉDIA/GRANDE ARTICULAÇÃO', null),
('04.08.06.007-7', 'ARTROPLASTIA DE RESSECÇÃO PEQUENAS ARTICULAÇÕES', null),
('04.08.01.007-0', 'DESARTICULACAO DA ARTICULACAO ESCAPULO-UMERAL', null),
('04.08.06.012-3', 'EXPLORAÇÃO ARTICULAR C/S SINOVECTOMIA MÉDIAS/GRANDES ARTICULAÇÕES', null),
('04.08.06.013-1', 'EXPLORAÇÃO ARTICULAR C/S SINOVECTOMIA PEQUENAS ARTICULAÇÕES', null),
('04.08.06.014-0', 'FASCIECTOMIA', null),
('04.08.05.008-0', 'FASCIOTOMIA DE MEMBROS INFERIORES', null),
('04.08.02.010-5', 'FASCIOTOMIA DE MEMBROS SUPERIORES', null),
('04.08.05.009-8', 'INSTALAÇÃO DE TRAÇÃO ESQUELETICA MEMBRO INFERIOR', 1500),
('04.08.02.011-3', 'INSTALACAO DE TRAÇÃO ESQUELÉTICA MEMBRO SUPERIOR', 500),
('04.08.05.01.11-0', 'PATELECTOMIA TOTAL OU PARCIAL', 1000),
('04.08.05.011-0', 'QUADRICEPSPLASTIA', 1500),
('04.08.02.012-1', 'REALINHAMENTO MECANISMO EXTENSOR DEDOS DA MÃO', 500),
('04.08.05.012-8', 'REALINHAMENTO MECANISMO EXTENSOR DO JOELHO', 1000),
('04.08.02.013-0', 'RECONSTRUÇÃO CAPSULO-LIGAMENTAR DE COTOVELO PUNHO', 1500),
('04.08.05.014-4', 'RECONSTRUÇÃO DE LIGAMENTO DO TORNOZELO', 1000),
('04.08.02.014-8', 'RECONSTRUÇÃO POLIA TENDINOSA DOS DEDOS DA MÃO', 1000),
('04.08.05.013-6', 'RECONSTRUÇÃO DE TENDÃO PATELAR/QUADRICIPITAL', 1000),
('04.08.05.015-2', 'RECONSTRUÇÃO LIGAMENTAR EXTRA-ARTICULAR DO JOELHO', 1000),
('04.08.05.020-9', 'REDUÇÃO METATARSIANOS', 500),
('04.08.05.019-5', 'REDUÇÃO INTERFALANGIANA DO PÉ', 500),
('04.08.02.015-6', 'REDUÇÃO INCRUENTA FRATURA/LESÃO FISARIA COTOVELO', 500),
('04.08.02.016-4', 'REDUÇAO PROXIMAL DO ÚMERO', 1000),
('04.08.02.017-2', 'REDUÇÃO NO PUNHO', 500),
('04.08.02.018-0', 'REDUÇÃO MONTEGGIA OU DE GALEAZZI', 500),
('04.08.05.021-7', 'REDUÇÃO DO TORNOZELO', 500),
('04.08.02.019-9', 'REDUÇÃO INCRUENTA FRATURA DIÁFISE DO ÚMERO', 500),
('04.08.02.020-2', 'REDUÇÃO INCRUENTA FRATURA DIAFISARIA ANTEBRAÇO', 500),
('04.08.05.022-5', 'REDUÇÃO DISTAL DA TIBIA C/S FRATURA DA FIBULA', 500),
('04.08.05.023-3', 'REDUÇÃO PROXIMAL DO FEMUR', 1000),
('04.08.02.021-0', 'REDUÇÃO METACARPIANOS', 500),
('04.08.05.024-1', 'REDUÇÃO OSSOS DO TARSO', 500),
('04.08.01.012-6', 'REDUÇÃO DA CINTURA ESCAPULAR', 1000),
('04.08.05.025-0', 'REDUÇÃO LESÃO FISARIA DO JOELHO', 500),
('04.08.02.022-9', 'REDUÇÃO DO COTOVELO', 500),
('04.08.04.018-1', 'REDUÇÃO CONGENITA COXOFEMORAL', 1000),
('04.08.04.019-0', 'REDUÇÃO COXOFEMORAL TRAUMÁTICA/PÓS-ARTROPLASTIA', 1000),
('04.08.05.027-6', 'REDUÇÃO FEMURO-PATELAR', 500),
('04.08.01.013-4', 'REDUÇÃO ESCÁPULO-UMERAL', 500),
('04.08.02.024-5', 'REDUÇÃO LUXACAO NO PUNHO', 500),
('04.08.05.029-2', 'REDUÇÃO TARSO-METATARSICA', 500),
('04.08.05.026-8', 'REDUÇÃO LUXAÇÃO DO JOELHO', 500),
('04.08.04.020-3', 'REDUÇÃO INCRUENTA ANEL PÉLVICO', 1000),
('04.08.05.028-4', 'REDUÇÃO FRATURA/LUXAÇÃO SUBALAR E INTRATARSICA', 500),
('04.08.05.031-4', 'REIMPLANTE DO TERCO MEDIO DA PERNA ATE O PE', 1500),
('04.08.06.020-4', 'REINSERÇÃO MUSCULAR', 500),
('04.08.05.032-2', 'REPARO DE BAINHA TENDINIOSA AO NIVEL DO TORNOZELO', 500),
('04.08.06.022-0', 'RESSECÇÃO DE EXOSTOSE', 500),
('04.08.02.009-1', 'RESSECÇÃO DO OLECRANO E/OU CABEÇA DO RÁDIO', 1000),
('04.08.06.030-1', 'RESSECÇÃO MUSCULAR', 500),
('04.08.06.031-0', 'RESSECÇÃO SIMPLES DE TUMOR ÓSSEO/PARTES MOLES', 500),
('04.08.06.032-8', 'RETIRADA DE CORPO ESTRANHO INTRA-ARTICULAR', 500),
('04.08.06.033-6', 'RETIRADA DE CORPO ESTRANHO INTRA-OSSEO', 1000),
('04.08.04.021-1', 'RETIRADA DE ENXERTO AUTÓGENO DE ILÍACO', 500),
('04.08.06.034-4', 'RETIRADA DE ESPAÇADORES/OUTROS MATERIAIS', 500),
('04.08.06.045-0', 'TENOMIORRAFIA', 500),
('04.08.06.046-8', 'TENOMIOTOMIA/DESONSERÇÃO', 500),
('04.08.06.047-6', 'TENOPLASTIA OU ENXERTO DE TENDÃO ÚNICO', 1000),
('04.08.06.048-4', 'TENORRAFIA ÚNICA EM TÚNEL OSTEO-FIBROSO', 1000),
('04.08.01.018-5', 'FRATURA-LUXAÇÃO ACROMIO-CLAVICULAR', 1000),
('04.08.02.039-3', 'FRATURA DA DIÁFISE DO ÚMERO', 1000),
('04.08.05.051-9', 'FRATURA DA DIÁFISE DO FÊMUR', 1500),
('04.08.01.017-7', 'FRATURA DO CORPO DE ESCAPULA', 1000),
('04.08.04.024-6', 'AVULSÃO DE TUBEROSIDADES/ESPINHAS E CRISTA ILÍACA', 1500),
('04.08.05.042-0', 'DESINSERÇÕES DAS ESPINHAS INTERCONDILARES/EPICONDILARES', 1000),
('04.08.06.055-7', 'ARTRITE INFECCIOSA GRANDES E MÉDIAS ARTICULAÇÕES', 500),
('04.08.06.056-5', 'ARTRITE INFEC. PEQUENAS ARTICULAÇÕES', 1000),
('04.08.04.02', 'FRATURA DO ANEL PÉLVICO', 1500),
('04.08.05.043-8', 'AVULSAO DO GRANDE E DO PEQUENO TROCANTER', 1500),
('04.08.05.062-4', 'FRATURA SUPRACONDILEANA DO FÊMUR METÁFISE DISTAL', 1500),
('04.08.02.033-4', 'EXTREMIDADE PROXIMAL DO UMERO', 1500),
('04.08.02.034-2', 'FRATURA FALANGES DA MÃO COM FIXAÇÃO', 1000),
('04.08.02.035-0', 'FRATURA EPICÔNDILO/EPITROCLEA DO ÚMERO', 1000),
('04.08.05.045-4', 'FRATURA MEDIO PÉ', 1000),
('04.08.02.036-9', 'CÔNDILO/TRÓCLEA/APOFISE CORONÓIDE DO ULNA/CABEÇA DO RÁDIO', 1000),
('04.08.02.037-7', 'FRATURA DOS METACARPIANOS', 1000),
('04.08.05.048-9', 'COLO DO FEMUR SINTESE', 1500),
('04.08.02.038-5', 'SUPRACONDILIANA DO ÚMERO', 1000),
('04.08.04.026-2', 'ANEL PÉLVICO ANTERO-POSTERIOR', 1500),
('04.08.04.027-0', 'FRATURA-LUXAÇÃO DO COCCIX', 1500),
('04.08.05.049-7', 'BIMALEOLAR/TRIMALEOLAR/FRATURA-LUXAÇÃO DO TORNOZELO', 1500),
('04.08.05.050-0', 'FRATURA DA DIÁFISE DA TÍBIA', 1500),
('04.08.02.040-7', 'FRATURA DA EXTREMIDADE DO ANTEBRAÇO', 1000),
('04.08.05.052-7', 'FRATURA DA PATELA POR FIXAÇÃO INTERNA', 1000),
('04.08.01.015-0', 'FRATURA DE CLAVÍCULA', 1000),
('04.08.02.041-5', 'FRATURA DE PROX. ANTEBRAÇO', 1000),
('04.08.05.063-2', 'FRATURA TRANSTROCANTERIANA', 1500),
('04.08.02.042-3', 'DIAFISARIA DE AMBOS OS OSSOS DO ANTEBRAÇO C/SINTESE', 1000),
('04.08.02.043-1', 'FRATURA DIAFISARIA ÚNICA ANTEBRAÇO', 1000),
('04.08.05.053-5', 'FRATURA DO CALCÂNEO', 1500),
('04.08.01.016-9', 'COLO E CAVIDADE GLENOIDE DE ESCAPULA', 1000),
('04.08.05.054-3', 'FRATURA DO PILÃO TIBIAL', 1500),
('04.08.05.055-1', 'FRATURA DO PLANALTO TIBIAL', 1500),
('04.08.05.056-0', 'FRATURA DO TALUS', 1500),
('04.08.05.057-8', 'FRATURA DO TORNOZELO UNIMALEOLAR', 1500),
('04.08.05.058-6', 'DOS CONDILOS DO FEMUR', 1500),
('04.08.05.059-4', 'FRATURA LESÃO FISARIA JOELHO', 1500),
('04.08.05.060-8', 'FRATURA LESÃO FISÁRIA DISTAL DE TÍBIA', 1500),
('04.08.02.044-0', 'FRATURA LESÃO FISARIA ANTEBRAÇO', 1000),
('04.08.05.061-6', 'FRATURA SUBTROCANTERIANA', 1500),
('04.08.06.059-0', 'PSA OSSOS LONGOS', 1000),
('04.08.02.045-8', 'GALEAZZI/MONTEGGIA/ESSEX-LOPRESTI', 1000),
('04.08.05.046-2', 'FRATURA/FISARIA METATARSIANOS', 1000),
('04.08.05.047-0', 'FRATURA/FISARIA PODODACTILOS', 1000),
('04.08.02.046-6', 'FRATURAS OSSOS DO CARPO', 500),
('04.08.06.061-1', 'INFECÇÃO EM ARTROPLASTIA MÉDIAS/PEQUENAS ARTICULAÇÕES', 1000),
('04.08.06.062-0', 'INFECÇÃO PÓS ARTROPLASTIA', 1000),
('04.08.05.066-7', 'LESÃO AGUDA LIGAMENTAR JOELHO/TORNOZELO', 1000),
('04.08.02.048-2', 'LIGAMENTAR MEMBRO SUPERIOR COTOVELO/PUNHO', 1000),
('04.08.02.049-0', 'LESÃO DA MM INTRÍNSECA DA MÃO', 500),
('04.13.04.017-8', 'LESÕES EXTENSAS COM PERDA DE SUBSTANCIA CUTÂNEA', 1000),
('04.08.02.051-2', 'FRATURA-LUXAÇÃO CARPO-METACARPIANA', 500),
('04.08.02.052-0', 'FRATURA-LUXACAO DOS OSSOS DO CARPO', 500),
('04.08.02.053-9', 'FRATURA-LUXAÇÃO METACARPO-FALANGIANA', 500),
('04.08.04.033-5', 'LUXAÇÃO COXO-FEMORAL TRAUMATICA/POS-ARTROPLASTIA', 1500),
('04.08.02.054-7', 'FRATURA-LUXAÇÃO DO COTOVELO', 1000),
('04.08.01.021-5', 'LUXACAO RECIDIVANTE ESCAPULO-UMERAL', 1000),
('04.08.01.019-3', 'FRATURA-LUXAÇÃO ESCAPULO-UMERAL AGUDA', 1000),
('04.08.05.069-1', 'FRATURA-LUXAÇÃO METATARSO-FALANGIANA/INTER-FALANGIANA', 500),
('04.08.05.068-3', 'FRATURA-LUXAÇÃO AO NÍVEL DO JOELHO', 1500),
('04.08.05.070-5', 'FRATURA-LUXAÇÃO SUBTALAR E INTRA-TARSICA', 500),
('04.08.05.071-3', 'FRATURA-LUXAÇÃO TARSO-METATARSICA', 1000),
('04.08.06.063-8', 'FRATURA-LUXAÇÃO METATARSO INTER-FALANGEANA', 500),
('04.08.01.020-7', 'FRATURA-LUXAÇÃO ESTERNO-CLAVICULAR', 1500),
('04.08.02.061-0', 'CAPSULO-TENO-LIGAMENTAR NA MÃO', 1000),
('04.08.06.068-9', 'ROTURA DO APARELHO EXTENSOR DO DEDO', 500),
('04.08.05.089-6', 'ROTURA DO MENISCO COM MENISCECTOMIA PARCIA/TOTAL', 500),
('04.08.06.057-3', 'DEDO EM MARTELO/EM GARRA MÃO E PÉ', 500)
) as v(codigo, nome, valor)
where not exists (select 1 from public.procedimentos_cirurgicos);

-- Mensagens de WhatsApp (modelos para revisar e completar)
-- {paciente} é trocado pelo nome do paciente na hora de enviar.
-- Trechos entre [colchetes] precisam ser preenchidos pelo gestor.
insert into public.mensagens (categoria, titulo, texto, ordem)
select v.categoria, v.titulo, v.texto, v.ordem
from (values
('Apresentação', 'Quem é o Dr. Israel',
'Olá, {paciente}! Que bom falar com você 😊

Quero te apresentar o Dr. Israel Prebianca, que vai cuidar de você aqui na Clínica da Dor Medianeira:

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
'{paciente}, aqui na Clínica da Dor Medianeira o atendimento é focado em encontrar a causa da sua dor, e não apenas aliviar o sintoma.

✅ Avaliação completa com o Dr. Israel
✅ Ultrassom no consultório, muitas vezes já na mesma consulta
✅ Tratamentos modernos para dor e medicina regenerativa
✅ [Outro diferencial: estacionamento, acessibilidade, horários estendidos…]

Quer que eu veja os próximos horários disponíveis?', 2),

('Objeção: preço', 'Achei caro',
'Entendo totalmente, {paciente}. É natural comparar valores.

Na consulta com o Dr. Israel você tem [tempo médio] de atendimento, avaliação completa e, quando indicado, o ultrassom já no consultório. Isso costuma evitar idas e vindas e gastos com tratamentos que não resolvem a causa da dor.

Temos pagamento no Pix, débito ou crédito [em até X vezes]. Quer que eu reserve um horário?', 10),

('Objeção: preço', 'Por que não atende pelo meu convênio?',
'{paciente}, hoje atendemos pelos convênios [Unimed, LAR, Frimesa…]. Para os demais, o atendimento é particular e emitimos nota fiscal e recibo para você solicitar reembolso ao seu plano, se ele oferecer essa opção.

Posso te enviar as informações para o pedido de reembolso?', 11),

('Objeção: indecisão', 'Vou pensar',
'Claro, {paciente}, fique à vontade! Só te conto que a agenda do Dr. Israel costuma preencher com antecedência.

Se quiser, posso deixar um horário pré-reservado para você até [dia], sem compromisso. Assim você não perde a vaga enquanto decide. Pode ser?', 20),

('Objeção: indecisão', 'Retomar contato (sem resposta)',
'Oi, {paciente}! Tudo bem? Passando para saber se você ainda tem interesse em agendar sua avaliação com o Dr. Israel. Ainda temos horários [nesta semana / na próxima]. Posso te ajudar?', 21),

('Objeção: confiança', 'Isso funciona mesmo?',
'Ótima pergunta, {paciente}. Cada caso é avaliado individualmente: na consulta o Dr. Israel examina, pode usar o ultrassom para ver exatamente o que está acontecendo e explica quais são as opções de tratamento para o seu caso, com os benefícios e limitações de cada uma.

Assim você decide com segurança e com todas as informações. Quer agendar essa avaliação?', 30),

('Objeção: confiança', 'Já tentei de tudo',
'Imagino como é cansativo, {paciente}. Muitos pacientes chegam até nós depois de vários tratamentos.

A proposta da avaliação com o Dr. Israel é olhar o seu caso com calma, entender a origem da dor e montar um plano específico para você. Posso reservar um horário?', 31),

('Objeção: medo', 'Medo do procedimento / de agulha',
'É super normal ter esse receio, {paciente}. Os procedimentos são feitos com ultrassom, o que permite ao Dr. Israel enxergar a região em tempo real e ter mais precisão. Antes de qualquer coisa ele explica tudo com calma e tira todas as suas dúvidas; nada é feito sem você estar de acordo.

Quer que eu agende primeiro só a consulta de avaliação?', 40),

('Agendamento', 'Confirmação de consulta',
'Olá, {paciente}! Confirmando sua consulta com o Dr. Israel:

📅 [data] às [horário]
📍 Clínica da Dor Medianeira — [endereço]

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

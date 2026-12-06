# Clínica da Dor Medianeira — Sistema de gestão

Sistema web (funciona no computador e no celular) para gestão financeira e operacional da clínica.

## O que tem nesta versão (Fase 1)

| Módulo | Quem usa |
|---|---|
| **Painel da clínica**: faturamento, particular × convênio, por categoria, por profissional, repasse, despesas, resultado, **origem dos pacientes** e quem mais indicou | Gestor, financeiro |
| **Tela rápida da secretária**: atalhos (teclas A, P, N, M) e lista "Precisa de ação agora" | Secretária |
| **Atendimentos**: paciente, profissional, particular/convênio, procedimentos (valor preenchido pela tabela), forma de pagamento | Todos (cada um vê o que pode) |
| **Minhas pendências** no início de todos os perfis, com status **Pendente / Em resolução / Resolvido**, anexo de arquivo e aviso para quem pediu | Todos |
| **Planos de acompanhamento** e pacotes de procedimento (ex.: PRP — 3 sessões): venda, início e fim, consultas incluídas, consultas usadas, planos padrão e alerta de renovação | Gestor, financeiro, secretária (médico vê os seus) |
| **Leads e marketing**: a secretária cadastra cada contato com o canal (Instagram, Google, Site, Facebook, indicação, rádio…), campanha e interesse; funil contato → agendou → compareceu por canal; planilhas para a agência **sem nome nem telefone** | Gestor, financeiro, secretária (faturamento por canal só gestor/financeiro) |
| **Exportar planilha** (.csv, abre no Excel/Google Planilhas) em atendimentos, pendências, planos, rastreio, notas fiscais, cirurgias, despesas, conferência de caixa e repasse por profissional | Cada um exporta só o que já pode ver |
| **Rastreio e relacionamento**: retorno (sem retorno 45+ dias, pós-procedimento, plano encerrado, contato que não agendou), orçamentos em aberto, pesquisa de satisfação (NPS) com pedido de avaliação no Google, aniversariantes e agradecimento de indicações | Gestor, financeiro, secretária (médico vê os seus) |
| **Notas fiscais** em quadro: solicitada pelo paciente → solicitada à contabilidade → recebida → enviada | Gestor, financeiro, secretária |
| **Cirurgias**: indicação → autorização do convênio → a agendar (com datas de preferência do paciente) → agendada → realizada | Gestor, secretária, médicos |
| **Mensagens de WhatsApp** para quebrar objeções, incluindo "Quem é o {médico}". Gestor e secretária editam os modelos | Todos |
| **Caixa do dia** "às cegas": a secretária informa o que contou e só a gestão vê a diferença | Secretária informa; gestor/financeiro conferem |
| **Despesas** com **foto da nota/comprovante** (câmera do celular) e contas a pagar | Gestor, financeiro |
| **Configurações**: identidade da clínica (nome, médico, cidade, cor, logo), categorias, convites de usuários, procedimentos, exames e valores, valores por convênio, convênios, repasse (padrão 30% clínica / 70% médico), usuários, hospitais, origens, histórico de alterações | Gestor |

### O que cada perfil enxerga

- **Gestor** (Israel e Luciana): tudo.
- **Financeiro**: números, atendimentos, despesas, caixa, notas fiscais e cirurgias com valores. Não vê pendências nem configurações.
- **Secretária**: lança atendimentos e vê **somente os lançamentos que ela mesma fez hoje**. **Não vê** faturamento, totais, painel, despesas, repasses nem valores de cirurgia. O bloqueio é feito no banco de dados, não só na tela.
- **Médico / profissional**: os próprios atendimentos, produção e repasse, as próprias pendências e cirurgias.

---

## Como colocar no ar (uma vez só)

### 1. Supabase (banco de dados, login e arquivos)

1. Em https://supabase.com crie um projeto novo. **Região: South America (São Paulo)**. Guarde a senha do banco.
2. Menu **SQL Editor** → **New query**. Cole e rode (**Run**), um de cada vez, nesta ordem:
   `supabase/01_schema.sql`, `02_dados_iniciais.sql`, `03_planos_e_pendencias.sql`, `04_rastreio.sql`,
   `05_marketing_e_mensagens.sql`, `06_relacionamento.sql`, `07_pesquisa_link.sql`, `08_personalizacao.sql`.
3. **Dados da clínica**: rode o arquivo de modelo da clínica. Para a Clínica da Dor Medianeira é
   `supabase/modelos/clinica_da_dor_medianeira.sql` (nome, Dr. Israel, convênios Unimed/LAR/Frimesa, categorias de dor
   e regenerativa, procedimentos e a lista de procedimentos cirúrgicos). Para outra clínica, copie esse arquivo, troque os dados e rode a cópia,
   ou pule este passo e cadastre tudo pela tela de Configurações.
4. **Quem vira gestor**: ainda no SQL Editor, rode (com o e-mail do responsável pela clínica):
   `update config set email_dono = 'email.do.dono@exemplo.com';`
   Só quem se cadastrar com esse e-mail vira gestor. Sem isso, o **primeiro** cadastro do sistema vira gestor.
5. Menu **Authentication → URL Configuration**: em **Site URL** coloque o endereço do site no Netlify (passo 2), por exemplo `https://gestao-clinica.netlify.app`.
6. Menu **Project Settings → API** (ou **Data API**): copie a **Project URL** e a chave **anon public**.

> Se algum dia rodar o `01_schema.sql` de novo, rode também do `03` ao `08` em seguida.

#### Já usava o sistema antes desta versão?

Rode só o `supabase/08_personalizacao.sql` e depois o `supabase/modelos/clinica_da_dor_medianeira.sql`. Nada é apagado:
o 08 transforma as categorias fixas em categorias editáveis, troca "Dr. Israel" e o nome da clínica nas mensagens por
`{medico}` e `{clinica}` (o texto que aparece continua igual) e cria os convites. O modelo preenche médico e cidade e só
inclui o que ainda não existe.

> A chave `service_role` **nunca** deve ser colocada no Netlify nem no código.

### 2. Netlify (site)

1. **Add new site → Import an existing project → GitHub** → escolha o repositório `CIRURGIAS` (crie um site **novo**; o site do Controle Cirúrgico antigo continua igual).
2. Em **Base directory** coloque `clinica`. O arquivo `clinica/netlify.toml` já define o comando `npm run build`, a pasta `dist` e o redirecionamento das páginas.
3. Em **Site configuration → Environment variables**, crie:
   - `VITE_SUPABASE_URL` = Project URL do Supabase
   - `VITE_SUPABASE_ANON_KEY` = chave anon public
   - `VITE_NOME_APP` = nome do aplicativo instalado (ex.: `Clínica da Dor Medianeira`) e `VITE_NOME_CURTO` = nome curto que aparece embaixo do ícone (ex.: `Clínica da Dor`). Opcionais: sem eles fica "Gestão da Clínica".
4. **Deploy**. Se trocar as variáveis depois, faça um novo deploy.

### 3. Primeiro acesso

1. **O responsável cria o cadastro primeiro** (tela de login → "Criar cadastro") com o e-mail do passo 1.4. Ele entra como **Gestor**.
2. Em **Configurações → Usuários → Convidar pessoa da equipe**, o gestor informa e-mail, nome e perfil de cada pessoa (Luciana, secretárias, médicos) e clica **Convidar**. A mensagem do convite é copiada: cole no WhatsApp ou e-mail. Quando a pessoa criar o cadastro com esse e-mail, já entra liberada com o perfil certo.
3. Quem se cadastrar **sem convite** aparece em Usuários como "Aguardando liberação" e não vê nada até o gestor escolher o perfil e marcar **Ativo**.
4. Marque **Atende** em quem realiza atendimentos (médicos e o próprio Dr. Israel).
5. **Repasse**: o padrão é 70% para o médico. Para o Dr. Israel, como sócio, ajuste o "Repasse %" dele em Usuários (por exemplo, 0% se a produção dele deve ficar toda na clínica no painel). Sem isso, o painel mostra 70% da produção dele como repasse.

> Por padrão o Supabase pede confirmação de e-mail no cadastro. Para desligar: **Authentication → Providers → Email → Confirm email**.

### 4. Configurar antes de usar

Em **Configurações**:
- **Clínica → Identidade**: nome da clínica, médico principal, cidade, fuso horário, **cor** e **logo**. O nome e o logo aparecem no topo, na tela de entrada e na pesquisa de satisfação; a cor muda os botões e destaques. Médico, clínica e cidade preenchem `{medico}`, `{clinica}` e `{cidade}` nas mensagens.
- **Categorias**: os grupos de atendimento usados no painel (Consulta, Procedimento de dor, Exame…). Marque **Gera reavaliação** nas categorias de procedimento para o paciente entrar no rastreio pós-procedimento.
- **Procedimentos e exames**: ajuste os 5 exemplos e cadastre os seus, com o valor particular. Marque **Botão rápido** nos mais usados.
- **Valores por convênio**: quanto Unimed, LAR, Frimesa etc. pagam por procedimento.
- **Planos padrão**: os planos de acompanhamento que vocês vendem (nome, consultas incluídas, duração em dias, valor). Na venda, a secretária escolhe o modelo e o sistema preenche o resto.
- **Hospitais** onde operam.
- **Mensagens** (menu Mensagens): complete os trechos entre [colchetes], principalmente "Quem é o {medico}". Revise conforme as regras de publicidade médica do CFM (sem promessa de resultado).

---

## Instalar como aplicativo

O sistema é um site, mas pode ser instalado e fica com ícone próprio, abrindo em janela própria (sem barra do navegador):
- **Computador (Chrome ou Edge)**: abra o endereço do sistema e clique no ícone de instalar na barra de endereço (ou menu ⋮ → "Instalar …" com o nome do sistema). Ele aparece no menu Iniciar / área de trabalho.
- **Android (Chrome)**: menu ⋮ → "Adicionar à tela inicial" / "Instalar app".
- **iPhone (Safari)**: botão Compartilhar → "Adicionar à Tela de Início".

Precisa de internet para funcionar (os dados ficam no Supabase). Atualizações publicadas no Netlify chegam sozinhas para todos.

## Desenvolvimento local

```bash
cd clinica
cp .env.example .env.local   # preencha com os dados do Supabase
npm install
npm run dev
```

## Estrutura

```
clinica/
  supabase/01_schema.sql         tabelas, permissões por perfil (RLS), gatilhos, storage
  supabase/02_dados_iniciais.sql dados genéricos: origens, categorias, mensagens
  supabase/03 … 08               módulos adicionados depois (planos, rastreio, marketing, relacionamento, pesquisa, personalização)
  supabase/modelos/              dados de cada clínica (convênios, procedimentos, médico, cidade)
  src/pages/                     telas
  src/components/                peças reutilizáveis (anexos, busca de paciente, gráficos)
```

## Observações

- **LGPD**: o sistema guarda o mínimo do paciente (nome, telefone, CPF, origem). O prontuário fica no sistema de prontuário de vocês. Arquivos ficam em armazenamento privado: só abre quem tem permissão, por link temporário.
- **Plano do Supabase**: o gratuito pausa o projeto depois de 7 dias sem uso e não tem backup automático. Para uso real, o plano **Pro** (US$ 25/mês) tem backups diários.
- **Histórico**: alterações em atendimentos, despesas, notas, cirurgias, usuários e preços ficam registradas (quem, quando, o que mudou) em Configurações → Histórico de alterações.
- O **Controle Cirúrgico** (`index.html` na raiz do repositório) é um aplicativo separado e **não é alterado** por este sistema. Em Configurações → Clínica dá para colocar o endereço dele, e aparece um atalho no menu do gestor. A lista de procedimentos cirúrgicos dele foi copiada para o módulo Cirurgias do novo sistema.

### Como funcionam os planos de acompanhamento
- **Venda**: a secretária escolhe o paciente, o plano padrão (ou "Personalizado"), as datas de início e fim, as consultas incluídas, o profissional e o pagamento. O valor da venda entra no financeiro como um lançamento "Plano de acompanhamento".
- **Consultas usadas**: ao lançar um atendimento de um paciente com plano ativo, aparece o botão do plano em "Particular ou convênio". Escolhendo o plano, a consulta entra com valor R$ 0 (já foi paga na venda) e é descontada do saldo. Também dá para registrar uma consulta direto na tela do plano.
- **Alertas**: planos que terminam em até 15 dias ou sem consultas restantes aparecem em "Precisa de ação agora" e na aba "Precisam de atenção", com botão de mensagem de renovação pelo WhatsApp.

### Como funciona o rastreio de pacientes
- **Quem entra na lista** (menu Rastreio):
  - **Sem retorno**: paciente particular (ou de plano) cuja última consulta foi há 45 dias ou mais.
  - **Pós-procedimento**: último atendimento foi procedimento de dor ou medicina regenerativa há 30 dias ou mais (reavaliação).
  - **Plano encerrado**: o plano terminou e o paciente não voltou depois.
  - Pacientes com plano ativo ficam fora. Convênio fica fora, a não ser que seja ligado em Configurações.
- **Contato**: o botão WhatsApp abre a mensagem pronta (editável no menu Mensagens, categoria "Rastreio") e em seguida pede o resultado:
  - **Agendou**: sai da lista; volta se não consultar em 30 dias.
  - **Sem resposta**: volta em 7 dias para nova tentativa.
  - **Pediu para falar depois**: volta na data escolhida.
  - **Não quer / número errado**: sai da lista até uma nova consulta.
- **Filtros**: motivo, tempo sem vir (até 90, 90 a 180, mais de 180 dias), "só vieram 1 vez" e profissional.
- **Resultados do mês**: contatos feitos, quantos agendaram e quantos voltaram a consultar.
- Os prazos (45, 30 e 7 dias) mudam em Configurações → Clínica.

### Leads e marketing
- **Cadastro do contato**: menu Leads e marketing → "+ Novo contato". Nome, WhatsApp, **por onde chegou** (obrigatório), campanha/anúncio e o que procura. Pacientes cadastrados na hora do atendimento também entram, com a origem que a secretária escolheu.
- **Situação**: Novo contato → Agendou → Compareceu (automático quando um atendimento é lançado) ou Não fechou.
- **Para a agência**: "Resumo por canal", "Por mês e canal" e "Leads (sem nomes)" saem **sem nome e telefone** dos pacientes. O gestor pode marcar "Incluir faturamento na exportação" para a agência ver o retorno por canal.
- Os canais ficam em Configurações → Origens (dá para criar novos, como "TikTok" ou "Outdoor").

### Relacionamento (menu Rastreio, abas)
- **Retorno**: além das regras acima, entra quem fez contato (lead) e não agendou em 2 dias.
- **Orçamentos**: registre o procedimento indicado e o valor. Depois de 3 dias, o orçamento aparece para cobrança. Resultados possíveis: fechou, vai pensar (com data para falar de novo), sem resposta (volta em 3 dias) ou não vai fazer (com o motivo: preço, medo, convênio…). Os KPIs mostram a taxa de fechamento e por que os pacientes não fecham.
- **Satisfação (NPS)**: 2 dias após o atendimento, o paciente aparece na lista "Enviar pesquisa". A secretária clica em **Enviar** e o WhatsApp abre com a mensagem e um **link exclusivo** do paciente. Ele abre o link no celular (sem login), marca a nota de 0 a 10 e, se quiser, deixa um comentário. A resposta aparece sozinha no sistema.
  - Nota 9–10: a própria página já convida o paciente a avaliar no Google (cadastre o link em Configurações).
  - Nota até 6: a página agradece e diz que a direção vai entrar em contato, e o gestor recebe um aviso no sino.
  - O link vale 30 dias e só aceita uma resposta. Se o paciente responder por mensagem em vez do link, a secretária pode usar "Registrar nota"; o botão "🔗 Link" copia o link para reenviar.
- **Aniversários**: lista do dia e da semana com botão de parabéns. A data de nascimento é preenchida no cadastro do paciente (atendimento ou lead).
- **Indicações**: paciente indicado que já consultou → agradecer quem indicou. Se quem indicou é paciente cadastrado com o mesmo nome, o WhatsApp já aparece.
- Todos os textos estão no menu Mensagens (categorias Rastreio e Relacionamento) e podem ser editados.
- Prazos e link do Google: Configurações → Clínica.

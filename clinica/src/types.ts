export type Papel = 'gestor' | 'financeiro' | 'secretaria' | 'medico'

export interface Profile {
  id: string
  nome: string
  email: string | null
  telefone: string | null
  papel: Papel | null
  ativo: boolean
  atende: boolean
  conselho: string | null
  repasse_percentual: number | null
  created_at: string
  clinica_id: string | null
  admin_plataforma: boolean
}

export interface Clinica {
  id: string
  nome: string
  ativa: boolean
  plano: string
  teste_ate: string | null
  observacoes: string | null
  created_at: string
}

/** Linha do painel do administrador da plataforma */
export interface ClinicaAdmin extends Clinica {
  responsavel: string | null
  email: string | null
  usuarios: number
  pacientes: number
  atendimentos_30d: number
  ultimo_uso: string | null
}

export interface Config {
  id: number
  clinica_id: string
  nome_clinica: string
  repasse_medico_padrao: number
  nf_alerta_dias: number
  pendencia_prazo_dias: number
  link_controle_cirurgico: string | null
  rastreio_dias: number
  rastreio_proc_dias: number
  rastreio_incluir_convenio: boolean
  rastreio_reaparece_dias: number
  link_avaliacao_google: string | null
  nps_dias: number
  lead_dias: number
  orcamento_dias: number
  medico_principal: string | null
  cidade: string | null
  cor_primaria: string
  logo: string | null
  fuso: string
  email_dono: string | null
}

export interface Convenio { id: string; nome: string; prazo_pagamento_dias: number | null; ativo: boolean; ordem: number }

/** chave de categorias_atendimento (editáveis em Configurações). 'plano' é a venda de plano. */
export type Categoria = string

export interface CategoriaAtendimento { chave: string; nome: string; reavaliacao: boolean; ordem: number; ativo: boolean; sistema: boolean }

export interface Convite { email: string; nome: string | null; papel: Papel; atende: boolean; created_at: string; usado_em: string | null }

export interface Procedimento {
  id: string
  nome: string
  categoria: Categoria
  codigo_tuss: string | null
  valor_particular: number | null
  botao_rapido: boolean
  ativo: boolean
  ordem: number
}

export interface PrecoConvenio { procedimento_id: string; convenio_id: string; valor: number }
export interface Origem { id: string; nome: string; pede_quem: boolean; ativo: boolean; ordem: number }
export interface Simples { id: string; nome: string; ativo: boolean; ordem: number }
export interface Hospital { id: string; nome: string; telefone: string | null; contato: string | null; observacoes: string | null; ativo: boolean }
export interface ProcCirurgico { id: string; codigo: string | null; nome: string; valor_referencia: number | null; ativo: boolean }

export interface Paciente {
  id: string
  nome: string
  cpf: string | null
  telefone: string | null
  email: string | null
  origem_id: string | null
  indicado_por: string | null
  campanha?: string | null
  data_nascimento?: string | null
  aniversario_msg_ano?: number | null
  interesse?: string | null
  situacao_lead?: SituacaoLead
  created_at: string
}

export type SituacaoLead = 'novo' | 'agendou' | 'sem_interesse'

export interface LeadMarketing {
  paciente_id: string
  nome: string
  telefone: string | null
  cadastrado_em: string
  origem: string
  indicado_por: string | null
  campanha: string | null
  interesse: string | null
  situacao_lead: SituacaoLead
  primeira_consulta: string | null
  atendimentos: number
  faturamento: number | null
  criado_por: string | null
}

export type TipoAtendimento = 'particular' | 'convenio' | 'cortesia' | 'plano'

export interface Atendimento {
  id: string
  data: string
  paciente_id: string | null
  profissional_id: string
  procedimento_id: string | null
  descricao: string | null
  categoria: Categoria
  tipo: TipoAtendimento
  convenio_id: string | null
  valor: number
  forma_pagamento: string | null
  parcelas: number
  repasse_percentual: number | null
  observacoes: string | null
  plano_id: string | null
  criado_por: string
  created_at: string
  pacientes?: { nome: string; origem_id: string | null; indicado_por: string | null; created_at: string } | null
}

export type StatusPendencia = 'aberta' | 'em_resolucao' | 'resolvida' | 'cancelada'

export interface Pendencia {
  id: string
  tipo: string
  profissional_id: string
  paciente_nome: string | null
  paciente_tel: string | null
  descricao: string | null
  prazo: string | null
  prioridade: 'baixa' | 'normal' | 'alta' | 'urgente'
  status: StatusPendencia
  resposta: string | null
  criado_por: string
  created_at: string
  resolvido_por: string | null
  resolvido_em: string | null
  ciente_em: string | null
  em_resolucao_em: string | null
}

export type StatusNF = 'solicitada_paciente' | 'solicitada_contabilidade' | 'recebida_contabilidade' | 'enviada_paciente'

export interface NotaFiscal {
  id: string
  paciente_nome: string
  cpf_cnpj: string | null
  email: string | null
  telefone: string | null
  valor: number | null
  data_atendimento: string | null
  descricao_servico: string | null
  numero_nf: string | null
  status: StatusNF
  solicitada_em: string
  contabilidade_em: string | null
  recebida_em: string | null
  enviada_em: string | null
  status_em: string
  observacoes: string | null
  criado_por: string
  created_at: string
}

export interface Mensagem { id: string; categoria: string; titulo: string; texto: string; ordem: number; ativo: boolean; usos: number }

export interface Despesa {
  id: string
  data: string
  vencimento: string | null
  descricao: string
  categoria: string
  fornecedor: string | null
  valor: number
  forma_pagamento: string | null
  pago: boolean
  pago_em: string | null
  observacoes: string | null
  criado_por: string
  created_at: string
}

export interface Caixa {
  id: string
  data: string
  usuario_id: string
  dinheiro: number
  pix: number
  debito: number
  credito: number
  observacoes: string | null
  conferido: boolean
  created_at: string
}

export type Etapa = 'indicada' | 'autorizacao' | 'a_agendar' | 'agendada' | 'realizada' | 'negada' | 'desistencia'

export interface Preferencias {
  datas?: string[]
  indisponiveis?: string[]
  dias_semana?: string[]
  turnos?: string[]
  obs?: string
}

export interface Cirurgia {
  id: string
  paciente_id: string
  medico_id: string
  tipo: 'convenio' | 'particular'
  convenio_id: string | null
  carteirinha: string | null
  hospital_id: string | null
  procedimentos: { id?: string; codigo: string | null; nome: string }[]
  cid: string | null
  lateralidade: string | null
  opme: string | null
  etapa: Etapa
  prioridade: 'normal' | 'alta' | 'urgente'
  enviado_convenio_em: string | null
  protocolo: string | null
  prazo_resposta: string | null
  senha_autorizacao: string | null
  autorizada_em: string | null
  validade_autorizacao: string | null
  motivo_negativa: string | null
  preferencias: Preferencias
  data_cirurgia: string | null
  hora_cirurgia: string | null
  equipe: { auxiliar?: string; anestesista?: string; instrumentador?: string }
  checklist: Record<string, boolean>
  observacoes: string | null
  etapa_em: string
  criado_por: string
  created_at: string
  pacientes?: { nome: string; telefone: string | null } | null
}

export interface Anexo {
  id: string
  entidade: 'pendencia' | 'nota_fiscal' | 'cirurgia' | 'despesa'
  entidade_id: string
  path: string
  nome: string
  tamanho: number | null
  tipo_mime: string | null
  enviado_por: string
  created_at: string
}

export interface Notificacao { id: string; titulo: string; corpo: string | null; link: string | null; lida: boolean; created_at: string }

export interface PlanoModelo {
  id: string
  nome: string
  descricao: string | null
  qtd_consultas: number
  duracao_dias: number
  valor: number | null
  ativo: boolean
  ordem: number
}

export interface Plano {
  id: string
  paciente_id: string
  modelo_id: string | null
  nome: string
  descricao: string | null
  profissional_id: string
  data_venda: string
  data_inicio: string
  data_fim: string
  qtd_consultas: number
  valor: number
  forma_pagamento: string | null
  parcelas: number
  status: 'ativo' | 'concluido' | 'cancelado'
  observacoes: string | null
  atendimento_id: string | null
  vendido_por: string
  created_at: string
  usadas: number
  restantes: number
  pacientes?: { nome: string; telefone: string | null } | null
}

export interface PlanoUso { id: string; plano_id: string; data: string; atendimento_id: string | null; observacao: string | null; registrado_por: string; created_at: string }

export type MotivoRastreio = 'sem_retorno' | 'pos_procedimento' | 'plano_encerrado' | 'lead_sem_agendamento'
export type ResultadoContato = 'agendou' | 'sem_resposta' | 'retornar_depois' | 'nao_quer' | 'numero_errado' | 'outro'

export interface RastreioItem {
  paciente_id: string
  nome: string
  telefone: string | null
  ultima_data: string | null
  dias: number | null
  ultimo_procedimento: string | null
  ultima_categoria: Categoria | null
  ultimo_tipo: string | null
  profissional_id: string | null
  visitas: number
  motivo: MotivoRastreio
  plano_nome: string | null
  plano_fim: string | null
  ultimo_contato_em: string | null
  ultimo_contato_resultado: ResultadoContato | null
  ultimo_contato_obs: string | null
  tentativas: number
  cadastrado_em: string | null
  origem: string | null
  interesse: string | null
}

export interface ContatoRastreio {
  id: string
  paciente_id: string
  motivo: string | null
  canal: 'whatsapp' | 'ligacao' | 'outro'
  resultado: ResultadoContato
  retornar_em: string | null
  observacao: string | null
  usuario_id: string
  created_at: string
}

export interface Orcamento {
  id: string
  paciente_id: string
  profissional_id: string | null
  descricao: string
  valor: number | null
  data: string
  status: 'aberto' | 'fechado' | 'perdido'
  motivo_perda: string | null
  proximo_contato: string | null
  ultimo_contato_em: string | null
  contatos: number
  observacoes: string | null
  fechado_em: string | null
  criado_por: string | null
  created_at: string
  pacientes?: { nome: string; telefone: string | null } | null
}

export interface Pesquisa {
  id: string
  paciente_id: string
  atendimento_id: string | null
  profissional_id: string | null
  enviada_em: string
  nota: number | null
  comentario: string | null
  respondida_em: string | null
  pediu_avaliacao: boolean
  token: string
  respondida_pelo_link: boolean
  usuario_id: string | null
  pacientes?: { nome: string; telefone: string | null } | null
}

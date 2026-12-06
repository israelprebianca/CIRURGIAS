import type { Categoria, Papel } from './types'

export const brl = (v: number | null | undefined) =>
  v == null ? '—' : v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

export const brlCurto = (v: number) =>
  v >= 1000 ? 'R$ ' + (v / 1000).toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + ' mil' : brl(v)

export const pct = (v: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: 1 }) + '%'

/** Data local no formato AAAA-MM-DD */
export function isoLocal(d = new Date()) {
  const z = new Date(d.getTime() - d.getTimezoneOffset() * 60000)
  return z.toISOString().slice(0, 10)
}
export const hoje = () => isoLocal()

export function dataBR(s: string | null | undefined) {
  if (!s) return '—'
  const [y, m, d] = s.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}
export function dataHoraBR(s: string | null | undefined) {
  if (!s) return '—'
  return new Date(s).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
}
export function addDias(iso: string, dias: number) {
  const d = new Date(iso + 'T12:00:00')
  d.setDate(d.getDate() + dias)
  return isoLocal(d)
}
/** dias inteiros entre agora e a data/hora informada */
export function diasDesde(s: string) {
  return Math.floor((Date.now() - new Date(s).getTime()) / 86400000)
}
export function diasAte(iso: string) {
  return Math.round((new Date(iso + 'T12:00:00').getTime() - new Date(hoje() + 'T12:00:00').getTime()) / 86400000)
}
export function inicioMes(ref: string) { return ref.slice(0, 7) + '-01' }
export function fimMes(ref: string) {
  const [y, m] = ref.split('-').map(Number)
  return isoLocal(new Date(y, m, 0))
}
export function mesAnterior(ref: string) {
  const [y, m] = ref.split('-').map(Number)
  return isoLocal(new Date(y, m - 2, 1))
}
export const nomeMes = (ref: string) =>
  new Date(ref.slice(0, 7) + '-15T12:00:00').toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })

export const CATEGORIAS: Record<Categoria, string> = {
  consulta: 'Consulta',
  retorno: 'Retorno',
  dor: 'Procedimento de dor',
  regenerativa: 'Medicina regenerativa',
  exame: 'Exame (ultrassom)',
  outro: 'Outros',
  plano: 'Plano de acompanhamento',
}
/** Categorias que podem ser usadas no cadastro de procedimentos */
export const CATEGORIAS_PROC = (Object.keys(CATEGORIAS) as Categoria[]).filter(c => c !== 'plano')

export const PAPEIS: Record<Papel, string> = {
  gestor: 'Gestor',
  financeiro: 'Financeiro',
  secretaria: 'Secretária',
  medico: 'Médico / profissional',
}

export const FORMAS: Record<string, string> = {
  pix: 'Pix',
  dinheiro: 'Dinheiro',
  debito: 'Cartão débito',
  credito: 'Cartão crédito',
  boleto: 'Boleto',
  transferencia: 'Transferência',
  convenio: 'Convênio (faturar)',
  cortesia: 'Cortesia',
  plano: 'Incluso no plano',
}

export const norm = (s: string) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')

export function soDigitos(s: string) { return s.replace(/\D/g, '') }

export function linkWhatsApp(telefone: string | null | undefined, texto: string) {
  let n = soDigitos(telefone || '')
  if (n && n.length <= 11) n = '55' + n
  return `https://wa.me/${n}?text=${encodeURIComponent(texto)}`
}

export function erroMsg(e: unknown) {
  const m = (e as { message?: string })?.message || String(e)
  if (m.includes('row-level security')) return 'Você não tem permissão para esta ação.'
  if (m.includes('Invalid login credentials')) return 'E-mail ou senha incorretos.'
  if (m.includes('Email not confirmed')) return 'Confirme seu e-mail pelo link enviado antes de entrar.'
  return m
}

export function fmtTel(t: string | null | undefined) {
  const d = soDigitos(t || '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return t || ''
}

export const STATUS_PENDENCIA = {
  aberta: 'Pendente',
  em_resolucao: 'Em resolução',
  resolvida: 'Resolvido',
  cancelada: 'Cancelada',
} as const

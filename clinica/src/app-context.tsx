import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'
import { aplicarCor, preencherTexto } from './marca'
import { NOME_APP } from './components/Marca'
import type {
  CategoriaAtendimento, Clinica, Config, Convenio, Hospital, Origem, Papel, PrecoConvenio, Procedimento, Profile, Simples,
} from './types'

export interface Cadastros {
  config: Config | null
  convenios: Convenio[]
  procedimentos: Procedimento[]
  precos: PrecoConvenio[]
  origens: Origem[]
  tiposPendencia: Simples[]
  categoriasDespesa: Simples[]
  hospitais: Hospital[]
  usuarios: Profile[]
  categorias: CategoriaAtendimento[]
}

const vazio: Cadastros = {
  config: null, convenios: [], procedimentos: [], precos: [], origens: [],
  tiposPendencia: [], categoriasDespesa: [], hospitais: [], usuarios: [], categorias: [],
}

interface Ctx {
  session: Session | null
  perfil: Profile | null
  /** clínica do usuário logado */
  clinica: Clinica | null
  carregando: boolean
  falha: boolean
  cad: Cadastros
  recarregarCadastros: () => Promise<void>
  recarregarPerfil: () => Promise<void>
  /** perfil, clínica e cadastros (depois de entrar numa clínica) */
  recarregarTudo: () => Promise<void>
  papel: Papel | null
  eh: (...p: Papel[]) => boolean
  veFinanceiro: boolean
  profissionais: Profile[]
  nomeUsuario: (id: string | null | undefined) => string
  /** nome da categoria de atendimento */
  nomeCategoria: (chave: string | null | undefined) => string
  /** categorias que podem ser usadas em procedimentos (ativas, sem as internas) */
  categoriasUso: CategoriaAtendimento[]
  /** troca {clinica}, {medico}, {cidade} (e as variáveis extras) no texto */
  preencher: (texto: string, extra?: Record<string, string | null | undefined>) => string
}

const AppCtx = createContext<Ctx>(null as unknown as Ctx)
export const useApp = () => useContext(AppCtx)

export function AppProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Profile | null>(null)
  const [clinica, setClinica] = useState<Clinica | null>(null)
  const [carregando, setCarregando] = useState(true)
  const [cad, setCad] = useState<Cadastros>(vazio)

  const [falha, setFalha] = useState(false)

  const carregarPerfil = useCallback(async (s: Session | null) => {
    if (!s) { setPerfil(null); setClinica(null); setFalha(false); aplicarCor(null); document.title = NOME_APP; return null }
    const { data, error } = await supabase.from('profiles').select('*').eq('id', s.user.id).maybeSingle()
    const p = data as Profile | null
    let c: Clinica | null = null
    if (p?.clinica_id) c = (await supabase.from('clinicas').select('*').eq('id', p.clinica_id).maybeSingle()).data as Clinica | null
    setFalha(Boolean(error))
    setPerfil(p)
    setClinica(c)
    return p && (!c || c.ativa) ? p : null
  }, [])

  const recarregarCadastros = useCallback(async () => {
    const q = <T,>(p: PromiseLike<{ data: T[] | null }>) => p.then(r => r.data || [])
    const [config, convenios, procedimentos, precos, origens, tiposPendencia, categoriasDespesa, hospitais, usuarios, categorias] =
      await Promise.all([
        supabase.from('config').select('*').maybeSingle().then(r => r.data as Config | null),
        q<Convenio>(supabase.from('convenios').select('*').order('ordem').order('nome')),
        q<Procedimento>(supabase.from('procedimentos').select('*').order('ordem').order('nome')),
        q<PrecoConvenio>(supabase.from('precos_convenio').select('*')),
        q<Origem>(supabase.from('origens').select('*').order('ordem').order('nome')),
        q<Simples>(supabase.from('tipos_pendencia').select('*').order('ordem').order('nome')),
        q<Simples>(supabase.from('categorias_despesa').select('*').order('ordem').order('nome')),
        q<Hospital>(supabase.from('hospitais').select('*').order('nome')),
        q<Profile>(supabase.from('profiles').select('*').order('nome')),
        q<CategoriaAtendimento>(supabase.from('categorias_atendimento').select('*').order('ordem').order('nome')),
      ])
    if (!config) setFalha(true)
    setCad({ config, convenios, procedimentos, precos, origens, tiposPendencia, categoriasDespesa, hospitais, usuarios, categorias })
    if (config) { aplicarCor(config.cor_primaria); document.title = config.nome_clinica }
  }, [])

  useEffect(() => {
    let vivo = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!vivo) return
      setSession(data.session)
      const p = await carregarPerfil(data.session)
      if (p?.ativo) await recarregarCadastros()
      setCarregando(false)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((evento, s) => {
      setSession(s)
      if (evento === 'SIGNED_IN' || evento === 'SIGNED_OUT' || evento === 'USER_UPDATED') {
        // fora do callback para não travar o cliente do Supabase
        setTimeout(async () => {
          const p = await carregarPerfil(s)
          if (p?.ativo) await recarregarCadastros()
          else setCad(vazio)
        }, 0)
      }
    })
    return () => { vivo = false; sub.subscription.unsubscribe() }
  }, [carregarPerfil, recarregarCadastros])

  const valor = useMemo<Ctx>(() => {
    const papel = perfil?.ativo ? perfil.papel : null
    const mapa = new Map(cad.usuarios.map(u => [u.id, u.nome]))
    const cats = new Map(cad.categorias.map(c => [c.chave, c.nome]))
    const vars = { clinica: cad.config?.nome_clinica, medico: cad.config?.medico_principal, cidade: cad.config?.cidade }
    return {
      session, perfil, clinica, carregando, falha, cad, recarregarCadastros,
      recarregarPerfil: async () => { await carregarPerfil(session) },
      recarregarTudo: async () => { const p = await carregarPerfil(session); if (p?.ativo) await recarregarCadastros() },
      papel,
      eh: (...p) => papel != null && p.includes(papel),
      veFinanceiro: papel === 'gestor' || papel === 'financeiro',
      profissionais: cad.usuarios.filter(u => u.ativo && u.atende),
      nomeUsuario: id => (id && mapa.get(id)) || '—',
      nomeCategoria: c => (c && cats.get(c)) || c || '—',
      categoriasUso: cad.categorias.filter(c => c.ativo && !c.sistema),
      preencher: (texto, extra) => preencherTexto(texto, { ...vars, ...extra }),
    }
  }, [session, perfil, clinica, carregando, falha, cad, recarregarCadastros, carregarPerfil])

  return <AppCtx.Provider value={valor}>{children}</AppCtx.Provider>
}

/** Valor sugerido para um procedimento conforme particular/convênio */
export function valorSugerido(cad: Cadastros, procedimentoId: string, tipo: string, convenioId: string | null) {
  const p = cad.procedimentos.find(x => x.id === procedimentoId)
  if (!p) return null
  if (tipo === 'cortesia') return 0
  if (tipo === 'convenio') {
    const pc = cad.precos.find(x => x.procedimento_id === procedimentoId && x.convenio_id === convenioId)
    return pc ? Number(pc.valor) : null
  }
  return p.valor_particular != null ? Number(p.valor_particular) : null
}

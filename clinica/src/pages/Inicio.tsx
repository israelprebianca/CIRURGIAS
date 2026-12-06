import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../supabase'
import { BotaoExportar, num } from '../components/Exportar'
import { useApp } from '../app-context'
import type { Atendimento, Cirurgia, NotaFiscal, Paciente, Pendencia, Plano } from '../types'
import { NovoAtendimento } from './Atendimentos'
import { MinhasPendencias, NovaPendencia } from './Pendencias'
import { alertasPlano } from './Planos'
import { contarRelacionamento } from './Relacionamento'
import { FormNF, ETAPAS_NF } from './NotasFiscais'
import { alertasCirurgia, ETAPAS } from './Cirurgias'
import { Campo, Carregando } from '../components/ui'
import { BarList, ColunasDia, Kpi, Variacao } from '../components/Graficos'
import {
  addDias, brl, brlCurto, dataBR, diasAte, diasDesde, FORMAS, fimMes, hoje, inicioMes, mesAnterior, nomeMes, pct,
} from '../util'

/* ---------------------------------------------------------------------
   "Precisa de ação agora" — usado na secretária, gestor e médico
   --------------------------------------------------------------------- */
interface Acao { chave: string; tom: 'erro' | 'aviso' | 'info' | 'ok'; texto: string; link: string; detalhe?: string }

function useAcoes() {
  const { session, eh } = useApp()
  const uid = session!.user.id
  const equipe = eh('gestor', 'secretaria', 'financeiro')
  const [acoes, setAcoes] = useState<Acao[] | null>(null)
  const { cad, nomeUsuario } = useApp()

  const carregar = useCallback(async () => {
    const lista: Acao[] = []
    const vePend = eh('gestor', 'secretaria', 'medico')
    const [pend, resolv, nfs, cirs, caixa, planos, rastreio] = await Promise.all([
      vePend ? supabase.from('pendencias').select('*').in('status', ['aberta', 'em_resolucao']).neq('profissional_id', uid) : Promise.resolve({ data: [] }),
      vePend ? supabase.from('pendencias').select('*').eq('status', 'resolvida').is('ciente_em', null).gte('resolvido_em', addDias(hoje(), -15)) : Promise.resolve({ data: [] }),
      equipe ? supabase.from('notas_fiscais').select('*').neq('status', 'enviada_paciente') : Promise.resolve({ data: [] }),
      supabase.from('cirurgias').select('*, pacientes(nome, telefone)').in('etapa', ['indicada', 'autorizacao', 'a_agendar', 'agendada']),
      equipe ? supabase.from('caixa_fechamentos').select('id').eq('usuario_id', uid).eq('data', hoje()) : Promise.resolve({ data: [{}] }),
      equipe ? supabase.from('planos_resumo').select('*, pacientes(nome, telefone)').eq('status', 'ativo') : Promise.resolve({ data: [] }),
      eh('gestor', 'secretaria') ? supabase.rpc('rastreio_pacientes') : Promise.resolve({ data: [] }),
    ])
    const qtdRastreio = ((rastreio.data as unknown[]) || []).length
    if (qtdRastreio > 0) {
      lista.push({ chave: 'rastreio', tom: 'info', texto: `${qtdRastreio} paciente(s) para contatar no rastreio de retorno`, detalhe: 'sem retorno, pós-procedimento, planos encerrados e contatos que não agendaram', link: '/rastreio' })
    }
    if (eh('gestor', 'secretaria')) {
      const c = await contarRelacionamento(cad.config?.orcamento_dias ?? 3)
      if (c.orcamentos) lista.push({ chave: 'orc', tom: 'aviso', texto: `${c.orcamentos} orçamento(s) em aberto para cobrar`, detalhe: 'procedimentos indicados que o paciente ainda não fechou', link: '/rastreio?aba=orcamentos' })
      if (c.aniversarios) lista.push({ chave: 'aniv', tom: 'info', texto: `🎂 ${c.aniversarios} aniversariante(s) para dar parabéns`, link: '/rastreio?aba=aniversarios' })
      if (c.nps) lista.push({ chave: 'nps', tom: 'info', texto: `${c.nps} pesquisa(s) de satisfação para enviar`, link: '/rastreio?aba=nps' })
      if (c.indicacoes) lista.push({ chave: 'ind', tom: 'ok', texto: `${c.indicacoes} indicação(ões) para agradecer`, link: '/rastreio?aba=indicacoes' })
    }
    for (const p of (resolv.data as Pendencia[]) || []) {
      if (p.criado_por === uid || eh('secretaria')) {
        lista.push({ chave: 'r' + p.id, tom: 'ok', texto: `Resolvida: ${p.tipo}${p.paciente_nome ? ' — ' + p.paciente_nome : ''}`, detalhe: `por ${nomeUsuario(p.resolvido_por)}`, link: '/pendencias?id=' + p.id })
      }
    }
    // as minhas pendências aparecem no painel "Minhas pendências"; aqui só as atrasadas dos outros
    for (const p of (pend.data as Pendencia[]) || []) {
      const atrasada = p.prazo && diasAte(p.prazo) < 0
      if (atrasada && (equipe || p.criado_por === uid)) {
        lista.push({
          chave: 'p' + p.id, tom: 'erro',
          texto: `Pendência atrasada (${nomeUsuario(p.profissional_id)}): ${p.tipo}${p.paciente_nome ? ' — ' + p.paciente_nome : ''}`,
          detalhe: 'prazo ' + dataBR(p.prazo), link: '/pendencias?id=' + p.id,
        })
      }
    }
    for (const pl of (planos.data as Plano[]) || []) {
      if (diasAte(pl.data_fim) < 0) continue // plano já vencido aparece no rastreio
      for (const a of alertasPlano(pl)) {
        lista.push({ chave: 'pl' + pl.id + a.texto, tom: a.tom === 'erro' ? 'aviso' : a.tom, texto: `Plano de ${pl.pacientes?.nome}: ${a.texto}`, detalhe: 'oportunidade de renovação', link: '/planos?id=' + pl.id })
      }
    }
    const alertaNf = cad.config?.nf_alerta_dias ?? 3
    for (const n of (nfs.data as NotaFiscal[]) || []) {
      const d = diasDesde(n.status_em)
      if (d >= alertaNf) {
        const et = ETAPAS_NF.find(e => e.id === n.status)
        lista.push({ chave: 'n' + n.id, tom: 'aviso', texto: `Nota fiscal parada: ${n.paciente_nome}`, detalhe: `${et?.rotulo} há ${d} dias`, link: '/notas-fiscais' })
      }
    }
    for (const c of (cirs.data as Cirurgia[]) || []) {
      for (const a of alertasCirurgia(c)) {
        lista.push({ chave: 'c' + c.id + a.texto, tom: a.tom, texto: `Cirurgia ${c.pacientes?.nome}: ${a.texto}`, link: '/cirurgias?id=' + c.id })
      }
    }
    if (equipe && !(caixa.data || []).length && new Date().getHours() >= 16 && eh('secretaria')) {
      lista.push({ chave: 'caixa', tom: 'aviso', texto: 'Fechamento de caixa de hoje ainda não registrado', link: '/caixa' })
    }
    const peso = { erro: 0, aviso: 1, ok: 2, info: 3 }
    setAcoes(lista.sort((a, b) => peso[a.tom] - peso[b.tom]))
  }, [uid, equipe, eh, cad.config, nomeUsuario])

  useEffect(() => { carregar() }, [carregar])
  return { acoes, recarregar: carregar }
}

function PainelAcoes({ acoes }: { acoes: Acao[] | null }) {
  const nav = useNavigate()
  return (
    <div className="painel">
      <h2>Precisa de ação agora</h2>
      {!acoes ? <Carregando /> : acoes.length === 0 ? <div className="vazio">Tudo em dia! ✓</div> : (
        <ul className="acoes-lista">
          {acoes.map(a => (
            <li key={a.chave}>
              <button className={`acao acao-${a.tom}`} onClick={() => nav(a.link)}>
                <span>{a.texto}</span>{a.detalhe && <span className="mudo pequeno">{a.detalhe}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------------
   Secretária
   --------------------------------------------------------------------- */
function PainelSecretaria() {
  const { perfil } = useApp()
  const nav = useNavigate()
  const { acoes, recarregar } = useAcoes()
  const [modal, setModal] = useState<'atend' | 'pend' | 'nf' | null>(null)
  const [qtdHoje, setQtdHoje] = useState<number | null>(null)

  const contar = useCallback(async () => {
    const { count } = await supabase.from('atendimentos').select('id', { count: 'exact', head: true }).eq('data', hoje())
    setQtdHoje(count || 0)
  }, [])
  useEffect(() => { contar() }, [contar])

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (modal || (e.target as HTMLElement).closest('input, textarea, select')) return
      if (e.key === 'a') { e.preventDefault(); setModal('atend') }
      if (e.key === 'p') { e.preventDefault(); setModal('pend') }
      if (e.key === 'n') { e.preventDefault(); setModal('nf') }
      if (e.key === 'm') { e.preventDefault(); nav('/mensagens') }
    }
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [modal, nav])

  const saudacao = new Date().getHours() < 12 ? 'Bom dia' : new Date().getHours() < 18 ? 'Boa tarde' : 'Boa noite'

  return (
    <div>
      <div className="pagina-cab">
        <div>
          <h1>{saudacao}, {perfil?.nome.split(' ')[0]}!</h1>
          <p className="mudo">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}
            {qtdHoje != null && <> · você lançou <b>{qtdHoje}</b> atendimento(s) hoje</>}</p>
        </div>
      </div>
      <div className="atalhos">
        <button className="atalho atalho-principal" onClick={() => setModal('atend')}><span>🩺</span>Novo atendimento<kbd>A</kbd></button>
        <button className="atalho" onClick={() => setModal('pend')}><span>📌</span>Nova pendência<kbd>P</kbd></button>
        <button className="atalho" onClick={() => setModal('nf')}><span>🧾</span>Nota fiscal<kbd>N</kbd></button>
        <button className="atalho" onClick={() => nav('/mensagens')}><span>💬</span>Mensagens WhatsApp<kbd>M</kbd></button>
        <button className="atalho" onClick={() => nav('/planos')}><span>📋</span>Planos de acompanhamento</button>
        <button className="atalho" onClick={() => nav('/cirurgias')}><span>🏥</span>Cirurgias</button>
        <button className="atalho" onClick={() => nav('/caixa')}><span>💵</span>Fechar caixa</button>
      </div>
      <div className="grade-paineis">
        <MinhasPendencias />
        <PainelAcoes acoes={acoes} />
      </div>
      {modal === 'atend' && <NovoAtendimento onClose={() => setModal(null)} onSalvo={contar} />}
      {modal === 'pend' && <NovaPendencia onClose={() => setModal(null)} onSalvo={recarregar} />}
      {modal === 'nf' && <FormNF nf={null} onClose={() => { setModal(null); recarregar() }} onSalvo={() => {}} />}
    </div>
  )
}

/* ---------------------------------------------------------------------
   Médico / profissional
   --------------------------------------------------------------------- */
function PainelMedico() {
  const { perfil, session } = useApp()
  const { acoes } = useAcoes()
  const [mes, setMes] = useState<Atendimento[] | null>(null)
  const [cirs, setCirs] = useState<Cirurgia[]>([])
  const [novo, setNovo] = useState(false)
  const uid = session!.user.id

  const carregar = useCallback(async () => {
    const [a, c] = await Promise.all([
      supabase.from('atendimentos').select('*').eq('profissional_id', uid).gte('data', inicioMes(hoje())).lte('data', hoje()),
      supabase.from('cirurgias').select('*, pacientes(nome, telefone)').eq('medico_id', uid).eq('etapa', 'agendada').gte('data_cirurgia', hoje()).order('data_cirurgia'),
    ])
    setMes((a.data as Atendimento[]) || [])
    setCirs((c.data as Cirurgia[]) || [])
  }, [uid])
  useEffect(() => { carregar() }, [carregar])

  const total = (mes || []).reduce((s, a) => s + Number(a.valor), 0)
  const repasse = (mes || []).reduce((s, a) => s + Number(a.valor) * Number(a.repasse_percentual || 0) / 100, 0)

  return (
    <div>
      <div className="pagina-cab">
        <h1>Olá, {perfil?.nome.split(' ')[0]}!</h1>
        <button className="btn" onClick={() => setNovo(true)}>+ Lançar atendimento</button>
      </div>
      <div className="kpis">
        <Kpi rotulo={`Atendimentos em ${nomeMes(hoje())}`} valor={String(mes?.length ?? '…')} />
        <Kpi rotulo="Produção do mês" valor={brl(total)} />
        <Kpi rotulo="Seu repasse estimado" valor={brl(repasse)} />
      </div>
      <MinhasPendencias />
      <div className="grade-paineis">
        <PainelAcoes acoes={acoes} />
        <div className="painel">
          <h2>Próximas cirurgias</h2>
          {cirs.length === 0 ? <div className="vazio">Nenhuma cirurgia agendada.</div> : (
            <ul className="lista-simples">
              {cirs.map(c => <li key={c.id}><Link to={'/cirurgias?id=' + c.id}>{dataBR(c.data_cirurgia)} — {c.pacientes?.nome}</Link> <span className="mudo">{c.procedimentos.map(p => p.nome).join(' + ')}</span></li>)}
            </ul>
          )}
        </div>
      </div>
      {novo && <NovoAtendimento onClose={() => setNovo(false)} onSalvo={carregar} />}
    </div>
  )
}

/* ---------------------------------------------------------------------
   Dashboard (gestor e financeiro)
   --------------------------------------------------------------------- */
type AtComPac = Atendimento & { pacientes: { nome: string; origem_id: string | null; indicado_por: string | null; created_at: string } | null }

export function Dashboard() {
  const { cad, nomeUsuario, nomeCategoria } = useApp()
  const { acoes } = useAcoes()
  const [mes, setMes] = useState(hoje().slice(0, 7))
  const [dados, setDados] = useState<{
    at: AtComPac[]; anterior: number; despesas: number; despesasPagas: number; novos: Paciente[]; cirs: { etapa: string }[]
  } | null>(null)
  const [novo, setNovo] = useState(false)

  const carregar = useCallback(async () => {
    setDados(null)
    const ref = mes + '-01'
    const ini = inicioMes(ref), fim = fimMes(ref)
    const ant = mesAnterior(ref)
    const [at, pr, de, nv, ci] = await Promise.all([
      supabase.from('atendimentos').select('*, pacientes(nome, origem_id, indicado_por, created_at)').gte('data', ini).lte('data', fim).limit(10000),
      supabase.from('atendimentos').select('valor').gte('data', inicioMes(ant)).lte('data', fimMes(ant)).limit(10000),
      supabase.from('despesas').select('valor, pago').gte('data', ini).lte('data', fim),
      supabase.from('pacientes').select('*').gte('created_at', ini + 'T00:00:00').lte('created_at', fim + 'T23:59:59'),
      supabase.from('cirurgias').select('etapa').in('etapa', ['indicada', 'autorizacao', 'a_agendar', 'agendada']),
    ])
    setDados({
      at: (at.data as AtComPac[]) || [],
      anterior: (pr.data || []).reduce((s, a) => s + Number(a.valor), 0),
      despesas: (de.data || []).reduce((s, d) => s + Number(d.valor), 0),
      despesasPagas: (de.data || []).filter(d => d.pago).reduce((s, d) => s + Number(d.valor), 0),
      novos: (nv.data as Paciente[]) || [],
      cirs: ci.data || [],
    })
  }, [mes])
  useEffect(() => { carregar() }, [carregar])

  const r = useMemo(() => {
    if (!dados) return null
    const at = dados.at
    const soma = (l: AtComPac[]) => l.reduce((s, a) => s + Number(a.valor), 0)
    const total = soma(at)
    const repasse = at.reduce((s, a) => s + Number(a.valor) * Number(a.repasse_percentual || 0) / 100, 0)
    const agrupa = (chave: (a: AtComPac) => string) => {
      const m = new Map<string, { valor: number; qtd: number }>()
      for (const a of at) {
        const k = chave(a)
        const x = m.get(k) || { valor: 0, qtd: 0 }
        x.valor += Number(a.valor); x.qtd++
        m.set(k, x)
      }
      return [...m.entries()].map(([rotulo, v]) => ({ rotulo, valor: v.valor, qtd: v.qtd })).sort((a, b) => b.valor - a.valor)
    }
    const conv = new Map(cad.convenios.map(c => [c.id, c.nome]))
    const orig = new Map(cad.origens.map(o => [o.id, o.nome]))
    const pacientes = new Set(at.map(a => a.paciente_id).filter(Boolean))
    // dias do mês
    const ref = mes + '-01'
    const dias: { dia: string; valor: number; qtd: number }[] = []
    for (let d = inicioMes(ref); d <= fimMes(ref); d = addDias(d, 1)) dias.push({ dia: d, valor: 0, qtd: 0 })
    for (const a of at) { const x = dias.find(d => d.dia === a.data); if (x) { x.valor += Number(a.valor); x.qtd++ } }
    // origem: pacientes novos no mês e faturamento por origem
    const novosPorOrigem = new Map<string, number>()
    for (const p of dados.novos) {
      const k = p.origem_id ? orig.get(p.origem_id) || '—' : 'Não informada'
      novosPorOrigem.set(k, (novosPorOrigem.get(k) || 0) + 1)
    }
    const indicadores = new Map<string, number>()
    for (const p of dados.novos) if (p.indicado_por) indicadores.set(p.indicado_por.trim(), (indicadores.get(p.indicado_por.trim()) || 0) + 1)
    // repasse por profissional
    const profs = new Map<string, { valor: number; repasse: number; qtd: number }>()
    for (const a of at) {
      const x = profs.get(a.profissional_id) || { valor: 0, repasse: 0, qtd: 0 }
      x.valor += Number(a.valor); x.repasse += Number(a.valor) * Number(a.repasse_percentual || 0) / 100; x.qtd++
      profs.set(a.profissional_id, x)
    }
    return {
      total, repasse, qtd: at.length, pacientes: pacientes.size,
      ticket: pacientes.size ? total / pacientes.size : 0,
      particular: soma(at.filter(a => a.tipo === 'particular')),
      convenio: soma(at.filter(a => a.tipo === 'convenio')),
      dias,
      porCategoria: agrupa(a => nomeCategoria(a.categoria)),
      porPagador: agrupa(a => a.tipo === 'convenio' ? conv.get(a.convenio_id!) || 'Convênio' : a.tipo === 'cortesia' ? 'Cortesia'
        : a.tipo === 'plano' ? 'Consultas de plano' : a.categoria === 'plano' ? 'Venda de planos' : 'Particular'),
      porForma: agrupa(a => a.forma_pagamento ? FORMAS[a.forma_pagamento] : '—').filter(x => ![FORMAS.convenio, FORMAS.cortesia, FORMAS.plano].includes(x.rotulo)),
      porProcedimento: agrupa(a => a.descricao || '—').slice(0, 8),
      porOrigemValor: agrupa(a => a.pacientes?.origem_id ? orig.get(a.pacientes.origem_id) || '—' : 'Não informada'),
      novosPorOrigem: [...novosPorOrigem.entries()].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor),
      indicadores: [...indicadores.entries()].map(([rotulo, valor]) => ({ rotulo, valor })).sort((a, b) => b.valor - a.valor).slice(0, 8),
      profs: [...profs.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.valor - a.valor),
    }
  }, [dados, cad, mes])

  const mesAtual = mes === hoje().slice(0, 7)
  const resultado = r && dados ? r.total - r.repasse - dados.despesas : 0
  const contagemEtapas = (e: string) => (dados?.cirs || []).filter(c => c.etapa === e).length

  return (
    <div>
      <div className="pagina-cab">
        <div>
          <h1>Painel da clínica</h1>
          <p className="mudo">{nomeMes(mes + '-01')}{mesAtual && ' (até hoje)'}</p>
        </div>
        <div className="linha-botoes">
          <Campo rotulo="Mês"><input type="month" value={mes} max={hoje().slice(0, 7)} onChange={e => e.target.value && setMes(e.target.value)} /></Campo>
          <button className="btn" onClick={() => setNovo(true)}>+ Atendimento</button>
        </div>
      </div>

      <MinhasPendencias limite={6} />
      {!r || !dados ? <Carregando /> : (
        <>
          <div className="kpis">
            <Kpi rotulo="Faturamento bruto" valor={brl(r.total)} sub={<Variacao atual={r.total} anterior={dados.anterior} />} />
            <Kpi rotulo="Atendimentos" valor={String(r.qtd)} sub={`${r.pacientes} paciente(s) · ticket ${brl(r.ticket)}`} />
            <Kpi rotulo="Particular × convênio" valor={r.total ? pct(r.particular / r.total * 100) + ' particular' : '—'} sub={`${brlCurto(r.particular)} · ${brlCurto(r.convenio)} convênio`} />
            <Kpi rotulo="Repasse a profissionais" valor={brl(r.repasse)} sub={`Clínica fica com ${brl(r.total - r.repasse)}`} />
            <Kpi rotulo="Despesas do mês" valor={brl(dados.despesas)} sub={`${brl(dados.despesasPagas)} já pagas`} />
            <Kpi rotulo="Resultado estimado" valor={brl(resultado)} tom={resultado >= 0 ? 'ok' : 'erro'} sub="Faturamento − repasses − despesas" />
          </div>

          <div className="painel">
            <h2>Faturamento por dia</h2>
            <ColunasDia dias={r.dias} formatar={brlCurto} />
          </div>

          <div className="grade-paineis">
            <div className="painel">
              <h2>Por categoria</h2>
              <BarList itens={r.porCategoria.map(x => ({ ...x, detalhe: `${x.qtd}x` }))} formatar={brl} />
            </div>
            <div className="painel">
              <h2>Particular e convênios</h2>
              <BarList itens={r.porPagador.map(x => ({ ...x, detalhe: `${x.qtd}x` }))} formatar={brl} />
            </div>
            <div className="painel">
              <div className="painel-cab"><h2>Origem dos pacientes novos</h2><Link className="pequeno" to="/marketing">Relatório de marketing →</Link></div>
              <p className="mudo pequeno">{dados.novos.length} paciente(s) novo(s) cadastrados no mês</p>
              <BarList itens={r.novosPorOrigem} formatar={v => `${v} paciente${v > 1 ? 's' : ''}`} vazio="Nenhum paciente novo no mês." />
            </div>
            <div className="painel">
              <h2>Faturamento por origem do paciente</h2>
              <p className="mudo pequeno">Qual canal traz mais receita (todos os atendimentos do mês)</p>
              <BarList itens={r.porOrigemValor.map(x => ({ ...x, detalhe: `${x.qtd}x` }))} formatar={brl} />
            </div>
            <div className="painel">
              <h2>Quem mais indicou</h2>
              <BarList itens={r.indicadores} formatar={v => `${v} indicação${v > 1 ? 'ões' : ''}`} vazio="Nenhuma indicação registrada no mês." />
            </div>
            <div className="painel">
              <h2>Procedimentos que mais faturaram</h2>
              <BarList itens={r.porProcedimento.map(x => ({ ...x, detalhe: `${x.qtd}x` }))} formatar={brl} />
            </div>
            <div className="painel">
              <h2>Formas de pagamento (particular)</h2>
              <BarList itens={r.porForma} formatar={brl} />
            </div>
            <div className="painel">
              <h2>Cirurgias em andamento</h2>
              <ul className="lista-simples">
                {ETAPAS.slice(0, 4).map(e => <li key={e.id}><Link to="/cirurgias">{e.rotulo}</Link>: <b>{contagemEtapas(e.id)}</b></li>)}
              </ul>
            </div>
          </div>

          <div className="painel">
            <div className="painel-cab">
              <h2>Produção e repasse por profissional</h2>
              <BotaoExportar nome={`repasse-${mes}`} className="btn btn-sec btn-peq" linhas={r.profs} colunas={[
                ['Mês', () => mes], ['Profissional', p => nomeUsuario(p.id)], ['Atendimentos', p => p.qtd], ['Produção (R$)', p => num(p.valor)],
                ['Repasse ao profissional (R$)', p => num(p.repasse)], ['Fica na clínica (R$)', p => num(p.valor - p.repasse)],
              ]} />
            </div>
            {r.profs.length === 0 ? <div className="vazio pequeno">Sem atendimentos.</div> : (
              <div className="tabela-wrap">
                <table className="tabela">
                  <thead><tr><th>Profissional</th><th className="num">Atendimentos</th><th className="num">Produção</th><th className="num">Repasse ao profissional</th><th className="num">Fica na clínica</th></tr></thead>
                  <tbody>
                    {r.profs.map(p => (
                      <tr key={p.id}><td>{nomeUsuario(p.id)}</td><td className="num">{p.qtd}</td><td className="num">{brl(p.valor)}</td><td className="num">{brl(p.repasse)}</td><td className="num">{brl(p.valor - p.repasse)}</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
      <PainelAcoes acoes={acoes} />
      {novo && <NovoAtendimento onClose={() => setNovo(false)} onSalvo={carregar} />}
    </div>
  )
}

export function Inicio() {
  const { papel } = useApp()
  if (papel === 'secretaria') return <PainelSecretaria />
  if (papel === 'medico') return <PainelMedico />
  return <Dashboard />
}


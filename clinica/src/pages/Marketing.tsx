import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { useApp } from '../app-context'
import type { LeadMarketing, SituacaoLead } from '../types'
import { Badge, Campo, Carregando, Modal, Vazio, useToast } from '../components/ui'
import { Kpi } from '../components/Graficos'
import { baixarPlanilha, num, type ColunaExport } from '../components/Exportar'
import { brl, dataBR, erroMsg, fimMes, fmtTel, hoje, inicioMes, linkWhatsApp, norm, pct, soDigitos } from '../util'

const SITUACOES: Record<SituacaoLead, string> = { novo: 'Novo contato', agendou: 'Agendou', sem_interesse: 'Não fechou' }

/** Etapa do funil: quem já consultou conta como "compareceu", independentemente da situação marcada. */
function etapa(l: LeadMarketing): 'compareceu' | SituacaoLead {
  return l.atendimentos > 0 ? 'compareceu' : l.situacao_lead
}

function NovoLead({ campanhas, onClose, onSalvo }: { campanhas: string[]; onClose: () => void; onSalvo: () => void }) {
  const { cad } = useApp()
  const toast = useToast()
  const origens = cad.origens.filter(o => o.ativo)
  const [f, setF] = useState({ nome: '', telefone: '', nascimento: '', origem_id: '', indicado_por: '', campanha: '', interesse: '', situacao_lead: 'novo' as SituacaoLead })
  const [salvando, setSalvando] = useState(false)
  const origem = origens.find(o => o.id === f.origem_id)

  async function salvar() {
    if (!f.nome.trim()) { toast('Informe o nome', 'erro'); return }
    if (!f.origem_id) { toast('Escolha por qual canal o contato chegou', 'erro'); return }
    const tel = soDigitos(f.telefone)
    if (tel.length >= 8) {
      const { data } = await supabase.from('pacientes').select('nome').ilike('telefone', `%${tel.slice(-8)}%`).limit(1)
      if (data?.length && !window.confirm(`Já existe um cadastro com esse telefone (${data[0].nome}). Cadastrar mesmo assim?`)) return
    }
    setSalvando(true)
    const { error } = await supabase.from('pacientes').insert({
      nome: f.nome.trim(), telefone: tel || null, origem_id: f.origem_id, data_nascimento: f.nascimento || null,
      indicado_por: origem?.pede_quem ? f.indicado_por.trim() || null : null,
      campanha: f.campanha.trim() || null, interesse: f.interesse.trim() || null, situacao_lead: f.situacao_lead,
    })
    setSalvando(false)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast('Contato cadastrado'); onSalvo(); onClose()
  }

  return (
    <Modal titulo="Novo contato (lead)" onClose={onClose} largo
      rodape={<button className="btn" disabled={salvando} onClick={salvar}>Salvar</button>}>
      <div className="grade-2">
        <Campo rotulo="Nome *"><input autoFocus value={f.nome} onChange={e => setF({ ...f, nome: e.target.value })} /></Campo>
        <Campo rotulo="WhatsApp / telefone"><input inputMode="tel" value={f.telefone} placeholder="(45) 99999-9999" onChange={e => setF({ ...f, telefone: e.target.value })} /></Campo>
      </div>
      <div className="secao-titulo">Por onde chegou? *</div>
      <div className="chips">
        {origens.map(o => (
          <button type="button" key={o.id} className={`chip ${f.origem_id === o.id ? 'chip-on' : ''}`} onClick={() => setF({ ...f, origem_id: o.id })}>{o.nome}</button>
        ))}
      </div>
      <div className="grade-2" style={{ marginTop: 10 }}>
        {origem?.pede_quem && <Campo rotulo="Quem indicou?"><input value={f.indicado_por} onChange={e => setF({ ...f, indicado_por: e.target.value })} /></Campo>}
        <Campo rotulo="Campanha / anúncio / post" dica="Opcional. Ex.: anúncio PRP dezembro, post joelho, programa da rádio">
          <input list="campanhas" value={f.campanha} onChange={e => setF({ ...f, campanha: e.target.value })} />
          <datalist id="campanhas">{campanhas.map(c => <option key={c} value={c} />)}</datalist>
        </Campo>
        <Campo rotulo="Data de nascimento" dica="Opcional, para a mensagem de aniversário"><input type="date" value={f.nascimento} onChange={e => setF({ ...f, nascimento: e.target.value })} /></Campo>
        <Campo rotulo="O que procura?" dica="Ex.: dor lombar, PRP joelho, infiltração">
          <input value={f.interesse} onChange={e => setF({ ...f, interesse: e.target.value })} />
        </Campo>
      </div>
      <div className="secao-titulo">Situação</div>
      <div className="chips">
        {(Object.keys(SITUACOES) as SituacaoLead[]).map(k => (
          <button type="button" key={k} className={`chip ${f.situacao_lead === k ? 'chip-on' : ''}`} onClick={() => setF({ ...f, situacao_lead: k })}>{SITUACOES[k]}</button>
        ))}
      </div>
      <p className="mudo pequeno">Quando o paciente consultar (atendimento lançado), ele passa sozinho para "Compareceu".</p>
    </Modal>
  )
}

interface LinhaCanal { mes?: string; canal: string; leads: number; agendaram: number; compareceram: number; naoFechou: number; faturamento: number }

function agrupar(lista: LeadMarketing[], porMes: boolean): LinhaCanal[] {
  const m = new Map<string, LinhaCanal>()
  for (const l of lista) {
    const mes = l.cadastrado_em.slice(0, 7)
    const k = (porMes ? mes + '|' : '') + l.origem
    if (!m.has(k)) m.set(k, { mes: porMes ? mes : undefined, canal: l.origem, leads: 0, agendaram: 0, compareceram: 0, naoFechou: 0, faturamento: 0 })
    const x = m.get(k)!
    const e = etapa(l)
    x.leads++
    if (e === 'agendou' || e === 'compareceu') x.agendaram++
    if (e === 'compareceu') x.compareceram++
    if (e === 'sem_interesse') x.naoFechou++
    x.faturamento += Number(l.faturamento || 0)
  }
  return [...m.values()].sort((a, b) => (a.mes || '').localeCompare(b.mes || '') || b.leads - a.leads)
}

export function Marketing() {
  const { veFinanceiro, nomeUsuario, cad } = useApp()
  const toast = useToast()
  const [de, setDe] = useState(inicioMes(hoje()))
  const [ate, setAte] = useState(hoje())
  const [lista, setLista] = useState<LeadMarketing[] | null>(null)
  const [canal, setCanal] = useState('')
  const [fase, setFase] = useState<'' | 'compareceu' | SituacaoLead>('')
  const [busca, setBusca] = useState('')
  const [novo, setNovo] = useState(false)
  const [comValores, setComValores] = useState(false)

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('marketing_leads', { inicio: de, fim: ate })
    if (error) toast(erroMsg(error), 'erro')
    setLista((data as LeadMarketing[]) || [])
  }, [de, ate, toast])
  useEffect(() => { carregar() }, [carregar])

  const todos = lista || []
  const porCanal = useMemo(() => agrupar(todos, false), [todos])
  const campanhas = useMemo(() => [...new Set(todos.map(l => l.campanha).filter(Boolean) as string[])], [todos])
  const t = norm(busca.trim())
  const filtrada = todos.filter(l => (!canal || l.origem === canal) && (!fase || etapa(l) === fase) &&
    (!t || norm(`${l.nome} ${l.campanha || ''} ${l.interesse || ''}`).includes(t)))

  const tot = agrupar(todos.map(l => ({ ...l, origem: 'Total' })), false)[0]
  const valores = veFinanceiro && comValores

  async function mudarSituacao(l: LeadMarketing, s: SituacaoLead) {
    const { error } = await supabase.from('pacientes').update({ situacao_lead: s }).eq('id', l.paciente_id)
    if (error) toast(erroMsg(error), 'erro'); else carregar()
  }

  function periodo(p: 'mes' | 'ant' | '3m' | 'ano') {
    const h = hoje()
    if (p === 'mes') { setDe(inicioMes(h)); setAte(h) }
    if (p === 'ant') { const d = new Date(h + 'T12:00'); d.setMonth(d.getMonth() - 1); const r = d.toISOString().slice(0, 10); setDe(inicioMes(r)); setAte(fimMes(r)) }
    if (p === '3m') { const d = new Date(h + 'T12:00'); d.setMonth(d.getMonth() - 2); setDe(inicioMes(d.toISOString().slice(0, 10))); setAte(h) }
    if (p === 'ano') { setDe(h.slice(0, 4) + '-01-01'); setAte(h) }
  }

  const colsCanal: ColunaExport<LinhaCanal>[] = [
    ['Mês', x => x.mes ?? `${dataBR(de)} a ${dataBR(ate)}`], ['Canal', x => x.canal], ['Leads', x => x.leads],
    ['Agendaram', x => x.agendaram], ['Compareceram', x => x.compareceram], ['Não fecharam', x => x.naoFechou],
    ['Conversão lead → consulta (%)', x => x.leads ? (x.compareceram / x.leads * 100).toFixed(1).replace('.', ',') : ''],
    ...(valores ? [['Faturamento gerado (R$)', (x: LinhaCanal) => num(x.faturamento)]] as ColunaExport<LinhaCanal>[] : []),
  ]
  const colsLeadsAgencia: ColunaExport<LeadMarketing>[] = [
    ['Data do contato', l => dataBR(l.cadastrado_em)], ['Canal', l => l.origem], ['Campanha / anúncio', l => l.campanha],
    ['Interesse', l => l.interesse], ['Situação', l => etapa(l) === 'compareceu' ? 'Compareceu' : SITUACOES[l.situacao_lead]],
    ['1ª consulta', l => dataBR(l.primeira_consulta)],
    ['Dias até consultar', l => l.primeira_consulta ? Math.max(0, Math.round((Date.parse(l.primeira_consulta) - Date.parse(l.cadastrado_em)) / 864e5)) : ''],
    ...(valores ? [['Faturamento (R$)', (l: LeadMarketing) => num(l.faturamento)]] as ColunaExport<LeadMarketing>[] : []),
  ]
  const colsLeadsInterno: ColunaExport<LeadMarketing>[] = [
    ['Nome', l => l.nome], ['Telefone', l => fmtTel(l.telefone)], ...colsLeadsAgencia, ['Quem indicou', l => l.indicado_por],
    ['Atendimentos', l => l.atendimentos], ['Cadastrado por', l => l.criado_por ? nomeUsuario(l.criado_por) : ''],
  ]

  return (
    <div>
      <div className="pagina-cab">
        <div>
          <h1>Leads e marketing</h1>
          <p className="mudo">Por qual canal cada contato chegou e quantos viraram consulta.</p>
        </div>
        <button className="btn" onClick={() => setNovo(true)}>+ Novo contato</button>
      </div>

      <div className="filtros">
        <Campo rotulo="De"><input type="date" value={de} onChange={e => e.target.value && setDe(e.target.value)} /></Campo>
        <Campo rotulo="Até"><input type="date" value={ate} onChange={e => e.target.value && setAte(e.target.value)} /></Campo>
        <div className="chips" style={{ alignSelf: 'flex-end' }}>
          <button className="chip" onClick={() => periodo('mes')}>Este mês</button>
          <button className="chip" onClick={() => periodo('ant')}>Mês passado</button>
          <button className="chip" onClick={() => periodo('3m')}>3 meses</button>
          <button className="chip" onClick={() => periodo('ano')}>Este ano</button>
        </div>
      </div>

      {!lista ? <Carregando /> : (
        <>
          <div className="kpis">
            <Kpi rotulo="Contatos (leads)" valor={String(tot?.leads || 0)} />
            <Kpi rotulo="Agendaram" valor={String(tot?.agendaram || 0)} sub={tot?.leads ? pct(tot.agendaram / tot.leads * 100) + ' dos contatos' : undefined} />
            <Kpi rotulo="Compareceram" valor={String(tot?.compareceram || 0)} sub={tot?.leads ? pct(tot.compareceram / tot.leads * 100) + ' de conversão' : undefined} />
            {veFinanceiro && <Kpi rotulo="Faturamento dos novos" valor={brl(tot?.faturamento || 0)} sub="atendimentos destes pacientes" />}
          </div>

          <div className="painel">
            <div className="painel-cab">
              <h2>Por canal</h2>
              <div className="linha-botoes">
                {veFinanceiro && <label className="check pequeno"><input type="checkbox" checked={comValores} onChange={e => setComValores(e.target.checked)} /> Incluir faturamento na exportação</label>}
                <button className="btn btn-sec btn-peq" disabled={!todos.length} onClick={() => baixarPlanilha('marketing-resumo-por-canal', colsCanal, porCanal)}>⬇ Resumo por canal</button>
                <button className="btn btn-sec btn-peq" disabled={!todos.length} onClick={() => baixarPlanilha('marketing-por-mes-e-canal', colsCanal, agrupar(todos, true))}>⬇ Por mês e canal</button>
                <button className="btn btn-sec btn-peq" disabled={!todos.length} onClick={() => baixarPlanilha('marketing-leads-sem-dados-pessoais', colsLeadsAgencia, todos)}>⬇ Leads (sem nomes)</button>
              </div>
            </div>
            <p className="mudo pequeno">Os três botões acima geram planilhas <b>sem nome nem telefone dos pacientes</b>, prontas para enviar à agência (LGPD).</p>
            {porCanal.length === 0 ? <div className="vazio pequeno">Nenhum contato cadastrado no período.</div> : (
              <div className="tabela-wrap">
                <table className="tabela">
                  <thead><tr><th>Canal</th><th className="num">Leads</th><th className="num">Agendaram</th><th className="num">Compareceram</th><th className="num">Conversão</th>{veFinanceiro && <th className="num">Faturamento</th>}</tr></thead>
                  <tbody>
                    {porCanal.map(x => (
                      <tr key={x.canal} className="clicavel" onClick={() => setCanal(canal === x.canal ? '' : x.canal)}>
                        <td><b>{x.canal}</b></td><td className="num">{x.leads}</td><td className="num">{x.agendaram}</td><td className="num">{x.compareceram}</td>
                        <td className="num">{pct(x.compareceram / x.leads * 100)}</td>{veFinanceiro && <td className="num">{brl(x.faturamento)}</td>}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div className="painel">
            <div className="painel-cab">
              <h2>Contatos {canal && <Badge tom="info">{canal} ✕</Badge>}</h2>
              <div className="linha-botoes">
                <input className="busca-curta" placeholder="Buscar nome, campanha…" value={busca} onChange={e => setBusca(e.target.value)} />
                <button className="btn btn-sec btn-peq" disabled={!filtrada.length} onClick={() => baixarPlanilha('leads-uso-interno', colsLeadsInterno, filtrada)}>⬇ Lista completa (uso interno)</button>
              </div>
            </div>
            <div className="chips" style={{ marginBottom: 10 }}>
              {canal && <button className="chip chip-on" onClick={() => setCanal('')}>{canal} ✕</button>}
              {([['', 'Todos'], ['novo', 'Novo contato'], ['agendou', 'Agendou'], ['compareceu', 'Compareceu'], ['sem_interesse', 'Não fechou']] as const).map(([k, r]) => (
                <button key={k} className={`chip ${fase === k ? 'chip-on' : ''}`} onClick={() => setFase(k)}>{r}</button>
              ))}
            </div>
            {filtrada.length === 0 ? <Vazio>Nenhum contato com esses filtros.</Vazio> : (
              <div className="tabela-wrap">
                <table className="tabela">
                  <thead><tr><th>Data</th><th>Nome</th><th>Canal</th><th>Campanha / interesse</th><th>Situação</th><th></th></tr></thead>
                  <tbody>
                    {filtrada.map(l => (
                      <tr key={l.paciente_id}>
                        <td>{dataBR(l.cadastrado_em)}</td>
                        <td><b>{l.nome}</b><div className="mudo pequeno">{fmtTel(l.telefone) || 'sem telefone'}</div></td>
                        <td>{l.origem}{l.indicado_por && <div className="mudo pequeno">por {l.indicado_por}</div>}</td>
                        <td>{l.campanha || '—'}{l.interesse && <div className="mudo pequeno">{l.interesse}</div>}</td>
                        <td>{etapa(l) === 'compareceu'
                          ? <><Badge tom="ok">Compareceu</Badge><div className="mudo pequeno">1ª consulta {dataBR(l.primeira_consulta)}</div></>
                          : <select className="chip-select" aria-label="Situação" value={l.situacao_lead} onChange={e => mudarSituacao(l, e.target.value as SituacaoLead)}>
                              {(Object.keys(SITUACOES) as SituacaoLead[]).map(k => <option key={k} value={k}>{SITUACOES[k]}</option>)}
                            </select>}</td>
                        <td className="acoes">{l.telefone && etapa(l) !== 'compareceu' &&
                          <a className="btn btn-ok btn-peq" target="_blank" rel="noreferrer" href={linkWhatsApp(l.telefone, `Olá, ${l.nome.split(' ')[0]}! Aqui é da ${cad.config?.nome_clinica || 'clínica'}. `)}>💬 WhatsApp</a>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
      {novo && <NovoLead campanhas={campanhas} onClose={() => setNovo(false)} onSalvo={carregar} />}
    </div>
  )
}

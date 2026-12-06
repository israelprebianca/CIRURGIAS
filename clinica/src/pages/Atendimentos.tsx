import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { BotaoExportar, num, type ColunaExport } from '../components/Exportar'
import { useApp, valorSugerido } from '../app-context'
import type { Atendimento, Categoria, Paciente, Plano, TipoAtendimento } from '../types'
import { Badge, Campo, Carregando, Modal, Vazio, confirmar, lerValor, useToast, valorTexto } from '../components/ui'
import { PacienteBusca } from '../components/PacienteBusca'
import { brl, dataBR, erroMsg, FORMAS, hoje, inicioMes } from '../util'

interface Linha { procedimento_id: string; valor: string }

const ULTIMO_PROF = 'clinica:ultimo-profissional'

/* =====================================================================
   Lançamento rápido de atendimento (usado também na tela da secretária)
   ===================================================================== */
export function NovoAtendimento({ onClose, onSalvo, editar }: {
  onClose: () => void
  onSalvo: () => void
  editar?: Atendimento | null
}) {
  const { cad, session, eh, profissionais, veFinanceiro, nomeCategoria, categoriasUso } = useApp()
  const toast = useToast()
  const uid = session!.user.id
  const soProprio = !eh('gestor', 'financeiro', 'secretaria')

  const [paciente, setPaciente] = useState<Paciente | null>(null)
  const [profId, setProfId] = useState<string>(() =>
    editar?.profissional_id || (soProprio ? uid : localStorage.getItem(ULTIMO_PROF) || ''))
  // "particular" | "cortesia" | id do convênio
  const [pagador, setPagador] = useState<string>(editar
    ? (editar.tipo === 'convenio' ? editar.convenio_id! : editar.tipo === 'plano' && editar.plano_id ? 'plano:' + editar.plano_id : editar.tipo)
    : 'particular')
  const [planos, setPlanos] = useState<Plano[]>([])
  const [linhas, setLinhas] = useState<Linha[]>(editar
    ? [{ procedimento_id: editar.procedimento_id || '', valor: valorTexto(editar.valor) }]
    : [])
  const [forma, setForma] = useState<string>(editar?.forma_pagamento || 'pix')
  const [parcelas, setParcelas] = useState(editar?.parcelas || 1)
  const [data, setData] = useState(editar?.data || hoje())
  const [obs, setObs] = useState(editar?.observacoes || '')
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    if (editar?.paciente_id) {
      supabase.from('pacientes').select('*').eq('id', editar.paciente_id).single()
        .then(({ data }) => setPaciente(data as Paciente))
    }
  }, [editar])

  useEffect(() => {
    if (!profId && profissionais.length === 1) setProfId(profissionais[0].id)
  }, [profId, profissionais])

  // planos ativos do paciente
  useEffect(() => {
    if (!paciente) { setPlanos([]); return }
    supabase.from('planos_resumo').select('*').eq('paciente_id', paciente.id).eq('status', 'ativo').order('data_fim')
      .then(({ data }) => setPlanos((data as Plano[]) || []))
  }, [paciente])

  const tipoDe = (pg: string): TipoAtendimento =>
    pg === 'particular' || pg === 'cortesia' ? pg : pg.startsWith('plano:') ? 'plano' : 'convenio'
  const tipo = tipoDe(pagador)
  const convenioId = tipo === 'convenio' ? pagador : null
  const planoId = tipo === 'plano' ? pagador.slice(6) : null
  const procsAtivos = cad.procedimentos.filter(p => p.ativo)
  const rapidos = procsAtivos.filter(p => p.botao_rapido)
  const total = linhas.reduce((s, l) => s + (lerValor(l.valor) || 0), 0)

  function mudarPagador(novo: string) {
    setPagador(novo)
    const t = tipoDe(novo)
    setLinhas(ls => ls.map(l => {
      const v = t === 'plano' ? 0 : valorSugerido(cad, l.procedimento_id, t, t === 'convenio' ? novo : null)
      return { ...l, valor: v != null ? valorTexto(v) : '' }
    }))
    if (t === 'convenio') setForma('convenio')
    else if (t === 'cortesia') setForma('cortesia')
    else if (t === 'plano') {
      setForma('plano')
      const pl = planos.find(x => x.id === novo.slice(6))
      if (pl && !soProprio) setProfId(pl.profissional_id)
    }
    else if (['convenio', 'cortesia', 'plano'].includes(forma)) setForma('pix')
  }

  function alternarProc(id: string) {
    if (editar) {
      const v = tipo === 'plano' ? 0 : valorSugerido(cad, id, tipo, convenioId)
      setLinhas([{ procedimento_id: id, valor: v != null ? valorTexto(v) : '' }])
      return
    }
    setLinhas(ls => {
      if (ls.some(l => l.procedimento_id === id)) return ls.filter(l => l.procedimento_id !== id)
      const v = tipo === 'plano' ? 0 : valorSugerido(cad, id, tipo, convenioId)
      return [...ls, { procedimento_id: id, valor: v != null ? valorTexto(v) : '' }]
    })
  }

  async function salvar(outro: boolean) {
    if (!paciente) { toast('Selecione ou cadastre o paciente', 'erro'); return }
    if (!profId) { toast('Selecione o profissional', 'erro'); return }
    if (!linhas.length) { toast('Selecione pelo menos um procedimento', 'erro'); return }
    for (const l of linhas) {
      if (lerValor(l.valor) == null && tipo !== 'cortesia' && tipo !== 'plano') {
        const nome = cad.procedimentos.find(p => p.id === l.procedimento_id)?.nome
        toast(`Informe o valor de "${nome}"`, 'erro'); return
      }
    }
    if (tipo === 'plano') {
      const pl = planos.find(x => x.id === planoId)
      if (pl && pl.restantes === 0 && !window.confirm('Este plano não tem mais consultas/sessões disponíveis. Lançar mesmo assim?')) return
    }
    setSalvando(true)
    const registros = linhas.map(l => {
      const p = cad.procedimentos.find(x => x.id === l.procedimento_id)!
      return {
        data, paciente_id: paciente.id, profissional_id: profId, procedimento_id: p.id, descricao: p.nome,
        categoria: p.categoria as Categoria, tipo, convenio_id: convenioId,
        valor: tipo === 'cortesia' ? 0 : lerValor(l.valor) || 0, plano_id: planoId,
        forma_pagamento: forma, parcelas: forma === 'credito' ? parcelas : 1, observacoes: obs.trim() || null,
      }
    })
    const r = editar
      ? await supabase.from('atendimentos').update(registros[0]).eq('id', editar.id)
      : await supabase.from('atendimentos').insert(registros)
    setSalvando(false)
    if (r.error) { toast(erroMsg(r.error), 'erro'); return }
    if (!soProprio) localStorage.setItem(ULTIMO_PROF, profId)
    toast(editar ? 'Atendimento atualizado' : `${registros.length} lançamento(s) salvo(s)`)
    onSalvo()
    if (outro) {
      setPaciente(null); setLinhas([]); setObs('')
    } else onClose()
  }

  return (
    <Modal titulo={editar ? 'Editar atendimento' : 'Novo atendimento'} onClose={onClose} largo
      rodape={<>
        {!editar && <button className="btn btn-sec" disabled={salvando} onClick={() => salvar(true)}>Salvar e lançar outro</button>}
        <button className="btn" disabled={salvando} onClick={() => salvar(false)}>Salvar {total > 0 && `· ${brl(total)}`}</button>
      </>}>
      <div className="form-atendimento" onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) salvar(false) }}>
        <section>
          <div className="secao-titulo">1. Paciente</div>
          <PacienteBusca valor={paciente} onChange={setPaciente} autoFocus={!editar} />
        </section>

        {!soProprio && (
          <section>
            <div className="secao-titulo">2. Profissional</div>
            <div className="chips">
              {profissionais.map(p => (
                <button type="button" key={p.id} className={`chip ${profId === p.id ? 'chip-on' : ''}`} onClick={() => setProfId(p.id)}>{p.nome}</button>
              ))}
              {profissionais.length === 0 && <span className="mudo">Nenhum profissional cadastrado. O gestor marca "Realiza atendimentos" em Configurações → Usuários.</span>}
            </div>
          </section>
        )}

        <section>
          <div className="secao-titulo">{soProprio ? '2' : '3'}. Particular ou convênio</div>
          <div className="chips">
            <button type="button" className={`chip ${pagador === 'particular' ? 'chip-on' : ''}`} onClick={() => mudarPagador('particular')}>Particular</button>
            {cad.convenios.filter(c => c.ativo).map(c => (
              <button type="button" key={c.id} className={`chip ${pagador === c.id ? 'chip-on' : ''}`} onClick={() => mudarPagador(c.id)}>{c.nome}</button>
            ))}
            <button type="button" className={`chip ${pagador === 'cortesia' ? 'chip-on' : ''}`} onClick={() => mudarPagador('cortesia')}>Cortesia</button>
            {planos.map(pl => (
              <button type="button" key={pl.id} className={`chip chip-plano ${pagador === 'plano:' + pl.id ? 'chip-on' : ''}`} onClick={() => mudarPagador('plano:' + pl.id)}>
                📋 {pl.nome}<span className="chip-sub"> · {pl.restantes} de {pl.qtd_consultas} restantes</span>
              </button>
            ))}
          </div>
          {planos.length > 0 && tipo !== 'plano' && <p className="mudo pequeno" style={{ marginTop: 6 }}>Este paciente tem plano de acompanhamento ativo. Se a consulta ou sessão é do plano, escolha o plano acima.</p>}
        </section>

        <section>
          <div className="secao-titulo">{soProprio ? '3' : '4'}. Procedimento{editar ? '' : '(s)'}</div>
          <div className="chips">
            {rapidos.map(p => (
              <button type="button" key={p.id} className={`chip ${linhas.some(l => l.procedimento_id === p.id) ? 'chip-on' : ''}`}
                onClick={() => alternarProc(p.id)}>{p.nome}</button>
            ))}
            <select className="chip-select" value="" onChange={e => e.target.value && alternarProc(e.target.value)}>
              <option value="">+ Outro procedimento…</option>
              {categoriasUso.map(({ chave: cat, nome }) => {
                const lista = procsAtivos.filter(p => p.categoria === cat && !p.botao_rapido)
                return lista.length ? (
                  <optgroup key={cat} label={nome}>
                    {lista.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
                  </optgroup>
                ) : null
              })}
            </select>
          </div>
          {linhas.length > 0 && (
            <div className="linhas-proc">
              {linhas.map((l, i) => {
                const p = cad.procedimentos.find(x => x.id === l.procedimento_id)
                return (
                  <div key={l.procedimento_id} className="linha-proc">
                    <span>{p?.nome}{p && p.nome !== nomeCategoria(p.categoria) && <span className="mudo"> · {nomeCategoria(p.categoria)}</span>}</span>
                    <div className="valor-input">
                      <span>R$</span>
                      <input inputMode="decimal" value={l.valor} placeholder="0,00" disabled={tipo === 'cortesia' || tipo === 'plano'}
                        onChange={e => setLinhas(ls => ls.map((x, j) => j === i ? { ...x, valor: e.target.value } : x))} />
                    </div>
                    {!editar && <button type="button" className="btn-icone" aria-label="Remover" onClick={() => alternarProc(l.procedimento_id)}>✕</button>}
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {tipo === 'particular' && (
          <section>
            <div className="secao-titulo">{soProprio ? '4' : '5'}. Forma de pagamento</div>
            <div className="chips">
              {['pix', 'dinheiro', 'debito', 'credito', 'transferencia', 'boleto'].map(f => (
                <button type="button" key={f} className={`chip ${forma === f ? 'chip-on' : ''}`} onClick={() => setForma(f)}>{FORMAS[f]}</button>
              ))}
              {forma === 'credito' && (
                <select className="chip-select" value={parcelas} onChange={e => setParcelas(Number(e.target.value))}>
                  {Array.from({ length: 12 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}x</option>)}
                </select>
              )}
            </div>
          </section>
        )}

        <div className="grade-2" style={{ marginTop: 14 }}>
          <Campo rotulo="Data do atendimento" dica={!veFinanceiro && data !== hoje() ? 'Lançamentos de outro dia não aparecem depois na sua lista.' : undefined}>
            <input type="date" value={data} max={hoje()} onChange={e => setData(e.target.value)} />
          </Campo>
          <Campo rotulo="Observações"><input value={obs} onChange={e => setObs(e.target.value)} /></Campo>
        </div>
      </div>
    </Modal>
  )
}

/* =====================================================================
   Lista de atendimentos
   ===================================================================== */
export function Atendimentos() {
  const { cad, session, veFinanceiro, eh, nomeUsuario, profissionais, nomeCategoria } = useApp()
  const toast = useToast()
  const uid = session!.user.id
  const secretaria = eh('secretaria')
  const [de, setDe] = useState(veFinanceiro ? inicioMes(hoje()) : secretaria ? hoje() : inicioMes(hoje()))
  const [ate, setAte] = useState(hoje())
  const [prof, setProf] = useState('')
  const [tipo, setTipo] = useState('')
  const [lista, setLista] = useState<Atendimento[] | null>(null)
  const [novo, setNovo] = useState(false)
  const [editar, setEditar] = useState<Atendimento | null>(null)

  const carregar = useCallback(async () => {
    let q = supabase.from('atendimentos').select('*, pacientes(nome, origem_id, indicado_por, created_at)')
      .order('data', { ascending: false }).order('created_at', { ascending: false })
    if (!secretaria) q = q.gte('data', de).lte('data', ate)
    if (prof) q = q.eq('profissional_id', prof)
    if (tipo === 'particular' || tipo === 'cortesia' || tipo === 'plano') q = q.eq('tipo', tipo)
    else if (tipo) q = q.eq('convenio_id', tipo)
    const { data, error } = await q.limit(2000)
    if (error) toast(erroMsg(error), 'erro')
    setLista((data as Atendimento[]) || [])
  }, [de, ate, prof, tipo, secretaria, toast])

  useEffect(() => { carregar() }, [carregar])

  const conv = useMemo(() => new Map(cad.convenios.map(c => [c.id, c.nome])), [cad.convenios])
  const total = (lista || []).reduce((s, a) => s + Number(a.valor), 0)
  const repasse = (lista || []).reduce((s, a) => s + Number(a.valor) * Number(a.repasse_percentual || 0) / 100, 0)
  const podeEditar = (a: Atendimento) => a.categoria !== 'plano' && (veFinanceiro || (a.criado_por === uid && a.data === hoje()))
  const podeExcluir = (a: Atendimento) => veFinanceiro || (a.criado_por === uid && a.data === hoje())

  async function excluir(a: Atendimento) {
    if (!confirmar(`Excluir o lançamento de ${a.pacientes?.nome || 'paciente'} (${a.descricao})?`)) return
    const { error } = await supabase.from('atendimentos').delete().eq('id', a.id)
    if (error) toast(erroMsg(error), 'erro')
    else { toast('Lançamento excluído'); carregar() }
  }

  return (
    <div>
      <div className="pagina-cab">
        <div>
          <h1>Atendimentos</h1>
          {secretaria && <p className="mudo">Seus lançamentos de hoje. Confira e corrija antes do fim do dia.</p>}
        </div>
        <div className="linha-botoes">
          <BotaoExportar nome="atendimentos" linhas={lista} colunas={[
            ['Data', a => dataBR(a.data)], ['Paciente', a => a.pacientes?.nome], ['Procedimento', a => a.descricao],
            ['Categoria', a => nomeCategoria(a.categoria)], ['Profissional', a => nomeUsuario(a.profissional_id)],
            ['Tipo', a => a.tipo === 'convenio' ? (conv.get(a.convenio_id!) || 'Convênio') : a.categoria === 'plano' ? 'Venda de plano' : a.tipo === 'plano' ? 'Consulta de plano' : a.tipo === 'cortesia' ? 'Cortesia' : 'Particular'],
            ['Valor (R$)', a => num(a.valor)], ['Pagamento', a => a.forma_pagamento ? FORMAS[a.forma_pagamento] : ''], ['Parcelas', a => a.parcelas],
            ...(veFinanceiro || eh('medico') ? [['Repasse %', (a: Atendimento) => a.repasse_percentual], ['Repasse (R$)', (a: Atendimento) => num(Number(a.valor) * Number(a.repasse_percentual || 0) / 100)]] as ColunaExport<Atendimento>[] : []),
            ...(veFinanceiro ? [['Lançado por', (a: Atendimento) => nomeUsuario(a.criado_por)]] as ColunaExport<Atendimento>[] : []),
            ['Observações', a => a.observacoes],
          ]} />
          <button className="btn" onClick={() => setNovo(true)}>+ Novo atendimento</button>
        </div>
      </div>

      {!secretaria && (
        <div className="filtros">
          <Campo rotulo="De"><input type="date" value={de} onChange={e => setDe(e.target.value)} /></Campo>
          <Campo rotulo="Até"><input type="date" value={ate} onChange={e => setAte(e.target.value)} /></Campo>
          {veFinanceiro && (
            <Campo rotulo="Profissional">
              <select value={prof} onChange={e => setProf(e.target.value)}>
                <option value="">Todos</option>
                {profissionais.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </Campo>
          )}
          <Campo rotulo="Tipo">
            <select value={tipo} onChange={e => setTipo(e.target.value)}>
              <option value="">Todos</option>
              <option value="particular">Particular</option>
              {cad.convenios.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              <option value="cortesia">Cortesia</option>
              <option value="plano">Consulta de plano</option>
            </select>
          </Campo>
        </div>
      )}

      {!lista ? <Carregando /> : lista.length === 0 ? (
        <Vazio>Nenhum atendimento {secretaria ? 'lançado por você hoje' : 'no período'}.</Vazio>
      ) : (
        <>
          {!secretaria && (
            <div className="resumo-linha">
              <span><b>{lista.length}</b> lançamentos</span>
              <span>Total <b>{brl(total)}</b></span>
              {eh('medico') && <span>Seu repasse <b>{brl(repasse)}</b></span>}
              {veFinanceiro && <span>Repasse profissionais <b>{brl(repasse)}</b> · Clínica <b>{brl(total - repasse)}</b></span>}
            </div>
          )}
          <div className="tabela-wrap">
            <table className="tabela">
              <thead>
                <tr>
                  <th>Data</th><th>Paciente</th><th>Procedimento</th><th>Profissional</th><th>Tipo</th>
                  <th className="num">Valor</th><th>Pagamento</th>{veFinanceiro && <th>Lançado por</th>}<th></th>
                </tr>
              </thead>
              <tbody>
                {lista.map(a => (
                  <tr key={a.id}>
                    <td>{dataBR(a.data)}</td>
                    <td>{a.pacientes?.nome || '—'}</td>
                    <td>{a.descricao}{a.descricao !== nomeCategoria(a.categoria) && <div className="mudo pequeno">{nomeCategoria(a.categoria)}</div>}</td>
                    <td>{nomeUsuario(a.profissional_id)}</td>
                    <td>{a.tipo === 'convenio' ? <Badge tom="info">{conv.get(a.convenio_id!) || 'Convênio'}</Badge>
                      : a.tipo === 'cortesia' ? <Badge>Cortesia</Badge> : a.tipo === 'plano' ? <Badge tom="info">Plano</Badge>
                      : a.categoria === 'plano' ? <Badge tom="ok">Venda de plano</Badge> : <Badge tom="ok">Particular</Badge>}</td>
                    <td className="num">{brl(Number(a.valor))}</td>
                    <td>{a.forma_pagamento ? FORMAS[a.forma_pagamento] : '—'}{a.parcelas > 1 && ` ${a.parcelas}x`}</td>
                    {veFinanceiro && <td className="mudo">{nomeUsuario(a.criado_por)}</td>}
                    <td className="acoes">
                      {podeEditar(a) && <button className="btn-icone" aria-label="Editar" onClick={() => setEditar(a)}>✏️</button>}
                      {podeExcluir(a) && <button className="btn-icone" aria-label="Excluir" onClick={() => excluir(a)}>🗑</button>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {(novo || editar) && (
        <NovoAtendimento editar={editar} onClose={() => { setNovo(false); setEditar(null) }} onSalvo={carregar} />
      )}
    </div>
  )
}

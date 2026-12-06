import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { BotaoExportar } from '../components/Exportar'
import { useApp } from '../app-context'
import type { Pendencia, StatusPendencia } from '../types'
import { Anexos } from '../components/Anexos'
import { Badge, Campo, Carregando, Modal, Vazio, confirmar, useToast } from '../components/ui'
import { addDias, dataBR, dataHoraBR, diasAte, erroMsg, fmtTel, hoje, linkWhatsApp, PAPEIS, soDigitos, STATUS_PENDENCIA } from '../util'

const PRIORIDADES = { baixa: 'Baixa', normal: 'Normal', alta: 'Alta', urgente: 'Urgente' } as const
const ABERTAS: StatusPendencia[] = ['aberta', 'em_resolucao']
const PESO = { urgente: 0, alta: 1, normal: 2, baixa: 3 }

export function prazoBadge(p: Pendencia) {
  if (!ABERTAS.includes(p.status) || !p.prazo) return null
  const d = diasAte(p.prazo)
  if (d < 0) return <Badge tom="erro">Atrasada {-d}d</Badge>
  if (d === 0) return <Badge tom="aviso">Vence hoje</Badge>
  return <Badge>Prazo {dataBR(p.prazo)}</Badge>
}

export function StatusBadge({ s }: { s: StatusPendencia }) {
  const tom = s === 'resolvida' ? 'ok' : s === 'em_resolucao' ? 'info' : s === 'cancelada' ? 'neutro' : 'aviso'
  return <Badge tom={tom}>{STATUS_PENDENCIA[s]}</Badge>
}

/** Botões Pendente / Em resolução / Resolvido */
export function SeletorStatus({ p, onMudou }: { p: Pendencia; onMudou: () => void }) {
  const toast = useToast()
  const [ocupado, setOcupado] = useState(false)
  async function mudar(status: StatusPendencia) {
    if (status === p.status) return
    setOcupado(true)
    const { error } = await supabase.from('pendencias').update({ status }).eq('id', p.id)
    setOcupado(false)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast(status === 'resolvida' ? 'Resolvido! Quem pediu foi avisado.' : `Status: ${STATUS_PENDENCIA[status]}`)
    onMudou()
  }
  return (
    <div className="segmentado" role="group" aria-label="Status da pendência" onClick={e => e.stopPropagation()}>
      {(['aberta', 'em_resolucao', 'resolvida'] as StatusPendencia[]).map(s => (
        <button key={s} type="button" disabled={ocupado} className={`seg seg-${s} ${p.status === s ? 'seg-on' : ''}`} onClick={() => mudar(s)}>
          {STATUS_PENDENCIA[s]}
        </button>
      ))}
    </div>
  )
}

export function NovaPendencia({ onClose, onSalvo, destinoInicial }: {
  onClose: () => void; onSalvo: () => void; destinoInicial?: string
}) {
  const { cad, profissionais } = useApp()
  const toast = useToast()
  const tipos = cad.tiposPendencia.filter(t => t.ativo)
  // profissionais primeiro, depois o restante da equipe
  const destinos = useMemo(() => {
    const ativos = cad.usuarios.filter(u => u.ativo && u.papel)
    return [...ativos.filter(u => u.atende), ...ativos.filter(u => !u.atende)]
  }, [cad.usuarios])
  const [f, setF] = useState({
    profissional_id: destinoInicial || (profissionais.length === 1 ? profissionais[0].id : ''),
    tipo: '', paciente_nome: '', paciente_tel: '', descricao: '',
    prazo: addDias(hoje(), cad.config?.pendencia_prazo_dias ?? 2), prioridade: 'normal',
  })
  const [salvando, setSalvando] = useState(false)

  async function salvar() {
    if (!f.profissional_id) { toast('Escolha para quem é a pendência', 'erro'); return }
    if (!f.tipo) { toast('Escolha o tipo de pendência', 'erro'); return }
    setSalvando(true)
    const { error } = await supabase.from('pendencias').insert({
      ...f, paciente_tel: soDigitos(f.paciente_tel) || null, paciente_nome: f.paciente_nome.trim() || null,
      descricao: f.descricao.trim() || null, prazo: f.prazo || null,
    })
    setSalvando(false)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast('Pendência criada. A pessoa foi notificada.')
    onSalvo(); onClose()
  }

  return (
    <Modal titulo="Nova pendência" onClose={onClose} largo
      rodape={<button className="btn" disabled={salvando} onClick={salvar}>Criar pendência</button>}>
      <div className="secao-titulo">Para quem?</div>
      <div className="chips">
        {destinos.map(p => (
          <button type="button" key={p.id} className={`chip ${f.profissional_id === p.id ? 'chip-on' : ''}`}
            onClick={() => setF({ ...f, profissional_id: p.id })}>
            {p.nome}{!p.atende && p.papel && <span className="chip-sub"> · {PAPEIS[p.papel]}</span>}
          </button>
        ))}
      </div>
      <div className="secao-titulo">O que precisa ser feito?</div>
      <div className="chips">
        {tipos.map(t => (
          <button type="button" key={t.id} className={`chip ${f.tipo === t.nome ? 'chip-on' : ''}`}
            onClick={() => setF({ ...f, tipo: t.nome })}>{t.nome}</button>
        ))}
      </div>
      <div className="grade-2">
        <Campo rotulo="Paciente"><input value={f.paciente_nome} onChange={e => setF({ ...f, paciente_nome: e.target.value })} /></Campo>
        <Campo rotulo="Telefone do paciente"><input inputMode="tel" value={f.paciente_tel} onChange={e => setF({ ...f, paciente_tel: e.target.value })} /></Campo>
        <Campo rotulo="Detalhes" largo>
          <textarea rows={3} value={f.descricao} placeholder="Ex.: renovar receita de pregabalina 75 mg, 60 cápsulas"
            onChange={e => setF({ ...f, descricao: e.target.value })} />
        </Campo>
        <Campo rotulo="Prazo"><input type="date" value={f.prazo} onChange={e => setF({ ...f, prazo: e.target.value })} /></Campo>
        <Campo rotulo="Prioridade">
          <select value={f.prioridade} onChange={e => setF({ ...f, prioridade: e.target.value })}>
            {Object.entries(PRIORIDADES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </Campo>
      </div>
    </Modal>
  )
}

function DetalhePendencia({ p, onClose, onMudou }: { p: Pendencia; onClose: () => void; onMudou: () => void }) {
  const { session, nomeUsuario, eh } = useApp()
  const toast = useToast()
  const uid = session!.user.id
  const [resposta, setResposta] = useState(p.resposta || '')
  const [salvando, setSalvando] = useState(false)
  const aberta = ABERTAS.includes(p.status)

  async function atualizar(campos: Partial<Pendencia>, msg: string) {
    setSalvando(true)
    const { error } = await supabase.from('pendencias').update(campos).eq('id', p.id)
    setSalvando(false)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast(msg); onMudou(); onClose()
  }

  return (
    <Modal titulo={`${p.tipo}${p.paciente_nome ? ' — ' + p.paciente_nome : ''}`} onClose={onClose} largo
      rodape={<>
        {aberta && <button className="btn btn-sec" disabled={salvando}
          onClick={() => confirmar('Cancelar esta pendência?') && atualizar({ status: 'cancelada', resposta: resposta || null }, 'Pendência cancelada')}>Cancelar pendência</button>}
        {!aberta && <button className="btn btn-sec" disabled={salvando} onClick={() => atualizar({ status: 'aberta' }, 'Pendência reaberta')}>Reabrir</button>}
        {p.status === 'resolvida' && !p.ciente_em && (p.criado_por === uid || eh('gestor', 'secretaria')) && (
          <button className="btn btn-sec" disabled={salvando} onClick={() => atualizar({ ciente_em: new Date().toISOString() }, 'Marcada como vista')}>Ciente ✓</button>
        )}
        {p.status === 'aberta' && <button className="btn btn-sec" disabled={salvando}
          onClick={() => atualizar({ status: 'em_resolucao', resposta: resposta.trim() || null }, 'Status: Em resolução')}>Em resolução</button>}
        {aberta && <button className="btn btn-ok" disabled={salvando}
          onClick={() => atualizar({ status: 'resolvida', resposta: resposta.trim() || null }, 'Resolvido! Quem pediu foi avisado.')}>✓ Resolvido</button>}
      </>}>
      <div className="detalhes">
        <div><span className="mudo">Status</span> <StatusBadge s={p.status} /></div>
        <div><span className="mudo">Para</span> <b>{nomeUsuario(p.profissional_id)}</b></div>
        <div><span className="mudo">Pedido por</span> {nomeUsuario(p.criado_por)} em {dataHoraBR(p.created_at)}</div>
        <div><span className="mudo">Prioridade</span> {PRIORIDADES[p.prioridade]} {prazoBadge(p)}</div>
        {p.paciente_tel && (
          <div><span className="mudo">Telefone</span> {fmtTel(p.paciente_tel)}{' '}
            <a className="link" target="_blank" rel="noreferrer" href={linkWhatsApp(p.paciente_tel, `Olá, ${p.paciente_nome || ''}! `)}>abrir WhatsApp</a>
          </div>
        )}
        {p.em_resolucao_em && <div><span className="mudo">Em resolução desde</span> {dataHoraBR(p.em_resolucao_em)}</div>}
        {p.status === 'resolvida' && <div><span className="mudo">Resolvida por</span> {nomeUsuario(p.resolvido_por)} em {dataHoraBR(p.resolvido_em)}</div>}
      </div>
      {p.descricao && <p className="texto-bloco">{p.descricao}</p>}
      <Campo rotulo="Resposta / observação de quem resolveu" largo>
        <textarea rows={2} value={resposta} disabled={!aberta} onChange={e => setResposta(e.target.value)}
          placeholder="Ex.: receita assinada e enviada por e-mail" />
      </Campo>
      <Anexos entidade="pendencia" entidadeId={p.id} titulo="Arquivos (receita, atestado, laudo…)" />
    </Modal>
  )
}

function CartaoPendencia({ p, onAbrir, onMudou, mostrarPara = true, comStatus }: {
  p: Pendencia; onAbrir: () => void; onMudou: () => void; mostrarPara?: boolean; comStatus?: boolean
}) {
  const { nomeUsuario } = useApp()
  return (
    <div className={`cartao cartao-clicavel prio-${p.prioridade}`} role="button" tabIndex={0} onClick={onAbrir}
      onKeyDown={e => { if (e.key === 'Enter') onAbrir() }}>
      <div className="cartao-topo">
        <strong>{p.tipo}</strong>
        <span className="linha-botoes">{prazoBadge(p)}{!comStatus && <StatusBadge s={p.status} />}</span>
      </div>
      {p.paciente_nome && <div>{p.paciente_nome}</div>}
      {p.descricao && <div className="mudo trunc">{p.descricao}</div>}
      <div className="cartao-rodape mudo">
        {mostrarPara && <>Para <b>{nomeUsuario(p.profissional_id)}</b> · </>}por {nomeUsuario(p.criado_por)} · {dataHoraBR(p.created_at)}
        {(p.prioridade === 'urgente' || p.prioridade === 'alta') && <> · <Badge tom="erro">{PRIORIDADES[p.prioridade]}</Badge></>}
        {p.status === 'resolvida' && !p.ciente_em && <> · <Badge tom="info">Novo</Badge></>}
      </div>
      {comStatus && <SeletorStatus p={p} onMudou={onMudou} />}
    </div>
  )
}

/** Painel "Minhas pendências" — aparece no início de todos os perfis */
export function MinhasPendencias({ limite }: { limite?: number }) {
  const { session } = useApp()
  const uid = session!.user.id
  const [lista, setLista] = useState<Pendencia[] | null>(null)
  const [aberta, setAberta] = useState<Pendencia | null>(null)
  const carregar = useCallback(async () => {
    const { data } = await supabase.from('pendencias').select('*').eq('profissional_id', uid).in('status', ABERTAS)
    setLista(((data as Pendencia[]) || []).sort((a, b) => PESO[a.prioridade] - PESO[b.prioridade] || (a.prazo || '9').localeCompare(b.prazo || '9')))
  }, [uid])
  useEffect(() => { carregar() }, [carregar])
  const itens = limite ? (lista || []).slice(0, limite) : lista || []
  return (
    <div className="painel">
      <h2>Minhas pendências {lista && lista.length > 0 && <span className="kanban-num">{lista.length}</span>}</h2>
      {!lista ? <Carregando /> : lista.length === 0 ? <div className="vazio">Nenhuma pendência para você. ✓</div> : (
        <div className="cartoes">
          {itens.map(p => <CartaoPendencia key={p.id} p={p} comStatus mostrarPara={false} onAbrir={() => setAberta(p)} onMudou={carregar} />)}
        </div>
      )}
      {limite && lista && lista.length > limite && <p className="mudo pequeno" style={{ marginTop: 8 }}>+ {lista.length - limite} na aba Pendências</p>}
      {aberta && <DetalhePendencia p={aberta} onMudou={carregar} onClose={() => setAberta(null)} />}
    </div>
  )
}

type Aba = 'minhas' | 'pedidas' | 'abertas' | 'resolvidas' | 'todas'

export function Pendencias() {
  const { session, eh, profissionais, cad, nomeUsuario } = useApp()
  const toast = useToast()
  const uid = session!.user.id
  const [params, setParams] = useSearchParams()
  const equipe = eh('gestor', 'secretaria')
  const [aba, setAba] = useState<Aba>('minhas')
  const [filtroProf, setFiltroProf] = useState('')
  const [lista, setLista] = useState<Pendencia[] | null>(null)
  const [nova, setNova] = useState(false)
  const [aberta, setAberta] = useState<Pendencia | null>(null)

  const carregar = useCallback(async () => {
    let q = supabase.from('pendencias').select('*').order('created_at', { ascending: false })
    if (aba === 'minhas') q = q.eq('profissional_id', uid).in('status', ABERTAS)
    if (aba === 'pedidas') q = q.eq('criado_por', uid).gte('created_at', addDias(hoje(), -60))
    if (aba === 'abertas') q = q.in('status', ABERTAS)
    if (aba === 'resolvidas') q = q.eq('status', 'resolvida').gte('resolvido_em', addDias(hoje(), -30))
    if (aba === 'todas') q = q.gte('created_at', addDias(hoje(), -90))
    const { data, error } = await q.limit(500)
    if (error) toast(erroMsg(error), 'erro')
    setLista((data as Pendencia[]) || [])
  }, [aba, uid, toast])

  useEffect(() => { carregar() }, [carregar])

  useEffect(() => {
    const id = params.get('id')
    if (!id) return
    supabase.from('pendencias').select('*').eq('id', id).maybeSingle().then(({ data }) => {
      if (data) setAberta(data as Pendencia)
    })
  }, [params])

  const filtrada = useMemo(() => {
    const l = (lista || []).filter(p => aba !== 'abertas' || !filtroProf || p.profissional_id === filtroProf)
    return ['minhas', 'abertas'].includes(aba)
      ? [...l].sort((a, b) => PESO[a.prioridade] - PESO[b.prioridade] || (a.prazo || '9').localeCompare(b.prazo || '9'))
      : l
  }, [lista, filtroProf, aba])

  const contagem = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of lista || []) if (ABERTAS.includes(p.status)) m.set(p.profissional_id, (m.get(p.profissional_id) || 0) + 1)
    return m
  }, [lista])

  const abas: [Aba, string][] = [
    ['minhas', 'Minhas pendências'], ['pedidas', 'Que eu pedi'],
    ...(equipe ? [['abertas', 'Abertas (todos)'] as [Aba, string]] : []),
    ['resolvidas', 'Resolvidas (30 dias)'],
    ...(equipe ? [['todas', 'Todas (90 dias)'] as [Aba, string]] : []),
  ]
  const destinosAbertas = [...profissionais, ...cad.usuarios.filter(u => u.ativo && u.papel && !u.atende)]

  return (
    <div>
      <div className="pagina-cab">
        <h1>Pendências</h1>
        <div className="linha-botoes">
          <BotaoExportar nome={`pendencias-${aba}`} linhas={filtrada} colunas={[
            ['Criada em', p => dataHoraBR(p.created_at)], ['Tipo', p => p.tipo], ['Para', p => nomeUsuario(p.profissional_id)],
            ['Paciente', p => p.paciente_nome], ['Telefone', p => p.paciente_tel], ['Descrição', p => p.descricao],
            ['Prioridade', p => p.prioridade], ['Prazo', p => dataBR(p.prazo)], ['Status', p => STATUS_PENDENCIA[p.status]],
            ['Pedida por', p => nomeUsuario(p.criado_por)], ['Resolvida em', p => dataHoraBR(p.resolvido_em)],
            ['Resolvida por', p => p.resolvido_por ? nomeUsuario(p.resolvido_por) : ''], ['Resposta', p => p.resposta],
          ]} />
          <button className="btn" onClick={() => setNova(true)}>+ Nova pendência</button>
        </div>
      </div>
      <div className="abas abas-rolagem">
        {abas.map(([a, r]) => (
          <button key={a} className={`aba ${aba === a ? 'aba-on' : ''}`} onClick={() => setAba(a)}>{r}</button>
        ))}
      </div>
      {aba === 'abertas' && (
        <div className="chips" style={{ marginBottom: 12 }}>
          <button className={`chip ${filtroProf === '' ? 'chip-on' : ''}`} onClick={() => setFiltroProf('')}>Todos</button>
          {destinosAbertas.filter(p => contagem.get(p.id)).map(p => (
            <button key={p.id} className={`chip ${filtroProf === p.id ? 'chip-on' : ''}`} onClick={() => setFiltroProf(p.id)}>
              {p.nome} ({contagem.get(p.id)})
            </button>
          ))}
        </div>
      )}
      {!lista ? <Carregando /> : filtrada.length === 0 ? <Vazio>{aba === 'minhas' ? 'Nenhuma pendência para você. 🎉' : 'Nada por aqui.'}</Vazio> : (
        <div className="cartoes">
          {filtrada.map(p => (
            <CartaoPendencia key={p.id} p={p} onAbrir={() => setAberta(p)} onMudou={carregar}
              mostrarPara={aba !== 'minhas'} comStatus={aba === 'minhas' || (ABERTAS.includes(p.status) && p.profissional_id === uid)} />
          ))}
        </div>
      )}
      {nova && <NovaPendencia onClose={() => setNova(false)} onSalvo={carregar} />}
      {aberta && <DetalhePendencia p={aberta} onMudou={carregar} onClose={() => { setAberta(null); if (params.get('id')) setParams({}) }} />}
    </div>
  )
}

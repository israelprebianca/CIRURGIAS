import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { useApp } from '../app-context'
import type { Pendencia } from '../types'
import { Anexos } from '../components/Anexos'
import { Badge, Campo, Carregando, Modal, Vazio, confirmar, useToast } from '../components/ui'
import { addDias, dataBR, dataHoraBR, diasAte, erroMsg, fmtTel, hoje, linkWhatsApp, soDigitos } from '../util'

const PRIORIDADES = { baixa: 'Baixa', normal: 'Normal', alta: 'Alta', urgente: 'Urgente' } as const

export function prazoBadge(p: Pendencia) {
  if (p.status !== 'aberta' || !p.prazo) return null
  const d = diasAte(p.prazo)
  if (d < 0) return <Badge tom="erro">Atrasada {-d}d</Badge>
  if (d === 0) return <Badge tom="aviso">Vence hoje</Badge>
  return <Badge>Prazo {dataBR(p.prazo)}</Badge>
}

export function NovaPendencia({ onClose, onSalvo, profissionalInicial }: {
  onClose: () => void; onSalvo: () => void; profissionalInicial?: string
}) {
  const { cad, profissionais } = useApp()
  const toast = useToast()
  const tipos = cad.tiposPendencia.filter(t => t.ativo)
  const [f, setF] = useState({
    profissional_id: profissionalInicial || (profissionais.length === 1 ? profissionais[0].id : ''),
    tipo: '', paciente_nome: '', paciente_tel: '', descricao: '',
    prazo: addDias(hoje(), cad.config?.pendencia_prazo_dias ?? 2), prioridade: 'normal',
  })
  const [salvando, setSalvando] = useState(false)

  async function salvar() {
    if (!f.profissional_id) { toast('Escolha o profissional', 'erro'); return }
    if (!f.tipo) { toast('Escolha o tipo de pendência', 'erro'); return }
    setSalvando(true)
    const { error } = await supabase.from('pendencias').insert({
      ...f, paciente_tel: soDigitos(f.paciente_tel) || null, paciente_nome: f.paciente_nome.trim() || null,
      descricao: f.descricao.trim() || null, prazo: f.prazo || null,
    })
    setSalvando(false)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast('Pendência criada. O profissional foi notificado.')
    onSalvo(); onClose()
  }

  return (
    <Modal titulo="Nova pendência" onClose={onClose} largo
      rodape={<button className="btn" disabled={salvando} onClick={salvar}>Criar pendência</button>}>
      <div className="secao-titulo">Para quem?</div>
      <div className="chips">
        {profissionais.map(p => (
          <button type="button" key={p.id} className={`chip ${f.profissional_id === p.id ? 'chip-on' : ''}`}
            onClick={() => setF({ ...f, profissional_id: p.id })}>{p.nome}</button>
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
        {p.status === 'aberta' && <button className="btn btn-sec" disabled={salvando}
          onClick={() => confirmar('Cancelar esta pendência?') && atualizar({ status: 'cancelada', resposta: resposta || null }, 'Pendência cancelada')}>Cancelar pendência</button>}
        {p.status !== 'aberta' && <button className="btn btn-sec" disabled={salvando} onClick={() => atualizar({ status: 'aberta' }, 'Pendência reaberta')}>Reabrir</button>}
        {p.status === 'resolvida' && !p.ciente_em && (p.criado_por === uid || eh('gestor', 'secretaria')) && (
          <button className="btn btn-sec" disabled={salvando} onClick={() => atualizar({ ciente_em: new Date().toISOString() }, 'Marcada como vista')}>Ciente ✓</button>
        )}
        {p.status === 'aberta' && <button className="btn btn-ok" disabled={salvando}
          onClick={() => atualizar({ status: 'resolvida', resposta: resposta.trim() || null }, 'Resolvida! Quem pediu foi notificado.')}>✓ Marcar como resolvida</button>}
      </>}>
      <div className="detalhes">
        <div><span className="mudo">Para</span> <b>{nomeUsuario(p.profissional_id)}</b></div>
        <div><span className="mudo">Pedido por</span> {nomeUsuario(p.criado_por)} em {dataHoraBR(p.created_at)}</div>
        <div><span className="mudo">Prioridade</span> {PRIORIDADES[p.prioridade]} {prazoBadge(p)}</div>
        {p.paciente_tel && (
          <div><span className="mudo">Telefone</span> {fmtTel(p.paciente_tel)}{' '}
            <a className="link" target="_blank" rel="noreferrer" href={linkWhatsApp(p.paciente_tel, `Olá, ${p.paciente_nome || ''}! `)}>abrir WhatsApp</a>
          </div>
        )}
        {p.status === 'resolvida' && <div><span className="mudo">Resolvida por</span> {nomeUsuario(p.resolvido_por)} em {dataHoraBR(p.resolvido_em)}</div>}
      </div>
      {p.descricao && <p className="texto-bloco">{p.descricao}</p>}
      <Campo rotulo="Resposta / observação de quem resolveu" largo>
        <textarea rows={2} value={resposta} disabled={p.status !== 'aberta'} onChange={e => setResposta(e.target.value)}
          placeholder="Ex.: receita assinada e enviada por e-mail" />
      </Campo>
      <Anexos entidade="pendencia" entidadeId={p.id} titulo="Arquivos (receita, atestado, laudo…)" />
    </Modal>
  )
}

export function Pendencias() {
  const { session, eh, nomeUsuario, profissionais } = useApp()
  const toast = useToast()
  const uid = session!.user.id
  const [params, setParams] = useSearchParams()
  const ehEquipe = eh('gestor', 'secretaria')
  const [aba, setAba] = useState<'abertas' | 'resolvidas' | 'todas'>('abertas')
  const [filtroProf, setFiltroProf] = useState(ehEquipe ? '' : uid)
  const [lista, setLista] = useState<Pendencia[] | null>(null)
  const [nova, setNova] = useState(false)
  const [aberta, setAberta] = useState<Pendencia | null>(null)

  const carregar = useCallback(async () => {
    let q = supabase.from('pendencias').select('*').order('created_at', { ascending: false })
    if (aba === 'abertas') q = q.eq('status', 'aberta')
    if (aba === 'resolvidas') q = q.eq('status', 'resolvida').gte('resolvido_em', addDias(hoje(), -30))
    if (aba === 'todas') q = q.gte('created_at', addDias(hoje(), -90))
    const { data, error } = await q.limit(500)
    if (error) toast(erroMsg(error), 'erro')
    setLista((data as Pendencia[]) || [])
  }, [aba, toast])

  useEffect(() => { carregar() }, [carregar])

  useEffect(() => {
    const id = params.get('id')
    if (!id) return
    supabase.from('pendencias').select('*').eq('id', id).maybeSingle().then(({ data }) => {
      if (data) setAberta(data as Pendencia)
    })
  }, [params])

  const filtrada = useMemo(() => {
    const l = (lista || []).filter(p => {
      if (!filtroProf) return true
      if (filtroProf === uid && !ehEquipe) return p.profissional_id === uid || p.criado_por === uid
      return p.profissional_id === filtroProf
    })
    const peso = { urgente: 0, alta: 1, normal: 2, baixa: 3 }
    return aba === 'abertas'
      ? l.sort((a, b) => peso[a.prioridade] - peso[b.prioridade] || (a.prazo || '9').localeCompare(b.prazo || '9'))
      : l
  }, [lista, filtroProf, uid, ehEquipe, aba])

  const contagem = useMemo(() => {
    const m = new Map<string, number>()
    for (const p of lista || []) if (p.status === 'aberta') m.set(p.profissional_id, (m.get(p.profissional_id) || 0) + 1)
    return m
  }, [lista])

  return (
    <div>
      <div className="pagina-cab">
        <h1>Pendências</h1>
        <button className="btn" onClick={() => setNova(true)}>+ Nova pendência</button>
      </div>
      <div className="abas">
        {(['abertas', 'resolvidas', 'todas'] as const).map(a => (
          <button key={a} className={`aba ${aba === a ? 'aba-on' : ''}`} onClick={() => setAba(a)}>
            {a === 'abertas' ? 'Abertas' : a === 'resolvidas' ? 'Resolvidas (30 dias)' : 'Todas (90 dias)'}
          </button>
        ))}
      </div>
      <div className="chips" style={{ marginBottom: 12 }}>
        {ehEquipe && <button className={`chip ${filtroProf === '' ? 'chip-on' : ''}`} onClick={() => setFiltroProf('')}>Todos</button>}
        {!ehEquipe && <button className={`chip ${filtroProf === uid ? 'chip-on' : ''}`} onClick={() => setFiltroProf(uid)}>Minhas</button>}
        {ehEquipe && profissionais.map(p => (
          <button key={p.id} className={`chip ${filtroProf === p.id ? 'chip-on' : ''}`} onClick={() => setFiltroProf(p.id)}>
            {p.nome}{aba === 'abertas' && contagem.get(p.id) ? ` (${contagem.get(p.id)})` : ''}
          </button>
        ))}
      </div>
      {!lista ? <Carregando /> : filtrada.length === 0 ? <Vazio>Nenhuma pendência aqui. 🎉</Vazio> : (
        <div className="cartoes">
          {filtrada.map(p => (
            <button key={p.id} className={`cartao cartao-clicavel prio-${p.prioridade}`} onClick={() => setAberta(p)}>
              <div className="cartao-topo">
                <strong>{p.tipo}</strong>
                {p.status === 'resolvida' ? <Badge tom="ok">Resolvida</Badge> : p.status === 'cancelada' ? <Badge>Cancelada</Badge> : prazoBadge(p)}
              </div>
              {p.paciente_nome && <div>{p.paciente_nome}</div>}
              {p.descricao && <div className="mudo trunc">{p.descricao}</div>}
              <div className="cartao-rodape mudo">
                Para <b>{nomeUsuario(p.profissional_id)}</b> · por {nomeUsuario(p.criado_por)} · {dataHoraBR(p.created_at)}
                {p.prioridade === 'urgente' || p.prioridade === 'alta' ? <> · <Badge tom="erro">{PRIORIDADES[p.prioridade]}</Badge></> : null}
                {p.status === 'resolvida' && !p.ciente_em && <> · <Badge tom="info">Novo</Badge></>}
              </div>
            </button>
          ))}
        </div>
      )}
      {nova && <NovaPendencia onClose={() => setNova(false)} onSalvo={carregar} />}
      {aberta && <DetalhePendencia p={aberta} onMudou={carregar} onClose={() => { setAberta(null); if (params.get('id')) setParams({}) }} />}
    </div>
  )
}

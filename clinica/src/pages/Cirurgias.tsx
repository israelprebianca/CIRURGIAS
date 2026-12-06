import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { BotaoExportar } from '../components/Exportar'
import { useApp } from '../app-context'
import type { Cirurgia, Etapa, Paciente, ProcCirurgico } from '../types'
import { Anexos } from '../components/Anexos'
import { PacienteBusca } from '../components/PacienteBusca'
import { Badge, Campo, Carregando, Modal, confirmar, lerValor, useToast, valorTexto } from '../components/ui'
import { addDias, dataBR, diasAte, diasDesde, erroMsg, hoje, linkWhatsApp, norm } from '../util'

export const ETAPAS: { id: Etapa; rotulo: string }[] = [
  { id: 'indicada', rotulo: 'Indicada' },
  { id: 'autorizacao', rotulo: 'Aguardando autorização' },
  { id: 'a_agendar', rotulo: 'A agendar' },
  { id: 'agendada', rotulo: 'Agendada' },
  { id: 'realizada', rotulo: 'Realizada' },
  { id: 'negada', rotulo: 'Negada' },
  { id: 'desistencia', rotulo: 'Desistência' },
]
const ROTULO = Object.fromEntries(ETAPAS.map(e => [e.id, e.rotulo])) as Record<Etapa, string>

const CHECKLIST: [string, string][] = [
  ['exames_preop', 'Exames pré-operatórios'],
  ['risco_cirurgico', 'Risco cirúrgico / avaliação pré-anestésica'],
  ['termo', 'Termo de consentimento assinado'],
  ['materiais', 'Materiais / OPME confirmados'],
  ['jejum', 'Orientações e jejum passados ao paciente'],
  ['hospital', 'Horário confirmado com o hospital'],
]
const DIAS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']
const TURNOS = ['Manhã', 'Tarde', 'Noite']

/** Alertas que aparecem no cartão e no painel da secretária */
export function alertasCirurgia(c: Cirurgia): { tom: 'erro' | 'aviso' | 'info'; texto: string }[] {
  const a: { tom: 'erro' | 'aviso' | 'info'; texto: string }[] = []
  if (c.etapa === 'autorizacao') {
    if (c.prazo_resposta && diasAte(c.prazo_resposta) < 0) a.push({ tom: 'erro', texto: `Convênio passou do prazo (${dataBR(c.prazo_resposta)})` })
    else if (!c.enviado_convenio_em) a.push({ tom: 'aviso', texto: 'Falta registrar o envio ao convênio' })
  }
  if (c.validade_autorizacao && ['a_agendar', 'agendada'].includes(c.etapa)) {
    const d = diasAte(c.validade_autorizacao)
    if (d < 0) a.push({ tom: 'erro', texto: 'Autorização vencida' })
    else if (d <= 15) a.push({ tom: 'aviso', texto: `Autorização vence em ${d} dia(s)` })
    if (c.data_cirurgia && c.data_cirurgia > c.validade_autorizacao) a.push({ tom: 'erro', texto: 'Cirurgia marcada após a validade da autorização' })
  }
  if (c.etapa === 'a_agendar' && diasDesde(c.etapa_em) >= 7) a.push({ tom: 'aviso', texto: `Aguardando data há ${diasDesde(c.etapa_em)} dias` })
  if (c.etapa === 'agendada') {
    const faltam = CHECKLIST.filter(([k]) => !c.checklist?.[k]).length
    if (c.data_cirurgia && diasAte(c.data_cirurgia) <= 7 && faltam) a.push({ tom: 'aviso', texto: `Checklist: faltam ${faltam} item(ns)` })
  }
  return a
}

function ListaDatas({ rotulo, valores, onChange }: { rotulo: string; valores: string[]; onChange: (v: string[]) => void }) {
  const [nova, setNova] = useState('')
  return (
    <div className="campo">
      <span className="campo-rotulo">{rotulo}</span>
      <div className="chips">
        {valores.map(d => (
          <span key={d} className="chip chip-on">{dataBR(d)} <button type="button" className="chip-x" aria-label="Remover data"
            onClick={() => onChange(valores.filter(x => x !== d))}>✕</button></span>
        ))}
        <input type="date" className="chip-select" value={nova} min={hoje()} onChange={e => setNova(e.target.value)} />
        <button type="button" className="btn btn-sec btn-peq" disabled={!nova}
          onClick={() => { if (nova && !valores.includes(nova)) onChange([...valores, nova].sort()); setNova('') }}>Adicionar</button>
      </div>
    </div>
  )
}

function FormCirurgia({ inicial, onClose, onSalvo }: { inicial: Cirurgia | null; onClose: () => void; onSalvo: () => void }) {
  const { cad, session, eh, profissionais, veFinanceiro } = useApp()
  const toast = useToast()
  const uid = session!.user.id
  const soProprio = !eh('gestor', 'financeiro', 'secretaria')
  const [atual, setC] = useState<Partial<Cirurgia>>(() => inicial || {
    medico_id: soProprio ? uid : profissionais.length === 1 ? profissionais[0].id : '',
    tipo: 'convenio', etapa: 'indicada', prioridade: 'normal', procedimentos: [],
    preferencias: {}, equipe: {}, checklist: {},
  })
  const c = atual
  const [paciente, setPaciente] = useState<Paciente | null>(null)
  const [catalogo, setCatalogo] = useState<ProcCirurgico[]>([])
  const [buscaProc, setBuscaProc] = useState('')
  const [valores, setValores] = useState({ valor_cobrado: '', honorario: '' })
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    supabase.from('procedimentos_cirurgicos').select('*').eq('ativo', true).order('nome')
      .then(({ data }) => setCatalogo((data as ProcCirurgico[]) || []))
    if (inicial) {
      supabase.from('pacientes').select('*').eq('id', inicial.paciente_id).single().then(({ data }) => setPaciente(data as Paciente))
      supabase.from('cirurgia_valores').select('*').eq('cirurgia_id', inicial.id).maybeSingle().then(({ data }) => {
        if (data) setValores({ valor_cobrado: valorTexto(data.valor_cobrado), honorario: valorTexto(data.honorario) })
      })
    }
  }, [inicial])

  const set = <K extends keyof Cirurgia>(k: K, v: Cirurgia[K]) => setC(x => ({ ...x, [k]: v }))
  const pref = c.preferencias || {}
  const setPref = (k: string, v: unknown) => set('preferencias', { ...pref, [k]: v })
  const alterna = (lista: string[] | undefined, v: string) => (lista || []).includes(v) ? (lista || []).filter(x => x !== v) : [...(lista || []), v]

  const sugestoes = useMemo(() => {
    const t = norm(buscaProc.trim())
    if (t.length < 2) return []
    return catalogo.filter(p => norm(p.nome).includes(t) || (p.codigo || '').includes(t)).slice(0, 12)
  }, [buscaProc, catalogo])

  const id = c.id

  async function salvar(novaEtapa?: Etapa, extra: Partial<Cirurgia> = {}) {
    const c = { ...atual, ...extra }
    setC(c)
    if (!paciente) { toast('Selecione o paciente', 'erro'); return }
    if (!c.medico_id) { toast('Selecione o médico', 'erro'); return }
    if (c.tipo === 'convenio' && !c.convenio_id) { toast('Selecione o convênio', 'erro'); return }
    if (!c.procedimentos?.length) { toast('Inclua pelo menos um procedimento', 'erro'); return }
    const etapa = novaEtapa || c.etapa!
    if (etapa === 'agendada' && !c.data_cirurgia) { toast('Informe a data da cirurgia para marcar como agendada', 'erro'); return }
    if (etapa === 'negada' && !c.motivo_negativa) { toast('Informe o motivo da negativa', 'erro'); return }
    if (etapa === 'agendada' && c.etapa !== 'agendada') {
      const faltam = CHECKLIST.filter(([k]) => !c.checklist?.[k]).map(([, r]) => r)
      if (faltam.length && !confirmar(`Ainda falta no checklist:\n• ${faltam.join('\n• ')}\n\nAgendar mesmo assim?`)) return
    }
    setSalvando(true)
    const reg = {
      paciente_id: paciente.id, medico_id: c.medico_id, tipo: c.tipo, convenio_id: c.tipo === 'convenio' ? c.convenio_id : null,
      carteirinha: c.carteirinha || null, hospital_id: c.hospital_id || null, procedimentos: c.procedimentos,
      cid: c.cid || null, lateralidade: c.lateralidade || null, opme: c.opme || null, etapa, prioridade: c.prioridade,
      enviado_convenio_em: c.enviado_convenio_em || null, protocolo: c.protocolo || null, prazo_resposta: c.prazo_resposta || null,
      senha_autorizacao: c.senha_autorizacao || null, autorizada_em: c.autorizada_em || null,
      validade_autorizacao: c.validade_autorizacao || null, motivo_negativa: c.motivo_negativa || null,
      preferencias: c.preferencias, data_cirurgia: c.data_cirurgia || null, hora_cirurgia: c.hora_cirurgia || null,
      equipe: c.equipe, checklist: c.checklist, observacoes: c.observacoes || null,
    }
    const r = id
      ? await supabase.from('cirurgias').update(reg).eq('id', id).select().single()
      : await supabase.from('cirurgias').insert(reg).select().single()
    if (r.error) { setSalvando(false); toast(erroMsg(r.error), 'erro'); return }
    if (veFinanceiro && (valores.valor_cobrado || valores.honorario)) {
      const v = await supabase.from('cirurgia_valores').upsert({
        cirurgia_id: r.data.id, valor_cobrado: lerValor(valores.valor_cobrado), honorario: lerValor(valores.honorario),
        atualizado_em: new Date().toISOString(),
      })
      if (v.error) toast(erroMsg(v.error), 'erro')
    }
    setSalvando(false)
    toast(novaEtapa ? `Movida para "${ROTULO[novaEtapa]}"` : 'Cirurgia salva')
    onSalvo()
    if (!id) { setC(r.data as Cirurgia); return }
    onClose()
  }

  function mensagemOrientacoes() {
    const hosp = cad.hospitais.find(h => h.id === c.hospital_id)
    const texto = `Olá, ${paciente?.nome.split(' ')[0]}! Sua cirurgia está agendada:\n\n` +
      `📅 ${dataBR(c.data_cirurgia)}${c.hora_cirurgia ? ' às ' + c.hora_cirurgia.slice(0, 5) : ''}\n` +
      `🏥 ${hosp?.nome || '[hospital]'}\n\n` +
      `Orientações:\n• Jejum conforme orientado\n• Leve documento com foto${c.tipo === 'convenio' ? ', carteirinha do convênio' : ''} e exames\n• Venha com um acompanhante\n\nQualquer dúvida, estamos à disposição.`
    window.open(linkWhatsApp(paciente?.telefone, texto), '_blank')
  }

  const ehConvenio = c.tipo === 'convenio'
  const proximas: Etapa[] = {
    indicada: [ehConvenio ? 'autorizacao' : 'a_agendar', 'desistencia'] as Etapa[],
    autorizacao: ['a_agendar', 'negada', 'desistencia'] as Etapa[],
    a_agendar: ['agendada', 'desistencia'] as Etapa[],
    agendada: ['realizada', 'a_agendar', 'desistencia'] as Etapa[],
    realizada: [] as Etapa[],
    negada: ['autorizacao', 'a_agendar', 'desistencia'] as Etapa[],
    desistencia: ['indicada'] as Etapa[],
  }[c.etapa || 'indicada']

  function rotuloAcao(e: Etapa) {
    if (e === 'autorizacao') return 'Enviar para autorização'
    if (e === 'a_agendar') return c.etapa === 'autorizacao' ? '✓ Autorizada' : c.etapa === 'agendada' ? 'Desmarcar (reagendar)' : 'Pronta para agendar'
    if (e === 'agendada') return '📅 Marcar como agendada'
    if (e === 'realizada') return '✓ Realizada'
    if (e === 'negada') return 'Negada'
    if (e === 'desistencia') return 'Desistência'
    return ROTULO[e]
  }

  return (
    <Modal titulo={id ? `Cirurgia — ${paciente?.nome || ''}` : 'Nova cirurgia'} onClose={onClose} largo
      rodape={<>
        {id && proximas.map(e => (
          <button key={e} className={`btn ${['desistencia', 'negada'].includes(e) ? 'btn-sec' : 'btn-ok'}`} disabled={salvando}
            onClick={() => {
              const extra: Partial<Cirurgia> = {}
              if (e === 'a_agendar' && c.etapa === 'autorizacao' && !c.autorizada_em) extra.autorizada_em = hoje()
              if (e === 'autorizacao' && !c.enviado_convenio_em) {
                extra.enviado_convenio_em = hoje()
                extra.prazo_resposta = c.prazo_resposta || addDias(hoje(), 21)
              }
              salvar(e, extra)
            }}>{rotuloAcao(e)}</button>
        ))}
        <button className="btn" disabled={salvando} onClick={() => salvar()}>Salvar</button>
      </>}>
      {id && <div className="etapa-atual">Etapa atual: <Badge tom="info">{ROTULO[c.etapa!]}</Badge>
        {alertasCirurgia(c as Cirurgia).map((a, i) => <Badge key={i} tom={a.tom}>{a.texto}</Badge>)}</div>}

      <div className="secao-titulo">Paciente e indicação</div>
      <PacienteBusca valor={paciente} onChange={setPaciente} autoFocus={!id} />
      {!soProprio && (
        <div className="chips" style={{ marginTop: 8 }}>
          {profissionais.map(p => (
            <button type="button" key={p.id} className={`chip ${c.medico_id === p.id ? 'chip-on' : ''}`} onClick={() => set('medico_id', p.id)}>{p.nome}</button>
          ))}
        </div>
      )}
      <div className="chips" style={{ marginTop: 8 }}>
        {cad.convenios.filter(x => x.ativo).map(cv => (
          <button type="button" key={cv.id} className={`chip ${c.tipo === 'convenio' && c.convenio_id === cv.id ? 'chip-on' : ''}`}
            onClick={() => setC(x => ({ ...x, tipo: 'convenio', convenio_id: cv.id }))}>{cv.nome}</button>
        ))}
        <button type="button" className={`chip ${c.tipo === 'particular' ? 'chip-on' : ''}`}
          onClick={() => setC(x => ({ ...x, tipo: 'particular', convenio_id: null }))}>Particular</button>
      </div>

      <div className="campo" style={{ marginTop: 8 }}>
        <span className="campo-rotulo">Procedimentos *</span>
        <div className="busca">
          <input placeholder="Buscar por nome ou código…" value={buscaProc} onChange={e => setBuscaProc(e.target.value)} />
          {sugestoes.length > 0 && (
            <div className="busca-lista">
              {sugestoes.map(p => (
                <button type="button" key={p.id} className="busca-item" onMouseDown={() => {
                  if (!c.procedimentos?.some(x => x.id === p.id)) set('procedimentos', [...(c.procedimentos || []), { id: p.id, codigo: p.codigo, nome: p.nome }])
                  setBuscaProc('')
                }}>
                  <strong>{p.nome}</strong><span className="mudo">{p.codigo}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        {buscaProc.trim().length >= 3 && (
          <button type="button" className="link" onClick={() => {
            set('procedimentos', [...(c.procedimentos || []), { codigo: null, nome: buscaProc.trim().toUpperCase() }]); setBuscaProc('')
          }}>+ Usar "{buscaProc.trim()}" (fora da lista)</button>
        )}
        <div className="chips">
          {c.procedimentos?.map((p, i) => (
            <span key={i} className="chip chip-on">{p.codigo ? p.codigo + ' · ' : ''}{p.nome}
              <button type="button" className="chip-x" aria-label="Remover" onClick={() => set('procedimentos', c.procedimentos!.filter((_, j) => j !== i))}>✕</button>
            </span>
          ))}
        </div>
      </div>

      <div className="grade-3">
        <Campo rotulo="Hospital">
          <select value={c.hospital_id || ''} onChange={e => set('hospital_id', e.target.value || null)}>
            <option value="">—</option>
            {cad.hospitais.filter(h => h.ativo).map(h => <option key={h.id} value={h.id}>{h.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="CID"><input value={c.cid || ''} onChange={e => set('cid', e.target.value)} /></Campo>
        <Campo rotulo="Lateralidade">
          <select value={c.lateralidade || ''} onChange={e => set('lateralidade', e.target.value)}>
            <option value="">—</option><option>Direito</option><option>Esquerdo</option><option>Bilateral</option><option>Não se aplica</option>
          </select>
        </Campo>
        {ehConvenio && <Campo rotulo="Carteirinha"><input value={c.carteirinha || ''} onChange={e => set('carteirinha', e.target.value)} /></Campo>}
        <Campo rotulo="OPME / materiais especiais"><input value={c.opme || ''} onChange={e => set('opme', e.target.value)} /></Campo>
        <Campo rotulo="Prioridade">
          <select value={c.prioridade} onChange={e => set('prioridade', e.target.value as Cirurgia['prioridade'])}>
            <option value="normal">Normal</option><option value="alta">Alta</option><option value="urgente">Urgente</option>
          </select>
        </Campo>
      </div>

      {ehConvenio && (
        <>
          <div className="secao-titulo">Autorização do convênio</div>
          <div className="grade-3">
            <Campo rotulo="Enviado ao convênio em"><input type="date" value={c.enviado_convenio_em || ''} onChange={e => set('enviado_convenio_em', e.target.value)} /></Campo>
            <Campo rotulo="Nº do protocolo"><input value={c.protocolo || ''} onChange={e => set('protocolo', e.target.value)} /></Campo>
            <Campo rotulo="Prazo de resposta"><input type="date" value={c.prazo_resposta || ''} onChange={e => set('prazo_resposta', e.target.value)} /></Campo>
            <Campo rotulo="Senha / nº da autorização"><input value={c.senha_autorizacao || ''} onChange={e => set('senha_autorizacao', e.target.value)} /></Campo>
            <Campo rotulo="Autorizada em"><input type="date" value={c.autorizada_em || ''} onChange={e => set('autorizada_em', e.target.value)} /></Campo>
            <Campo rotulo="Validade da autorização"><input type="date" value={c.validade_autorizacao || ''} onChange={e => set('validade_autorizacao', e.target.value)} /></Campo>
          </div>
          {(c.etapa === 'autorizacao' || c.etapa === 'negada') && (
            <Campo rotulo="Motivo da negativa (se negada)" largo><input value={c.motivo_negativa || ''} onChange={e => set('motivo_negativa', e.target.value)} /></Campo>
          )}
        </>
      )}

      <div className="secao-titulo">Agendamento — preferências do paciente</div>
      <ListaDatas rotulo="Datas que o paciente prefere" valores={pref.datas || []} onChange={v => setPref('datas', v)} />
      <ListaDatas rotulo="Datas em que NÃO pode" valores={pref.indisponiveis || []} onChange={v => setPref('indisponiveis', v)} />
      <div className="grade-2">
        <div className="campo">
          <span className="campo-rotulo">Dias da semana</span>
          <div className="chips">{DIAS.map(d => <button type="button" key={d} className={`chip ${pref.dias_semana?.includes(d) ? 'chip-on' : ''}`} onClick={() => setPref('dias_semana', alterna(pref.dias_semana, d))}>{d}</button>)}</div>
        </div>
        <div className="campo">
          <span className="campo-rotulo">Turno</span>
          <div className="chips">{TURNOS.map(d => <button type="button" key={d} className={`chip ${pref.turnos?.includes(d) ? 'chip-on' : ''}`} onClick={() => setPref('turnos', alterna(pref.turnos, d))}>{d}</button>)}</div>
        </div>
      </div>
      <Campo rotulo="Observações do paciente sobre datas" largo>
        <input value={pref.obs || ''} placeholder='Ex.: "prefere depois do dia 15", "precisa de acompanhante"' onChange={e => setPref('obs', e.target.value)} />
      </Campo>

      <div className="secao-titulo">Data marcada e equipe</div>
      <div className="grade-3">
        <Campo rotulo="Data da cirurgia"><input type="date" value={c.data_cirurgia || ''} onChange={e => set('data_cirurgia', e.target.value)} /></Campo>
        <Campo rotulo="Horário"><input type="time" value={c.hora_cirurgia?.slice(0, 5) || ''} onChange={e => set('hora_cirurgia', e.target.value)} /></Campo>
        <Campo rotulo="Auxiliar"><input value={c.equipe?.auxiliar || ''} onChange={e => set('equipe', { ...c.equipe, auxiliar: e.target.value })} /></Campo>
        <Campo rotulo="Anestesista"><input value={c.equipe?.anestesista || ''} onChange={e => set('equipe', { ...c.equipe, anestesista: e.target.value })} /></Campo>
        <Campo rotulo="Instrumentador"><input value={c.equipe?.instrumentador || ''} onChange={e => set('equipe', { ...c.equipe, instrumentador: e.target.value })} /></Campo>
      </div>
      {c.data_cirurgia && paciente?.telefone && (
        <button type="button" className="btn btn-sec btn-peq" onClick={mensagemOrientacoes}>💬 Enviar data e orientações por WhatsApp</button>
      )}

      <div className="secao-titulo">Checklist pré-operatório</div>
      <div className="checklist">
        {CHECKLIST.map(([k, r]) => (
          <label key={k} className="check">
            <input type="checkbox" checked={!!c.checklist?.[k]} onChange={e => set('checklist', { ...c.checklist, [k]: e.target.checked })} /> {r}
          </label>
        ))}
      </div>

      {veFinanceiro && (
        <>
          <div className="secao-titulo">Valores <span className="mudo pequeno">(visível só para gestor e financeiro)</span></div>
          <div className="grade-2">
            <Campo rotulo="Valor cobrado (R$)"><input inputMode="decimal" value={valores.valor_cobrado} onChange={e => setValores({ ...valores, valor_cobrado: e.target.value })} /></Campo>
            <Campo rotulo="Honorário médico (R$)"><input inputMode="decimal" value={valores.honorario} onChange={e => setValores({ ...valores, honorario: e.target.value })} /></Campo>
          </div>
        </>
      )}

      <Campo rotulo="Observações gerais" largo>
        <textarea rows={2} value={c.observacoes || ''} onChange={e => set('observacoes', e.target.value)} />
      </Campo>

      {id ? <Anexos entidade="cirurgia" entidadeId={id} titulo="Documentos (pedido, laudos, guia, autorização)" />
        : <p className="mudo">Depois de salvar você poderá anexar pedido médico, laudos e a guia.</p>}
    </Modal>
  )
}

export function Cirurgias() {
  const { cad, nomeUsuario, eh } = useApp()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [lista, setLista] = useState<Cirurgia[] | null>(null)
  const [aberta, setAberta] = useState<Cirurgia | null | 'nova'>(null)
  const [verEncerradas, setVerEncerradas] = useState(false)
  const [busca, setBusca] = useState('')

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('cirurgias').select('*, pacientes(nome, telefone)')
      .or(`etapa.in.(indicada,autorizacao,a_agendar,agendada),etapa_em.gte.${addDias(hoje(), -60)}`)
      .order('etapa_em')
    if (error) toast(erroMsg(error), 'erro')
    setLista((data as Cirurgia[]) || [])
  }, [toast])

  useEffect(() => { carregar() }, [carregar])
  useEffect(() => {
    const id = params.get('id')
    if (id) supabase.from('cirurgias').select('*').eq('id', id).maybeSingle().then(({ data }) => data && setAberta(data as Cirurgia))
  }, [params])

  const conv = new Map(cad.convenios.map(c => [c.id, c.nome]))
  const colunas = verEncerradas ? ETAPAS.filter(e => ['realizada', 'negada', 'desistencia'].includes(e.id)) : ETAPAS.slice(0, 4)
  const t = norm(busca.trim())
  const filtrada = (lista || []).filter(c => !t || norm(c.pacientes?.nome || '').includes(t))

  return (
    <div>
      <div className="pagina-cab">
        <div>
          <h1>Cirurgias</h1>
          <p className="mudo">Da indicação à realização: autorização do convênio e agendamento.</p>
        </div>
        <div className="linha-botoes">
          <input className="busca-curta" placeholder="Buscar paciente…" value={busca} onChange={e => setBusca(e.target.value)} />
          <BotaoExportar nome="cirurgias" linhas={filtrada} colunas={[
            ['Paciente', c => c.pacientes?.nome], ['Telefone', c => c.pacientes?.telefone], ['Procedimentos', c => c.procedimentos.map(p => (p.codigo ? p.codigo + ' ' : '') + p.nome).join(' + ')],
            ['Médico', c => nomeUsuario(c.medico_id)], ['Tipo', c => c.tipo === 'convenio' ? conv.get(c.convenio_id!) : 'Particular'],
            ['Carteirinha', c => c.carteirinha], ['Hospital', c => cad.hospitais.find(h => h.id === c.hospital_id)?.nome],
            ['Etapa', c => ETAPAS.find(e => e.id === c.etapa)?.rotulo], ['Prioridade', c => c.prioridade], ['CID', c => c.cid],
            ['Enviado ao convênio', c => dataBR(c.enviado_convenio_em)], ['Protocolo', c => c.protocolo], ['Senha', c => c.senha_autorizacao],
            ['Autorizada em', c => dataBR(c.autorizada_em)], ['Validade autorização', c => dataBR(c.validade_autorizacao)],
            ['Datas de preferência', c => (c.preferencias?.datas || []).map(dataBR).join(', ')],
            ['Data da cirurgia', c => dataBR(c.data_cirurgia)], ['Hora', c => c.hora_cirurgia?.slice(0, 5)], ['Observações', c => c.observacoes],
          ]} />
          <button className="btn btn-sec" onClick={() => setVerEncerradas(v => !v)}>{verEncerradas ? 'Ver em andamento' : 'Realizadas / encerradas'}</button>
          {eh('gestor', 'secretaria', 'medico') && <button className="btn" onClick={() => setAberta('nova')}>+ Nova cirurgia</button>}
        </div>
      </div>
      {!lista ? <Carregando /> : (
        <div className="kanban">
          {colunas.map(col => {
            const itens = filtrada.filter(c => c.etapa === col.id)
              .sort((a, b) => col.id === 'agendada' ? (a.data_cirurgia || '').localeCompare(b.data_cirurgia || '') : 0)
            return (
              <section key={col.id} className="kanban-col">
                <header><span>{col.rotulo}</span><span className="kanban-num">{itens.length}</span></header>
                {itens.map(c => {
                  const al = alertasCirurgia(c)
                  return (
                    <button key={c.id} className={`cartao cartao-clicavel ${al.some(a => a.tom === 'erro') ? 'cartao-alerta' : ''} prio-${c.prioridade}`} onClick={() => setAberta(c)}>
                      <strong>{c.pacientes?.nome}</strong>
                      <span className="trunc">{c.procedimentos.map(p => p.nome).join(' + ')}</span>
                      <span className="mudo">{c.tipo === 'convenio' ? conv.get(c.convenio_id!) : 'Particular'} · {nomeUsuario(c.medico_id)}</span>
                      {c.etapa === 'agendada' && c.data_cirurgia && <Badge tom="info">📅 {dataBR(c.data_cirurgia)}{c.hora_cirurgia ? ' ' + c.hora_cirurgia.slice(0, 5) : ''}</Badge>}
                      {c.etapa === 'a_agendar' && (c.preferencias?.datas?.length || 0) > 0 && <span className="mudo pequeno">Prefere: {c.preferencias.datas!.map(dataBR).join(', ')}</span>}
                      {al.map((a, i) => <Badge key={i} tom={a.tom}>{a.texto}</Badge>)}
                    </button>
                  )
                })}
              </section>
            )
          })}
        </div>
      )}
      {aberta && <FormCirurgia inicial={aberta === 'nova' ? null : aberta} onSalvo={carregar}
        onClose={() => { setAberta(null); if (params.get('id')) setParams({}) }} />}
    </div>
  )
}

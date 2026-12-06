import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { useApp } from '../app-context'
import type { Mensagem, Orcamento, Paciente, Pesquisa } from '../types'
import { Badge, Campo, Carregando, Modal, Vazio, confirmar, lerValor, useToast } from '../components/ui'
import { Kpi } from '../components/Graficos'
import { PacienteBusca } from '../components/PacienteBusca'
import { BotaoExportar, num } from '../components/Exportar'
import { addDias, brl, dataBR, dataHoraBR, diasAte, erroMsg, fmtTel, hoje, linkWhatsApp, pct } from '../util'

/* ---------------------------------------------------------------------
   Modelos de mensagem (menu Mensagens), com texto padrão de reserva
   --------------------------------------------------------------------- */
export function useModelos() {
  const [msgs, setMsgs] = useState<Mensagem[]>([])
  useEffect(() => {
    supabase.from('mensagens').select('*').eq('ativo', true).then(({ data }) => setMsgs((data as Mensagem[]) || []))
  }, [])
  return useCallback((titulo: string, padrao: string, vars: Record<string, string>) => {
    const m = msgs.find(x => x.titulo === titulo)
    if (m) supabase.rpc('registrar_uso_mensagem', { mensagem: m.id }).then(() => {})
    let t = m?.texto || padrao
    for (const [k, v] of Object.entries(vars)) t = t.split(`{${k}}`).join(v)
    return t
  }, [msgs])
}

export const linkPesquisa = (token: string) => `${window.location.origin}/pesquisa/${token}`
const primeiro = (nome: string | null | undefined) => (nome || '').trim().split(' ')[0]
const abrirWhats = (tel: string | null | undefined, texto: string) => window.open(linkWhatsApp(tel, texto), '_blank')

/* ---------------------------------------------------------------------
   Contagens (abas do Rastreio e "Precisa de ação" no Início)
   --------------------------------------------------------------------- */
export function proximoContatoOrcamento(o: Orcamento, diasPadrao: number) {
  return o.proximo_contato || addDias(o.data, diasPadrao)
}

export interface Aniversario { p: Paciente; data: string; dias: number; idade: number; enviado: boolean }

export function aniversarios(lista: Paciente[], antes = 3, depois = 7): Aniversario[] {
  const ano = Number(hoje().slice(0, 4))
  const out: Aniversario[] = []
  for (const p of lista) {
    if (!p.data_nascimento) continue
    const [an, mm, dd] = p.data_nascimento.split('-').map(Number)
    for (const y of [ano - 1, ano, ano + 1]) {
      const bissexto = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0
      const dia = mm === 2 && dd === 29 && !bissexto ? 28 : dd
      const data = `${y}-${String(mm).padStart(2, '0')}-${String(dia).padStart(2, '0')}`
      const d = diasAte(data)
      if (d >= -antes && d <= depois) out.push({ p, data, dias: d, idade: y - an, enviado: p.aniversario_msg_ano === y })
    }
  }
  return out.sort((a, b) => a.dias - b.dias)
}

export async function contarRelacionamento(diasOrc: number) {
  const [orc, nps, anv, ind] = await Promise.all([
    supabase.from('orcamentos').select('data, proximo_contato').eq('status', 'aberto'),
    supabase.rpc('nps_para_enviar'),
    supabase.from('pacientes').select('id, nome, data_nascimento, aniversario_msg_ano').not('data_nascimento', 'is', null),
    supabase.rpc('indicacoes_para_agradecer'),
  ])
  return {
    orcamentos: ((orc.data || []) as Orcamento[]).filter(o => proximoContatoOrcamento(o, diasOrc) <= hoje()).length,
    nps: (nps.data || []).length,
    aniversarios: aniversarios((anv.data || []) as Paciente[], 3, 0).filter(a => !a.enviado).length,
    indicacoes: (ind.data || []).length,
  }
}

/* =====================================================================
   ORÇAMENTOS EM ABERTO
   ===================================================================== */
const MOTIVOS_PERDA = ['Preço', 'Medo / insegurança', 'Convênio não cobre', 'Fez em outro lugar', 'Melhorou da dor', 'Outro']

function NovoOrcamento({ onClose, onSalvo }: { onClose: () => void; onSalvo: () => void }) {
  const { cad, profissionais, session, eh } = useApp()
  const toast = useToast()
  const [paciente, setPaciente] = useState<Paciente | null>(null)
  const [f, setF] = useState({
    descricao: '', valor: '', data: hoje(), observacoes: '',
    profissional_id: eh('medico') ? session!.user.id : profissionais[0]?.id || '',
  })
  async function salvar() {
    if (!paciente) { toast('Escolha o paciente', 'erro'); return }
    if (!f.descricao.trim()) { toast('Informe o procedimento orçado', 'erro'); return }
    const { error } = await supabase.from('orcamentos').insert({
      paciente_id: paciente.id, descricao: f.descricao.trim(), valor: lerValor(f.valor), data: f.data,
      profissional_id: f.profissional_id || null, observacoes: f.observacoes.trim() || null,
    })
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast('Orçamento registrado'); onSalvo(); onClose()
  }
  return (
    <Modal titulo="Novo orçamento" onClose={onClose} largo rodape={<button className="btn" onClick={salvar}>Salvar</button>}>
      <Campo rotulo="Paciente" largo><PacienteBusca valor={paciente} onChange={setPaciente} autoFocus /></Campo>
      <div className="grade-2">
        <Campo rotulo="Procedimento orçado *">
          <input list="procs-orc" value={f.descricao} placeholder="Ex.: PRP joelho (3 sessões)" onChange={e => setF({ ...f, descricao: e.target.value })} />
          <datalist id="procs-orc">{cad.procedimentos.filter(p => p.ativo).map(p => <option key={p.id} value={p.nome} />)}</datalist>
        </Campo>
        <Campo rotulo="Valor (R$)"><input inputMode="decimal" value={f.valor} placeholder="0,00" onChange={e => setF({ ...f, valor: e.target.value })} /></Campo>
        <Campo rotulo="Data do orçamento"><input type="date" value={f.data} max={hoje()} onChange={e => setF({ ...f, data: e.target.value })} /></Campo>
        <Campo rotulo="Profissional">
          <select value={f.profissional_id} onChange={e => setF({ ...f, profissional_id: e.target.value })}>
            <option value="">—</option>
            {profissionais.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Observações" largo><input value={f.observacoes} onChange={e => setF({ ...f, observacoes: e.target.value })} /></Campo>
      </div>
    </Modal>
  )
}

type ResOrc = 'fechou' | 'pensando' | 'sem_resposta' | 'perdido'

function ContatoOrcamento({ o, onClose, onSalvo }: { o: Orcamento; onClose: () => void; onSalvo: () => void }) {
  const toast = useToast()
  const [res, setRes] = useState<ResOrc | ''>('')
  const [quando, setQuando] = useState(addDias(hoje(), 7))
  const [motivo, setMotivo] = useState('')
  const [obs, setObs] = useState('')
  async function salvar() {
    if (!res) { toast('Escolha o resultado', 'erro'); return }
    if (res === 'perdido' && !motivo) { toast('Escolha o motivo', 'erro'); return }
    const nota = `${dataBR(hoje())}: ${{ fechou: 'fechou', pensando: 'vai pensar', sem_resposta: 'sem resposta', perdido: 'não vai fazer' }[res]}${obs.trim() ? ' — ' + obs.trim() : ''}`
    const { error } = await supabase.from('orcamentos').update({
      status: res === 'fechou' ? 'fechado' : res === 'perdido' ? 'perdido' : 'aberto',
      motivo_perda: res === 'perdido' ? motivo : null,
      proximo_contato: res === 'pensando' ? quando : res === 'sem_resposta' ? addDias(hoje(), 3) : o.proximo_contato,
      ultimo_contato_em: new Date().toISOString(), contatos: o.contatos + 1,
      observacoes: [o.observacoes, nota].filter(Boolean).join('\n'),
    }).eq('id', o.id)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast(res === 'fechou' ? 'Ótimo! Orçamento fechado.' : 'Contato registrado'); onSalvo(); onClose()
  }
  return (
    <Modal titulo={`Orçamento — ${o.pacientes?.nome}`} onClose={onClose} largo rodape={<button className="btn" onClick={salvar}>Salvar</button>}>
      <p><b>{o.descricao}</b>{o.valor != null && <> · {brl(Number(o.valor))}</>} · orçado em {dataBR(o.data)}</p>
      <div className="secao-titulo">Resultado do contato</div>
      <div className="chips">
        {([['fechou', '✅ Fechou'], ['pensando', '🤔 Vai pensar'], ['sem_resposta', '⏳ Sem resposta'], ['perdido', '🚫 Não vai fazer']] as [ResOrc, string][]).map(([k, r]) => (
          <button type="button" key={k} className={`chip ${res === k ? 'chip-on' : ''}`} onClick={() => setRes(k)}>{r}</button>
        ))}
      </div>
      {res === 'sem_resposta' && <p className="mudo pequeno">Volta para a lista em 3 dias.</p>}
      <div className="grade-2" style={{ marginTop: 10 }}>
        {res === 'pensando' && <Campo rotulo="Falar de novo em"><input type="date" min={hoje()} value={quando} onChange={e => setQuando(e.target.value)} /></Campo>}
        {res === 'perdido' && (
          <Campo rotulo="Por quê?">
            <select value={motivo} onChange={e => setMotivo(e.target.value)}>
              <option value="">Escolha…</option>{MOTIVOS_PERDA.map(m => <option key={m}>{m}</option>)}
            </select>
          </Campo>
        )}
        <Campo rotulo="Observação" largo={res !== 'pensando' && res !== 'perdido'}><input value={obs} onChange={e => setObs(e.target.value)} /></Campo>
      </div>
      {o.observacoes && <><div className="secao-titulo">Histórico</div><pre className="pre-simples">{o.observacoes}</pre></>}
    </Modal>
  )
}

export function AbaOrcamentos() {
  const { cad, nomeUsuario, veFinanceiro } = useApp()
  const toast = useToast()
  const modelo = useModelos()
  const diasOrc = cad.config?.orcamento_dias ?? 3
  const [lista, setLista] = useState<Orcamento[] | null>(null)
  const [filtro, setFiltro] = useState<'hoje' | 'aberto' | 'fechado' | 'perdido'>('hoje')
  const [novo, setNovo] = useState(false)
  const [contato, setContato] = useState<Orcamento | null>(null)

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.from('orcamentos').select('*, pacientes(nome, telefone)')
      .or(`status.eq.aberto,fechado_em.gte.${addDias(hoje(), -90)}`).order('data', { ascending: false })
    if (error) toast(erroMsg(error), 'erro')
    setLista((data as Orcamento[]) || [])
    window.dispatchEvent(new Event('relacionamento'))
  }, [toast])
  useEffect(() => { carregar() }, [carregar])

  const todos = lista || []
  const prox = (o: Orcamento) => proximoContatoOrcamento(o, diasOrc)
  const filtrada = todos.filter(o => filtro === 'hoje' ? o.status === 'aberto' && prox(o) <= hoje() : o.status === filtro)
    .sort((a, b) => filtro === 'hoje' || filtro === 'aberto' ? prox(a).localeCompare(prox(b)) : 0)
  const abertos = todos.filter(o => o.status === 'aberto')
  const fechados = todos.filter(o => o.status === 'fechado').length
  const perdidos = todos.filter(o => o.status === 'perdido')
  const motivos = new Map<string, number>()
  for (const o of perdidos) motivos.set(o.motivo_perda || 'Outro', (motivos.get(o.motivo_perda || 'Outro') || 0) + 1)

  function whatsapp(o: Orcamento) {
    abrirWhats(o.pacientes?.telefone, modelo('Rastreio: orçamento em aberto',
      'Olá, {paciente}! Aqui é da Clínica da Dor Medianeira. Ficou alguma dúvida sobre o {procedimento}? Posso explicar as formas de pagamento ou já reservar uma data para você.',
      { paciente: primeiro(o.pacientes?.nome), procedimento: o.descricao }))
    setContato(o)
  }

  async function excluir(o: Orcamento) {
    if (!confirmar('Excluir este orçamento?')) return
    const { error } = await supabase.from('orcamentos').delete().eq('id', o.id)
    if (error) toast(erroMsg(error), 'erro'); else carregar()
  }

  return (
    <>
      <div className="pagina-cab">
        <p className="mudo" style={{ margin: 0 }}>Procedimentos indicados que o paciente ainda não fechou. Entram na lista {diasOrc} dias após o orçamento.</p>
        <div className="linha-botoes">
          <BotaoExportar nome="orcamentos" linhas={filtrada} colunas={[
            ['Data', o => dataBR(o.data)], ['Paciente', o => o.pacientes?.nome], ['Telefone', o => fmtTel(o.pacientes?.telefone)],
            ['Procedimento', o => o.descricao], ['Valor (R$)', o => num(o.valor)], ['Profissional', o => o.profissional_id ? nomeUsuario(o.profissional_id) : ''],
            ['Situação', o => o.status], ['Motivo (se perdido)', o => o.motivo_perda], ['Próximo contato', o => o.status === 'aberto' ? dataBR(prox(o)) : ''],
            ['Contatos feitos', o => o.contatos], ['Fechado/perdido em', o => dataBR(o.fechado_em)], ['Histórico', o => o.observacoes],
          ]} />
          <button className="btn" onClick={() => setNovo(true)}>+ Novo orçamento</button>
        </div>
      </div>
      <div className="kpis">
        <Kpi rotulo="Em aberto" valor={String(abertos.length)} sub={veFinanceiro ? brl(abertos.reduce((s, o) => s + Number(o.valor || 0), 0)) + ' em negociação' : undefined} />
        <Kpi rotulo="Para contatar hoje" valor={String(abertos.filter(o => prox(o) <= hoje()).length)} />
        <Kpi rotulo="Taxa de fechamento (90 dias)" valor={fechados + perdidos.length ? pct(fechados / (fechados + perdidos.length) * 100) : '—'} sub={`${fechados} fechado(s) · ${perdidos.length} perdido(s)`} />
        <Kpi rotulo="Por que não fecham" valor={[...motivos.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || '—'}
          sub={[...motivos.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m, n]) => `${m}: ${n}`).join(' · ') || 'sem perdas registradas'} />
      </div>
      <div className="chips" style={{ marginBottom: 12 }}>
        {([['hoje', 'Para contatar'], ['aberto', 'Todos em aberto'], ['fechado', 'Fechados'], ['perdido', 'Não fecharam']] as const).map(([k, r]) => (
          <button key={k} className={`chip ${filtro === k ? 'chip-on' : ''}`} onClick={() => setFiltro(k)}>{r}</button>
        ))}
      </div>
      {!lista ? <Carregando /> : filtrada.length === 0 ? <Vazio>{filtro === 'hoje' ? 'Nenhum orçamento para contatar hoje. 🎉' : 'Nada por aqui.'}</Vazio> : (
        <div className="tabela-wrap">
          <table className="tabela">
            <thead><tr><th>Paciente</th><th>Procedimento</th><th>Orçado em</th><th>Situação</th><th></th></tr></thead>
            <tbody>
              {filtrada.map(o => (
                <tr key={o.id}>
                  <td><b>{o.pacientes?.nome}</b><div className="mudo pequeno">{fmtTel(o.pacientes?.telefone) || 'sem telefone'}</div></td>
                  <td>{o.descricao}<div className="mudo pequeno">{o.valor != null && brl(Number(o.valor)) + ' · '}{o.profissional_id ? nomeUsuario(o.profissional_id) : ''}</div></td>
                  <td>{dataBR(o.data)}<div className="mudo pequeno">há {-diasAte(o.data)} dias</div></td>
                  <td>{o.status === 'fechado' ? <Badge tom="ok">Fechou {dataBR(o.fechado_em)}</Badge>
                    : o.status === 'perdido' ? <><Badge tom="erro">Não fechou</Badge><div className="mudo pequeno">{o.motivo_perda}</div></>
                    : <>{prox(o) <= hoje() ? <Badge tom="aviso">Contatar</Badge> : <span className="mudo pequeno">Falar em {dataBR(prox(o))}</span>}
                      <div className="mudo pequeno">{o.contatos} contato(s)</div></>}</td>
                  <td className="acoes">
                    {o.status === 'aberto' && o.pacientes?.telefone && <button className="btn btn-ok btn-peq" onClick={() => whatsapp(o)}>💬 WhatsApp</button>}{' '}
                    {o.status === 'aberto' && <button className="btn btn-sec btn-peq" onClick={() => setContato(o)}>Registrar contato</button>}
                    {o.status !== 'aberto' && <button className="btn btn-sec btn-peq" onClick={() => supabase.from('orcamentos').update({ status: 'aberto' }).eq('id', o.id).then(carregar)}>Reabrir</button>}
                    <button className="btn-icone" aria-label="Excluir" onClick={() => excluir(o)}>🗑</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {novo && <NovoOrcamento onClose={() => setNovo(false)} onSalvo={carregar} />}
      {contato && <ContatoOrcamento o={contato} onClose={() => setContato(null)} onSalvo={carregar} />}
    </>
  )
}

/* =====================================================================
   PESQUISA DE SATISFAÇÃO (NPS)
   ===================================================================== */
interface ParaEnviar { paciente_id: string; nome: string; telefone: string | null; atendimento_id: string; data: string; descricao: string | null; profissional_id: string }

function classe(n: number) { return n >= 9 ? 'promotor' : n >= 7 ? 'neutro' : 'detrator' }

function RegistrarNota({ p, onClose, onSalvo }: { p: Pesquisa; onClose: () => void; onSalvo: () => void }) {
  const { cad } = useApp()
  const toast = useToast()
  const modelo = useModelos()
  const [nota, setNota] = useState<number | null>(p.nota)
  const [coment, setComent] = useState(p.comentario || '')
  const [salvo, setSalvo] = useState(false)
  const link = cad.config?.link_avaliacao_google
  async function salvar() {
    if (nota == null) { toast('Escolha a nota', 'erro'); return }
    const { error } = await supabase.from('pesquisas_satisfacao').update({ nota, comentario: coment.trim() || null }).eq('id', p.id)
    if (error) { toast(erroMsg(error), 'erro'); return }
    onSalvo()
    if (nota >= 9 && link) { setSalvo(true); return }
    toast(nota <= 6 ? 'Nota registrada. A gestão foi avisada.' : 'Nota registrada'); onClose()
  }
  async function pedirAvaliacao() {
    abrirWhats(p.pacientes?.telefone, modelo('Pedido de avaliação no Google',
      'Que bom saber disso, {paciente}! Se puder, deixe sua avaliação no Google: {link}', { paciente: primeiro(p.pacientes?.nome), link: link || '' }))
    await supabase.from('pesquisas_satisfacao').update({ pediu_avaliacao: true }).eq('id', p.id)
    onSalvo(); onClose()
  }
  return (
    <Modal titulo={`Resposta — ${p.pacientes?.nome}`} onClose={onClose}
      rodape={salvo ? <button className="btn btn-sec" onClick={onClose}>Fechar</button> : <button className="btn" onClick={salvar}>Salvar nota</button>}>
      {salvo ? (
        <div>
          <p>🎉 Paciente promotor (nota {nota}). Aproveite para pedir uma avaliação no Google: é o que mais traz pacientes novos.</p>
          <button className="btn btn-ok" onClick={pedirAvaliacao}>💬 Pedir avaliação no Google</button>
        </div>
      ) : (
        <>
          <div className="secao-titulo">Nota que o paciente deu (0 a 10)</div>
          <div className="chips">
            {Array.from({ length: 11 }, (_, n) => (
              <button type="button" key={n} className={`chip chip-nota nota-${classe(n)} ${nota === n ? 'chip-on' : ''}`} onClick={() => setNota(n)}>{n}</button>
            ))}
          </div>
          <Campo rotulo="Comentário do paciente" largo><textarea rows={3} value={coment} onChange={e => setComent(e.target.value)} /></Campo>
          {nota != null && nota <= 6 && <p className="mudo pequeno">Nota baixa: o gestor recebe um aviso para entrar em contato.</p>}
          {nota != null && nota >= 9 && !link && <p className="mudo pequeno">Dica: cadastre o link de avaliação do Google em Configurações para pedir a avaliação daqui.</p>}
        </>
      )}
    </Modal>
  )
}

export function AbaNps() {
  const { nomeUsuario, eh, cad } = useApp()
  const toast = useToast()
  const modelo = useModelos()
  const equipe = eh('gestor', 'secretaria', 'financeiro')
  const [enviar, setEnviar] = useState<ParaEnviar[] | null>(null)
  const [pesq, setPesq] = useState<Pesquisa[] | null>(null)
  const [mes, setMes] = useState(hoje().slice(0, 7))
  const [nota, setNota] = useState<Pesquisa | null>(null)

  const carregar = useCallback(async () => {
    const [e, p] = await Promise.all([
      equipe ? supabase.rpc('nps_para_enviar') : Promise.resolve({ data: [], error: null }),
      supabase.from('pesquisas_satisfacao').select('*, pacientes(nome, telefone)').gte('enviada_em', addDias(hoje(), -400)).order('enviada_em', { ascending: false }),
    ])
    if (e.error) toast(erroMsg(e.error), 'erro')
    setEnviar((e.data as ParaEnviar[]) || [])
    setPesq((p.data as Pesquisa[]) || [])
    window.dispatchEvent(new Event('relacionamento'))
  }, [equipe, toast])
  useEffect(() => { carregar() }, [carregar])

  async function enviarPesquisa(x: ParaEnviar) {
    const token = crypto.randomUUID()
    // abre o WhatsApp antes de gravar, para o navegador não bloquear a janela
    abrirWhats(x.telefone, modelo('Pesquisa de satisfação',
      'Olá, {paciente}! Aqui é da Clínica da Dor Medianeira. Queremos saber como foi seu atendimento. Responda em 10 segundos pelo link: {link}',
      { paciente: primeiro(x.nome), link: linkPesquisa(token) }))
    const { error } = await supabase.from('pesquisas_satisfacao').insert({ paciente_id: x.paciente_id, atendimento_id: x.atendimento_id, profissional_id: x.profissional_id, token })
    if (error) toast(erroMsg(error), 'erro'); else { toast('Pesquisa enviada. A resposta do paciente aparece aqui sozinha.'); carregar() }
  }
  async function copiarLink(p: Pesquisa) {
    try { await navigator.clipboard.writeText(linkPesquisa(p.token)); toast('Link copiado') } catch { toast('Não foi possível copiar', 'erro') }
  }

  const aguardando = (pesq || []).filter(p => p.nota == null && p.enviada_em >= addDias(hoje(), -15))
  const doMes = (pesq || []).filter(p => p.nota != null && (p.respondida_em || p.enviada_em).slice(0, 7) === mes)
  const prom = doMes.filter(p => p.nota! >= 9).length
  const detr = doMes.filter(p => p.nota! <= 6).length
  const nps = doMes.length ? Math.round((prom - detr) / doMes.length * 100) : null
  const enviadasMes = (pesq || []).filter(p => p.enviada_em.slice(0, 7) === mes).length
  const porProf = useMemo(() => {
    const m = new Map<string, Pesquisa[]>()
    for (const p of doMes) { const k = p.profissional_id || ''; m.set(k, [...(m.get(k) || []), p]) }
    return [...m.entries()].map(([id, l]) => ({ id, n: l.length, nps: Math.round((l.filter(p => p.nota! >= 9).length - l.filter(p => p.nota! <= 6).length) / l.length * 100) }))
  }, [doMes])

  return (
    <>
      <p className="mudo">
        Alguns dias depois do atendimento ({cad.config?.nps_dias ?? 2}), envie pelo WhatsApp o link da pesquisa. O paciente responde de 0 a 10 no celular e a nota aparece aqui sozinha.
        Quem dá 9 ou 10 já recebe na própria página o convite para avaliar no Google; notas até 6 avisam a gestão.
      </p>
      {equipe && (
        <div className="grade-paineis">
          <div className="painel">
            <h2>Enviar pesquisa <span className="kanban-num">{enviar?.length ?? 0}</span></h2>
            {!enviar ? <Carregando /> : enviar.length === 0 ? <div className="vazio pequeno">Nenhum paciente para enviar agora.</div> : (
              <ul className="lista-simples">
                {enviar.map(x => (
                  <li key={x.paciente_id} className="linha-acao">
                    <span><b>{x.nome}</b><span className="mudo pequeno"> · {x.descricao} em {dataBR(x.data)} · {nomeUsuario(x.profissional_id)}</span></span>
                    {x.telefone ? <button className="btn btn-ok btn-peq" onClick={() => enviarPesquisa(x)}>💬 Enviar</button> : <span className="mudo pequeno">sem telefone</span>}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="painel">
            <h2>Aguardando resposta <span className="kanban-num">{aguardando.length}</span></h2>
            {aguardando.length === 0 ? <div className="vazio pequeno">Nada aguardando.</div> : (
              <ul className="lista-simples">
                {aguardando.map(p => (
                  <li key={p.id} className="linha-acao">
                    <span><b>{p.pacientes?.nome}</b><span className="mudo pequeno"> · enviada {dataHoraBR(p.enviada_em)}</span></span>
                    <span className="linha-botoes">
                      <button className="btn btn-sec btn-peq" onClick={() => copiarLink(p)} title="Copiar o link da pesquisa para reenviar">🔗 Link</button>
                      <button className="btn btn-sec btn-peq" onClick={() => setNota(p)} title="Se o paciente respondeu por mensagem em vez do link">Registrar nota</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
      <div className="painel">
        <div className="painel-cab">
          <h2>Resultado</h2>
          <div className="linha-botoes">
            <input type="month" style={{ width: 'auto' }} value={mes} max={hoje().slice(0, 7)} onChange={e => e.target.value && setMes(e.target.value)} aria-label="Mês" />
            <BotaoExportar nome={`satisfacao-${mes}`} className="btn btn-sec btn-peq" linhas={doMes} colunas={[
              ['Respondida em', p => dataBR((p.respondida_em || p.enviada_em).slice(0, 10))], ['Paciente', p => p.pacientes?.nome], ['Profissional', p => p.profissional_id ? nomeUsuario(p.profissional_id) : ''],
              ['Nota', p => p.nota], ['Classificação', p => classe(p.nota!)], ['Comentário', p => p.comentario], ['Pediu avaliação Google', p => p.pediu_avaliacao],
            ]} />
          </div>
        </div>
        <div className="kpis">
          <Kpi rotulo="NPS do mês" valor={nps == null ? '—' : String(nps)} tom={nps == null ? undefined : nps >= 50 ? 'ok' : nps < 0 ? 'erro' : undefined} sub="de −100 a 100 · acima de 75 é excelente" />
          <Kpi rotulo="Respostas" valor={String(doMes.length)} sub={`${enviadasMes} pesquisa(s) enviada(s)`} />
          <Kpi rotulo="Promotores (9–10)" valor={String(prom)} sub={`${doMes.filter(p => p.pediu_avaliacao).length} clicaram em avaliar no Google`} />
          <Kpi rotulo="Detratores (0–6)" valor={String(detr)} tom={detr ? 'erro' : undefined} />
        </div>
        {porProf.length > 1 && <p className="pequeno">{porProf.map(x => `${x.id ? nomeUsuario(x.id) : '—'}: NPS ${x.nps} (${x.n})`).join(' · ')}</p>}
        {doMes.length === 0 ? <div className="vazio pequeno">Nenhuma resposta neste mês.</div> : (
          <ul className="lista-simples">
            {doMes.map(p => (
              <li key={p.id}>
                <Badge tom={p.nota! >= 9 ? 'ok' : p.nota! >= 7 ? 'neutro' : 'erro'}>{p.nota}</Badge>{' '}
                <b>{p.pacientes?.nome}</b>{p.comentario && <> — “{p.comentario}”</>}{p.respondida_pelo_link && <span className="mudo pequeno"> · pelo link</span>}
                <span className="mudo pequeno"> · {p.profissional_id ? nomeUsuario(p.profissional_id) : ''}</span>
                {equipe && <> <button className="link pequeno" onClick={() => setNota(p)}>editar</button></>}
              </li>
            ))}
          </ul>
        )}
      </div>
      {nota && <RegistrarNota p={nota} onClose={() => setNota(null)} onSalvo={carregar} />}
    </>
  )
}

/* =====================================================================
   ANIVERSARIANTES
   ===================================================================== */
export function AbaAniversarios() {
  const toast = useToast()
  const modelo = useModelos()
  const [lista, setLista] = useState<Aniversario[] | null>(null)
  const [semData, setSemData] = useState(0)

  const carregar = useCallback(async () => {
    const [a, s] = await Promise.all([
      supabase.from('pacientes').select('id, nome, telefone, data_nascimento, aniversario_msg_ano').not('data_nascimento', 'is', null),
      supabase.from('pacientes').select('id', { count: 'exact', head: true }).is('data_nascimento', null),
    ])
    setLista(aniversarios((a.data || []) as Paciente[], 3, 7))
    setSemData(s.count || 0)
    window.dispatchEvent(new Event('relacionamento'))
  }, [])
  useEffect(() => { carregar() }, [carregar])

  async function parabens(a: Aniversario) {
    abrirWhats(a.p.telefone, modelo('Aniversário', 'Feliz aniversário, {paciente}! 🎉 A equipe da Clínica da Dor Medianeira deseja muita saúde!', { paciente: primeiro(a.p.nome) }))
    const { error } = await supabase.from('pacientes').update({ aniversario_msg_ano: Number(a.data.slice(0, 4)) }).eq('id', a.p.id)
    if (error) toast(erroMsg(error), 'erro'); else carregar()
  }

  const grupos: [string, Aniversario[]][] = [
    ['🎂 Hoje', (lista || []).filter(a => a.dias === 0)],
    ['Próximos 7 dias', (lista || []).filter(a => a.dias > 0)],
    ['Passou e ainda não recebeu mensagem', (lista || []).filter(a => a.dias < 0 && !a.enviado)],
  ]
  return (
    <>
      <p className="mudo">Mensagem de parabéns no dia do aniversário. {semData > 0 && <>{semData} paciente(s) ainda sem data de nascimento: preencha no cadastro do paciente ou ao lançar o próximo atendimento.</>}</p>
      {!lista ? <Carregando /> : lista.length === 0 ? <Vazio>Nenhum aniversário nos próximos dias.</Vazio> : grupos.filter(g => g[1].length).map(([titulo, l]) => (
        <div className="painel" key={titulo}>
          <h2>{titulo}</h2>
          <ul className="lista-simples">
            {l.map(a => (
              <li key={a.p.id + a.data} className="linha-acao">
                <span><b>{a.p.nome}</b><span className="mudo pequeno"> · {dataBR(a.data).slice(0, 5)} · faz {a.idade} anos</span></span>
                {a.enviado ? <Badge tom="ok">Parabéns enviado ✓</Badge>
                  : a.dias > 0 ? <span className="mudo pequeno">em {a.dias} dia(s)</span>
                  : a.p.telefone ? <button className="btn btn-ok btn-peq" onClick={() => parabens(a)}>💬 Enviar parabéns</button> : <span className="mudo pequeno">sem telefone</span>}
              </li>
            ))}
          </ul>
        </div>
      ))}
    </>
  )
}

/* =====================================================================
   AGRADECER INDICAÇÕES
   ===================================================================== */
interface Indicacao { paciente_id: string; nome: string; indicado_por: string; origem: string | null; primeira_consulta: string; indicador_id: string | null; indicador_telefone: string | null }

export function AbaIndicacoes() {
  const toast = useToast()
  const modelo = useModelos()
  const [lista, setLista] = useState<Indicacao[] | null>(null)
  const [tels, setTels] = useState<Record<string, string>>({})

  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('indicacoes_para_agradecer')
    if (error) toast(erroMsg(error), 'erro')
    setLista((data as Indicacao[]) || [])
    window.dispatchEvent(new Event('relacionamento'))
  }, [toast])
  useEffect(() => { carregar() }, [carregar])

  async function marcar(i: Indicacao) {
    const { error } = await supabase.from('pacientes').update({ indicacao_agradecida_em: new Date().toISOString() }).eq('id', i.paciente_id)
    if (error) toast(erroMsg(error), 'erro'); else { toast('Marcado como agradecido'); carregar() }
  }
  const texto = (i: Indicacao) => modelo('Agradecimento por indicação',
    'Olá, {paciente}! Aqui é da Clínica da Dor Medianeira. Muito obrigado por indicar {indicado} para o Dr. Israel!',
    { paciente: primeiro(i.indicado_por), indicado: primeiro(i.nome) })

  async function agradecer(i: Indicacao) {
    const tel = i.indicador_telefone || tels[i.paciente_id]
    if (tel) abrirWhats(tel, texto(i))
    else {
      try { await navigator.clipboard.writeText(texto(i)); toast('Mensagem copiada. Cole na conversa com quem indicou.') }
      catch { toast('Não foi possível copiar', 'erro'); return }
    }
    marcar(i)
  }

  return (
    <>
      <p className="mudo">Pacientes que vieram por indicação e já consultaram. Agradeça a quem indicou: é o canal que mais traz pacientes fiéis.</p>
      {!lista ? <Carregando /> : lista.length === 0 ? <Vazio>Nenhuma indicação para agradecer. 🎉</Vazio> : (
        <div className="tabela-wrap">
          <table className="tabela">
            <thead><tr><th>Quem indicou</th><th>Paciente indicado</th><th>1ª consulta</th><th>WhatsApp de quem indicou</th><th></th></tr></thead>
            <tbody>
              {lista.map(i => (
                <tr key={i.paciente_id}>
                  <td><b>{i.indicado_por}</b><div className="mudo pequeno">{i.origem}</div></td>
                  <td>{i.nome}</td>
                  <td>{dataBR(i.primeira_consulta)}</td>
                  <td>{i.indicador_telefone ? <>{fmtTel(i.indicador_telefone)} <span className="mudo pequeno">(cadastro de paciente)</span></>
                    : <input className="input-peq" inputMode="tel" placeholder="Informe se souber" value={tels[i.paciente_id] || ''} onChange={e => setTels({ ...tels, [i.paciente_id]: e.target.value })} />}</td>
                  <td className="acoes">
                    <button className="btn btn-ok btn-peq" onClick={() => agradecer(i)}>{i.indicador_telefone || tels[i.paciente_id] ? '💬 Agradecer' : '📋 Copiar agradecimento'}</button>{' '}
                    <button className="btn btn-sec btn-peq" onClick={() => marcar(i)}>Já agradeci</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  )
}


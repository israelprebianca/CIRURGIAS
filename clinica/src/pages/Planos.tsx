import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { supabase } from '../supabase'
import { BotaoExportar, num } from '../components/Exportar'
import { AbaPlanos } from './Configuracoes'
import { useApp } from '../app-context'
import type { Paciente, Plano, PlanoModelo, PlanoUso } from '../types'
import { PacienteBusca } from '../components/PacienteBusca'
import { Badge, Campo, Carregando, Modal, Vazio, confirmar, lerValor, useToast, valorTexto } from '../components/ui'
import { addDias, brl, dataBR, dataHoraBR, diasAte, erroMsg, FORMAS, hoje, linkWhatsApp, norm } from '../util'

/** Alertas do plano: vencendo, vencido, consultas esgotadas */
export function alertasPlano(p: Plano): { tom: 'erro' | 'aviso' | 'info'; texto: string }[] {
  if (p.status !== 'ativo') return []
  const a: { tom: 'erro' | 'aviso' | 'info'; texto: string }[] = []
  const d = diasAte(p.data_fim)
  if (d < 0) a.push({ tom: 'erro', texto: `Venceu em ${dataBR(p.data_fim)}` })
  else if (d <= 15) a.push({ tom: 'aviso', texto: `Termina em ${d} dia(s)` })
  if (p.qtd_consultas > 0 && p.restantes === 0) a.push({ tom: 'aviso', texto: 'Todas as sessões usadas' })
  else if (p.qtd_consultas > 0 && p.restantes === 1) a.push({ tom: 'info', texto: 'Resta 1 sessão' })
  return a
}

function Progresso({ p }: { p: Plano }) {
  const pctUso = p.qtd_consultas ? Math.min(100, p.usadas / p.qtd_consultas * 100) : 0
  return (
    <div className="progresso" title={`${p.usadas} de ${p.qtd_consultas} consultas/sessões usadas`}>
      <div className="progresso-trilho"><div className="progresso-barra" style={{ width: `${pctUso}%` }} /></div>
      <span className="pequeno"><b>{p.usadas}</b> de {p.qtd_consultas} usadas · {p.restantes} restante(s)</span>
    </div>
  )
}

/* ---------------------------------------------------------------------
   Venda de plano
   --------------------------------------------------------------------- */
function VenderPlano({ onClose, onSalvo }: { onClose: () => void; onSalvo: () => void }) {
  const { profissionais, session, eh } = useApp()
  const toast = useToast()
  const [modelos, setModelos] = useState<PlanoModelo[]>([])
  const [paciente, setPaciente] = useState<Paciente | null>(null)
  const [modeloId, setModeloId] = useState('')
  const [f, setF] = useState({
    nome: '', descricao: '', profissional_id: profissionais.length === 1 ? profissionais[0].id : '',
    data_venda: hoje(), data_inicio: hoje(), data_fim: addDias(hoje(), 90), qtd_consultas: '3',
    valor: '', forma_pagamento: 'pix', parcelas: 1, observacoes: '',
  })
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    supabase.from('planos_modelo').select('*').eq('ativo', true).order('ordem').order('nome')
      .then(({ data }) => setModelos((data as PlanoModelo[]) || []))
  }, [])

  function escolherModelo(m: PlanoModelo | null) {
    setModeloId(m?.id || '')
    if (!m) { setF(x => ({ ...x, nome: '', descricao: '' })); return }
    setF(x => ({
      ...x, nome: m.nome, descricao: m.descricao || '', qtd_consultas: String(m.qtd_consultas),
      data_fim: addDias(x.data_inicio, m.duracao_dias), valor: valorTexto(m.valor),
    }))
  }
  const modelo = modelos.find(m => m.id === modeloId)

  async function salvar() {
    if (!paciente) { toast('Selecione o paciente', 'erro'); return }
    if (!f.nome.trim()) { toast('Escolha um plano padrão ou dê um nome ao plano', 'erro'); return }
    if (!f.profissional_id) { toast('Escolha o profissional responsável', 'erro'); return }
    if (f.data_fim < f.data_inicio) { toast('A data de fim deve ser depois do início', 'erro'); return }
    const qtd = Number(f.qtd_consultas)
    if (!(qtd >= 0)) { toast('Informe quantas consultas/sessões estão incluídas', 'erro'); return }
    const valor = lerValor(f.valor) ?? 0
    if (valor > 0 && !confirmar(`Confirmar venda de "${f.nome}" para ${paciente.nome} por ${brl(valor)}?\nO valor entra no financeiro como atendimento de hoje.`)) return
    setSalvando(true)
    const { error } = await supabase.from('planos').insert({
      paciente_id: paciente.id, modelo_id: modeloId || null, nome: f.nome.trim(), descricao: f.descricao.trim() || null,
      profissional_id: f.profissional_id, data_venda: f.data_venda, data_inicio: f.data_inicio, data_fim: f.data_fim,
      qtd_consultas: qtd, valor, forma_pagamento: valor > 0 ? f.forma_pagamento : null,
      parcelas: f.forma_pagamento === 'credito' ? f.parcelas : 1, observacoes: f.observacoes.trim() || null,
      vendido_por: session!.user.id,
    })
    setSalvando(false)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast('Plano registrado!')
    onSalvo(); onClose()
  }

  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  return (
    <Modal titulo="Vender plano de acompanhamento" onClose={onClose} largo
      rodape={<button className="btn" disabled={salvando} onClick={salvar}>Registrar venda {lerValor(f.valor) ? `· ${brl(lerValor(f.valor))}` : ''}</button>}>
      <div className="secao-titulo">1. Paciente</div>
      <PacienteBusca valor={paciente} onChange={setPaciente} autoFocus />

      <div className="secao-titulo">2. Plano</div>
      <div className="chips">
        {modelos.map(m => (
          <button type="button" key={m.id} className={`chip ${modeloId === m.id ? 'chip-on' : ''}`} onClick={() => escolherModelo(m)}>
            {m.nome}<span className="chip-sub"> · {m.qtd_consultas} sessões</span>
          </button>
        ))}
        <button type="button" className={`chip ${!modeloId && f.nome ? 'chip-on' : ''}`} onClick={() => { escolherModelo(null); setF(x => ({ ...x, nome: 'Plano personalizado' })) }}>
          Personalizado
        </button>
      </div>
      {modelos.length === 0 && eh('gestor') && <p className="mudo pequeno">Cadastre planos padrão em Configurações → Planos padrão.</p>}
      {modelo?.descricao && <p className="mudo pequeno">{modelo.descricao}</p>}

      <div className="grade-3">
        <Campo rotulo="Nome do plano"><input value={f.nome} onChange={set('nome')} /></Campo>
        <Campo rotulo="Consultas/sessões incluídas"><input type="number" min={0} value={f.qtd_consultas} onChange={set('qtd_consultas')} /></Campo>
        <Campo rotulo="Data da venda"><input type="date" value={f.data_venda} max={hoje()} onChange={set('data_venda')} /></Campo>
        <Campo rotulo="Início"><input type="date" value={f.data_inicio} onChange={e => {
          const ini = e.target.value
          setF(x => ({ ...x, data_inicio: ini, data_fim: modelo && ini ? addDias(ini, modelo.duracao_dias) : x.data_fim }))
        }} /></Campo>
        <Campo rotulo="Fim"><input type="date" value={f.data_fim} min={f.data_inicio} onChange={set('data_fim')} /></Campo>
        <Campo rotulo="O que inclui"><input value={f.descricao} onChange={set('descricao')} /></Campo>
      </div>

      <div className="secao-titulo">3. Profissional responsável</div>
      <div className="chips">
        {profissionais.map(p => (
          <button type="button" key={p.id} className={`chip ${f.profissional_id === p.id ? 'chip-on' : ''}`} onClick={() => setF({ ...f, profissional_id: p.id })}>{p.nome}</button>
        ))}
      </div>

      <div className="secao-titulo">4. Pagamento</div>
      <div className="grade-3">
        <Campo rotulo="Valor (R$)"><input inputMode="decimal" value={f.valor} placeholder="0,00" onChange={set('valor')} /></Campo>
        <Campo rotulo="Forma de pagamento">
          <select value={f.forma_pagamento} onChange={set('forma_pagamento')}>
            {['pix', 'dinheiro', 'debito', 'credito', 'transferencia', 'boleto', 'cortesia'].map(k => <option key={k} value={k}>{FORMAS[k]}</option>)}
          </select>
        </Campo>
        {f.forma_pagamento === 'credito' && (
          <Campo rotulo="Parcelas">
            <select value={f.parcelas} onChange={e => setF({ ...f, parcelas: Number(e.target.value) })}>
              {Array.from({ length: 12 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{n}x</option>)}
            </select>
          </Campo>
        )}
      </div>
      <Campo rotulo="Observações" largo><input value={f.observacoes} onChange={set('observacoes')} /></Campo>
    </Modal>
  )
}

/* ---------------------------------------------------------------------
   Detalhe do plano: consultas usadas, prorrogar, concluir, cancelar
   --------------------------------------------------------------------- */
function DetalhePlano({ plano, onClose, onMudou }: { plano: Plano; onClose: () => void; onMudou: () => void }) {
  const { nomeUsuario, eh, cad } = useApp()
  const toast = useToast()
  const equipe = eh('gestor', 'financeiro', 'secretaria')
  const [p, setP] = useState(plano)
  const [usos, setUsos] = useState<PlanoUso[]>([])
  const [novoUso, setNovoUso] = useState({ data: hoje(), observacao: '' })
  const [edit, setEdit] = useState({ data_fim: plano.data_fim, qtd_consultas: String(plano.qtd_consultas), observacoes: plano.observacoes || '' })

  const carregar = useCallback(async () => {
    const [r, u] = await Promise.all([
      supabase.from('planos_resumo').select('*, pacientes(nome, telefone)').eq('id', plano.id).single(),
      supabase.from('plano_usos').select('*').eq('plano_id', plano.id).order('data'),
    ])
    if (r.data) setP(r.data as Plano)
    setUsos((u.data as PlanoUso[]) || [])
  }, [plano.id])
  useEffect(() => { carregar() }, [carregar])

  async function registrarUso() {
    if (p.restantes === 0 && !confirmar('Todas as consultas/sessões do plano já foram usadas. Registrar mesmo assim?')) return
    const { error } = await supabase.from('plano_usos').insert({ plano_id: p.id, data: novoUso.data, observacao: novoUso.observacao.trim() || null })
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast('Uso registrado no plano')
    setNovoUso({ data: hoje(), observacao: '' })
    carregar(); onMudou()
  }
  async function removerUso(u: PlanoUso) {
    if (!confirmar(`Remover a consulta de ${dataBR(u.data)} do plano?`)) return
    const { error } = await supabase.from('plano_usos').delete().eq('id', u.id)
    if (error) { toast(erroMsg(error), 'erro'); return }
    carregar(); onMudou()
  }
  async function salvar(campos: Partial<Plano>, msg: string) {
    const { error } = await supabase.from('planos').update(campos).eq('id', p.id)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast(msg); carregar(); onMudou()
  }

  function mensagemRenovacao() {
    const nome = p.pacientes?.nome.split(' ')[0] || ''
    const texto = `Olá, ${nome}! Tudo bem? Seu ${p.nome} na ${cad.config?.nome_clinica || 'clínica'} ${diasAte(p.data_fim) < 0 ? 'terminou' : 'termina em ' + dataBR(p.data_fim)}` +
      `${p.restantes > 0 ? ` e você ainda tem ${p.restantes} consulta(s) para usar` : ''}. ` +
      `Quer que eu já agende seu próximo retorno e te passe as condições para renovar o acompanhamento?`
    window.open(linkWhatsApp(p.pacientes?.telefone, texto), '_blank')
  }

  const sujo = edit.data_fim !== p.data_fim || edit.qtd_consultas !== String(p.qtd_consultas) || edit.observacoes !== (p.observacoes || '')

  return (
    <Modal titulo={`${p.nome} — ${p.pacientes?.nome || ''}`} onClose={onClose} largo
      rodape={equipe ? <>
        {p.status === 'ativo' && <button className="btn btn-sec" onClick={() => confirmar('Cancelar este plano? (o lançamento financeiro da venda não é alterado)') && salvar({ status: 'cancelado' }, 'Plano cancelado')}>Cancelar plano</button>}
        {p.status !== 'ativo' && <button className="btn btn-sec" onClick={() => salvar({ status: 'ativo' }, 'Plano reativado')}>Reativar</button>}
        {p.status === 'ativo' && <button className="btn btn-sec" onClick={() => salvar({ status: 'concluido' }, 'Plano concluído')}>Concluir plano</button>}
        {p.pacientes?.telefone && <button className="btn btn-ok" onClick={mensagemRenovacao}>💬 Mensagem de renovação</button>}
      </> : undefined}>
      <div className="etapa-atual">
        <Badge tom={p.status === 'ativo' ? 'ok' : p.status === 'cancelado' ? 'erro' : 'neutro'}>{{ ativo: 'Ativo', concluido: 'Concluído', cancelado: 'Cancelado' }[p.status]}</Badge>
        {alertasPlano(p).map((a, i) => <Badge key={i} tom={a.tom}>{a.texto}</Badge>)}
      </div>
      <div className="detalhes">
        <div><span className="mudo">Período</span> {dataBR(p.data_inicio)} a {dataBR(p.data_fim)}</div>
        <div><span className="mudo">Profissional</span> {nomeUsuario(p.profissional_id)}</div>
        <div><span className="mudo">Venda</span> {dataBR(p.data_venda)} por {nomeUsuario(p.vendido_por)}</div>
        <div><span className="mudo">Valor</span> {brl(Number(p.valor))}{p.forma_pagamento && ` · ${FORMAS[p.forma_pagamento]}`}{p.parcelas > 1 && ` ${p.parcelas}x`}</div>
        {p.descricao && <div className="campo-largo"><span className="mudo">Inclui</span> {p.descricao}</div>}
      </div>
      <Progresso p={p} />

      <div className="secao-titulo">Consultas/sessões usadas</div>
      {usos.length === 0 ? <div className="mudo pequeno">Nenhum uso registrado ainda.</div> : (
        <ul className="lista-simples">
          {usos.map((u, i) => (
            <li key={u.id}>
              <b>{i + 1}ª</b> · {dataBR(u.data)} {u.atendimento_id ? <Badge tom="info">lançada em Atendimentos</Badge> : <span className="mudo pequeno">registrada por {nomeUsuario(u.registrado_por)} · {dataHoraBR(u.created_at)}</span>}
              {u.observacao && <span className="mudo"> · {u.observacao}</span>}
              {equipe && !u.atendimento_id && <button className="btn-icone" aria-label="Remover consulta" onClick={() => removerUso(u)}>🗑</button>}
            </li>
          ))}
        </ul>
      )}
      {equipe && p.status === 'ativo' && (
        <div className="caixa-destaque">
          <div className="grade-3">
            <Campo rotulo="Data"><input type="date" value={novoUso.data} max={hoje()} onChange={e => setNovoUso({ ...novoUso, data: e.target.value })} /></Campo>
            <Campo rotulo="Observação"><input value={novoUso.observacao} onChange={e => setNovoUso({ ...novoUso, observacao: e.target.value })} /></Campo>
            <div className="campo" style={{ justifyContent: 'flex-end' }}><button className="btn" onClick={registrarUso}>+ Registrar uso</button></div>
          </div>
          <p className="mudo pequeno">Dica: ao lançar o atendimento e escolher o plano em "Particular ou convênio", a consulta é registrada aqui automaticamente.</p>
        </div>
      )}

      {equipe && (
        <>
          <div className="secao-titulo">Ajustes</div>
          <div className="grade-3">
            <Campo rotulo="Fim do plano"><input type="date" value={edit.data_fim} min={p.data_inicio} onChange={e => setEdit({ ...edit, data_fim: e.target.value })} /></Campo>
            <Campo rotulo="Consultas/sessões incluídas"><input type="number" min={0} value={edit.qtd_consultas} onChange={e => setEdit({ ...edit, qtd_consultas: e.target.value })} /></Campo>
            <Campo rotulo="Observações"><input value={edit.observacoes} onChange={e => setEdit({ ...edit, observacoes: e.target.value })} /></Campo>
          </div>
          {sujo && <button className="btn btn-sec" onClick={() => salvar({ data_fim: edit.data_fim, qtd_consultas: Number(edit.qtd_consultas), observacoes: edit.observacoes.trim() || null }, 'Plano atualizado')}>Salvar ajustes</button>}
        </>
      )}
    </Modal>
  )
}

/* ---------------------------------------------------------------------
   Lista de planos
   --------------------------------------------------------------------- */
type Filtro = 'ativos' | 'atencao' | 'encerrados'

export function Planos() {
  const { eh, nomeUsuario } = useApp()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const [filtro, setFiltro] = useState<Filtro>('ativos')
  const [busca, setBusca] = useState('')
  const [lista, setLista] = useState<Plano[] | null>(null)
  const [vender, setVender] = useState(false)
  const [aberto, setAberto] = useState<Plano | null>(null)
  const podeVender = eh('gestor', 'financeiro', 'secretaria')
  const [modelos, setModelos] = useState(false)

  const carregar = useCallback(async () => {
    let q = supabase.from('planos_resumo').select('*, pacientes(nome, telefone)').order('data_fim')
    q = filtro === 'encerrados' ? q.neq('status', 'ativo').gte('data_fim', addDias(hoje(), -365)) : q.eq('status', 'ativo')
    const { data, error } = await q.limit(1000)
    if (error) toast(erroMsg(error), 'erro')
    setLista((data as Plano[]) || [])
  }, [filtro, toast])
  useEffect(() => { carregar() }, [carregar])

  useEffect(() => {
    const id = params.get('id')
    if (id) supabase.from('planos_resumo').select('*, pacientes(nome, telefone)').eq('id', id).maybeSingle().then(({ data }) => data && setAberto(data as Plano))
  }, [params])

  const t = norm(busca.trim())
  const filtrada = useMemo(() => (lista || []).filter(p =>
    (!t || norm(p.pacientes?.nome || '').includes(t) || norm(p.nome).includes(t)) &&
    (filtro !== 'atencao' || alertasPlano(p).length > 0)), [lista, t, filtro])

  return (
    <div>
      <div className="pagina-cab">
        <div>
          <h1>Planos de acompanhamento</h1>
          <p className="mudo">Planos de consultas ou de procedimentos (ex.: PRP): venda, período e sessões incluídas.</p>
        </div>
        <div className="linha-botoes">
          <input className="busca-curta" placeholder="Buscar paciente ou plano…" value={busca} onChange={e => setBusca(e.target.value)} />
          <BotaoExportar nome={`planos-${filtro}`} linhas={filtrada} colunas={[
            ['Paciente', p => p.pacientes?.nome], ['Telefone', p => p.pacientes?.telefone], ['Plano', p => p.nome],
            ['Profissional', p => nomeUsuario(p.profissional_id)], ['Venda', p => dataBR(p.data_venda)], ['Início', p => dataBR(p.data_inicio)],
            ['Fim', p => dataBR(p.data_fim)], ['Sessões incluídas', p => p.qtd_consultas], ['Usadas', p => p.usadas], ['Restantes', p => p.restantes],
            ['Valor (R$)', p => num(p.valor)], ['Pagamento', p => p.forma_pagamento ? FORMAS[p.forma_pagamento] : ''], ['Parcelas', p => p.parcelas],
            ['Status', p => p.status], ['Vendido por', p => nomeUsuario(p.vendido_por)], ['Observações', p => p.observacoes],
          ]} />
          {eh('gestor') && <button className="btn btn-sec" onClick={() => setModelos(true)}>⚙ Planos padrão</button>}
          {podeVender && <button className="btn" onClick={() => setVender(true)}>+ Vender plano</button>}
        </div>
      </div>
      <div className="abas">
        {([['ativos', 'Ativos'], ['atencao', 'Precisam de atenção'], ['encerrados', 'Concluídos / cancelados']] as [Filtro, string][]).map(([k, r]) => (
          <button key={k} className={`aba ${filtro === k ? 'aba-on' : ''}`} onClick={() => setFiltro(k)}>{r}</button>
        ))}
      </div>
      {!lista ? <Carregando /> : filtrada.length === 0 ? <Vazio>{filtro === 'atencao' ? 'Nenhum plano terminando ou com consultas esgotadas.' : 'Nenhum plano aqui.'}</Vazio> : (
        <div className="cartoes">
          {filtrada.map(p => (
            <button key={p.id} className="cartao cartao-clicavel" onClick={() => setAberto(p)}>
              <div className="cartao-topo"><strong>{p.pacientes?.nome}</strong><span className="mudo pequeno">{p.nome}</span></div>
              <span className="mudo pequeno">{dataBR(p.data_inicio)} a {dataBR(p.data_fim)} · {nomeUsuario(p.profissional_id)}</span>
              <Progresso p={p} />
              <div className="linha-botoes">{alertasPlano(p).map((a, i) => <Badge key={i} tom={a.tom}>{a.texto}</Badge>)}</div>
            </button>
          ))}
        </div>
      )}
      {modelos && (
        <Modal titulo="Planos padrão" largo onClose={() => setModelos(false)}>
          <AbaPlanos />
        </Modal>
      )}
      {vender && <VenderPlano onClose={() => setVender(false)} onSalvo={carregar} />}
      {aberto && <DetalhePlano plano={aberto} onMudou={carregar} onClose={() => { setAberto(null); if (params.get('id')) setParams({}) }} />}
    </div>
  )
}

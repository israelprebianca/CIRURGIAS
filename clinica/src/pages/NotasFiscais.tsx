import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { BotaoExportar, num } from '../components/Exportar'
import { useApp } from '../app-context'
import type { NotaFiscal, StatusNF } from '../types'
import { Anexos } from '../components/Anexos'
import { Badge, Campo, Carregando, Modal, confirmar, lerValor, useToast, valorTexto } from '../components/ui'
import { addDias, brl, dataBR, dataHoraBR, diasDesde, erroMsg, hoje, linkWhatsApp, soDigitos } from '../util'

export const ETAPAS_NF: { id: StatusNF; rotulo: string; acao: string }[] = [
  { id: 'solicitada_paciente', rotulo: 'Solicitada pelo paciente', acao: 'Pedir à contabilidade' },
  { id: 'solicitada_contabilidade', rotulo: 'Solicitada à contabilidade', acao: 'Recebi da contabilidade' },
  { id: 'recebida_contabilidade', rotulo: 'Recebida da contabilidade', acao: 'Enviei ao paciente' },
  { id: 'enviada_paciente', rotulo: 'Enviada ao paciente', acao: '' },
]

export function FormNF({ nf, onClose, onSalvo }: { nf: NotaFiscal | null; onClose: () => void; onSalvo: () => void }) {
  const toast = useToast()
  const { eh, nomeUsuario } = useApp()
  const [f, setF] = useState({
    paciente_nome: nf?.paciente_nome || '', cpf_cnpj: nf?.cpf_cnpj || '', email: nf?.email || '',
    telefone: nf?.telefone || '', valor: valorTexto(nf?.valor), data_atendimento: nf?.data_atendimento || hoje(),
    descricao_servico: nf?.descricao_servico || 'Consulta médica', numero_nf: nf?.numero_nf || '',
    observacoes: nf?.observacoes || '', status: nf?.status || 'solicitada_paciente' as StatusNF,
  })
  const [salvando, setSalvando] = useState(false)
  const [id, setId] = useState(nf?.id || '')
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  async function salvar() {
    if (!f.paciente_nome.trim()) { toast('Informe o nome do paciente', 'erro'); return }
    setSalvando(true)
    const reg = {
      ...f, paciente_nome: f.paciente_nome.trim(), cpf_cnpj: soDigitos(f.cpf_cnpj) || null, email: f.email.trim() || null,
      telefone: soDigitos(f.telefone) || null, valor: lerValor(f.valor), data_atendimento: f.data_atendimento || null,
      numero_nf: f.numero_nf.trim() || null, observacoes: f.observacoes.trim() || null,
    }
    const r = id
      ? await supabase.from('notas_fiscais').update(reg).eq('id', id).select().single()
      : await supabase.from('notas_fiscais').insert(reg).select().single()
    setSalvando(false)
    if (r.error) { toast(erroMsg(r.error), 'erro'); return }
    toast('Nota fiscal salva')
    onSalvo()
    if (!id) { setId(r.data.id); return } // permanece aberta para anexar o PDF
    onClose()
  }

  async function excluir() {
    if (!confirmar('Excluir esta solicitação de nota fiscal?')) return
    const { error } = await supabase.from('notas_fiscais').delete().eq('id', id)
    if (error) { toast(erroMsg(error), 'erro'); return }
    onSalvo(); onClose()
  }

  return (
    <Modal titulo={id ? 'Nota fiscal' : 'Nova solicitação de nota fiscal'} onClose={onClose} largo
      rodape={<>
        {id && eh('gestor') && <button className="btn btn-sec" onClick={excluir}>Excluir</button>}
        <button className="btn" disabled={salvando} onClick={salvar}>{id ? 'Salvar' : 'Salvar e anexar PDF'}</button>
      </>}>
      <div className="grade-2">
        <Campo rotulo="Paciente / tomador *"><input autoFocus value={f.paciente_nome} onChange={set('paciente_nome')} /></Campo>
        <Campo rotulo="CPF / CNPJ"><input inputMode="numeric" value={f.cpf_cnpj} onChange={set('cpf_cnpj')} /></Campo>
        <Campo rotulo="Telefone / WhatsApp"><input inputMode="tel" value={f.telefone} onChange={set('telefone')} /></Campo>
        <Campo rotulo="E-mail"><input type="email" value={f.email} onChange={set('email')} /></Campo>
        <Campo rotulo="Valor (R$)"><input inputMode="decimal" value={f.valor} onChange={set('valor')} /></Campo>
        <Campo rotulo="Data do atendimento"><input type="date" value={f.data_atendimento} onChange={set('data_atendimento')} /></Campo>
        <Campo rotulo="Descrição do serviço"><input value={f.descricao_servico} onChange={set('descricao_servico')} /></Campo>
        <Campo rotulo="Nº da nota"><input value={f.numero_nf} onChange={set('numero_nf')} /></Campo>
        <Campo rotulo="Etapa">
          <select value={f.status} onChange={set('status')}>
            {ETAPAS_NF.map(e => <option key={e.id} value={e.id}>{e.rotulo}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Observações"><input value={f.observacoes} onChange={set('observacoes')} /></Campo>
      </div>
      {nf && (
        <div className="linha-tempo">
          <span>Pedida: {dataHoraBR(nf.solicitada_em)} ({nomeUsuario(nf.criado_por)})</span>
          {nf.contabilidade_em && <span>Contabilidade: {dataHoraBR(nf.contabilidade_em)}</span>}
          {nf.recebida_em && <span>Recebida: {dataHoraBR(nf.recebida_em)}</span>}
          {nf.enviada_em && <span>Enviada: {dataHoraBR(nf.enviada_em)}</span>}
        </div>
      )}
      {id ? <Anexos entidade="nota_fiscal" entidadeId={id} titulo="PDF da nota" camera={false} />
        : <p className="mudo">Depois de salvar você poderá anexar o PDF da nota.</p>}
    </Modal>
  )
}

export function NotasFiscais() {
  const { cad } = useApp()
  const toast = useToast()
  const [lista, setLista] = useState<NotaFiscal[] | null>(null)
  const [busca, setBusca] = useState('')
  const [editar, setEditar] = useState<NotaFiscal | null | 'nova'>(null)
  const alerta = cad.config?.nf_alerta_dias ?? 3

  const carregar = useCallback(async () => {
    // concluídas: apenas últimos 30 dias no quadro
    const { data, error } = await supabase.from('notas_fiscais').select('*')
      .or(`status.neq.enviada_paciente,enviada_em.gte.${addDias(hoje(), -30)}`)
      .order('status_em')
    if (error) toast(erroMsg(error), 'erro')
    setLista((data as NotaFiscal[]) || [])
  }, [toast])

  useEffect(() => { carregar() }, [carregar])

  async function avancar(nf: NotaFiscal) {
    const i = ETAPAS_NF.findIndex(e => e.id === nf.status)
    const prox = ETAPAS_NF[i + 1]
    if (!prox) return
    const { error } = await supabase.from('notas_fiscais').update({ status: prox.id }).eq('id', nf.id)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast(`Movida para "${prox.rotulo}"`)
    if (prox.id === 'enviada_paciente' && nf.telefone) {
      window.open(linkWhatsApp(nf.telefone, `Olá, ${nf.paciente_nome}! Segue sua nota fiscal referente ao atendimento na ${cad.config?.nome_clinica || 'clínica'}.`), '_blank')
    }
    carregar()
  }

  const t = busca.trim().toLowerCase()
  const filtrada = (lista || []).filter(n => !t || n.paciente_nome.toLowerCase().includes(t) || (n.numero_nf || '').includes(t))

  return (
    <div>
      <div className="pagina-cab">
        <h1>Notas fiscais</h1>
        <div className="linha-botoes">
          <input className="busca-curta" placeholder="Buscar paciente ou nº…" value={busca} onChange={e => setBusca(e.target.value)} />
          <BotaoExportar nome="notas-fiscais" linhas={filtrada} colunas={[
            ['Paciente', n => n.paciente_nome], ['CPF/CNPJ', n => n.cpf_cnpj], ['E-mail', n => n.email], ['Telefone', n => n.telefone],
            ['Valor (R$)', n => num(n.valor)], ['Data do atendimento', n => dataBR(n.data_atendimento)], ['Serviço', n => n.descricao_servico],
            ['Nº NF', n => n.numero_nf], ['Etapa', n => ETAPAS_NF.find(e => e.id === n.status)?.rotulo],
            ['Solicitada pelo paciente', n => dataBR(n.solicitada_em)], ['Pedida à contabilidade', n => dataBR(n.contabilidade_em)],
            ['Recebida', n => dataBR(n.recebida_em)], ['Enviada ao paciente', n => dataBR(n.enviada_em)], ['Observações', n => n.observacoes],
          ]} />
          <button className="btn" onClick={() => setEditar('nova')}>+ Nova solicitação</button>
        </div>
      </div>
      {!lista ? <Carregando /> : (
        <div className="kanban">
          {ETAPAS_NF.map(etapa => {
            const itens = filtrada.filter(n => n.status === etapa.id)
            return (
              <section key={etapa.id} className="kanban-col">
                <header><span>{etapa.rotulo}</span><span className="kanban-num">{itens.length}</span></header>
                {itens.map(n => {
                  const parada = etapa.id !== 'enviada_paciente' && diasDesde(n.status_em) >= alerta
                  return (
                    <div key={n.id} className={`cartao ${parada ? 'cartao-alerta' : ''}`}>
                      <button className="cartao-corpo" onClick={() => setEditar(n)}>
                        <strong>{n.paciente_nome}</strong>
                        <span className="mudo">{n.valor != null ? brl(Number(n.valor)) : 'valor não informado'} · atend. {dataBR(n.data_atendimento)}</span>
                        {parada && <Badge tom="aviso">Parada há {diasDesde(n.status_em)} dias</Badge>}
                        {n.numero_nf && <span className="mudo">NF nº {n.numero_nf}</span>}
                      </button>
                      {etapa.acao && <button className="btn btn-sec btn-peq btn-bloco" onClick={() => avancar(n)}>{etapa.acao} →</button>}
                    </div>
                  )
                })}
              </section>
            )
          })}
        </div>
      )}
      {editar && <FormNF nf={editar === 'nova' ? null : editar} onClose={() => setEditar(null)} onSalvo={carregar} />}
    </div>
  )
}

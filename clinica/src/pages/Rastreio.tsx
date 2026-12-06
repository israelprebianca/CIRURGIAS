import { useCallback, useEffect, useMemo, useState } from 'react'
import { supabase } from '../supabase'
import { BotaoExportar } from '../components/Exportar'
import { useApp } from '../app-context'
import type { ContatoRastreio, Mensagem, MotivoRastreio, RastreioItem, ResultadoContato } from '../types'
import { Badge, Campo, Carregando, Modal, Vazio, useToast } from '../components/ui'
import { Kpi } from '../components/Graficos'
import { useSearchParams } from 'react-router-dom'
import { AbaAniversarios, AbaIndicacoes, AbaNps, AbaOrcamentos, contarRelacionamento } from './Relacionamento'
import { addDias, CATEGORIAS, dataBR, dataHoraBR, erroMsg, fmtTel, hoje, linkWhatsApp, norm, pct } from '../util'

export const MOTIVOS: Record<MotivoRastreio, { rotulo: string; tom: 'aviso' | 'info' | 'erro'; msg: string }> = {
  sem_retorno: { rotulo: 'Sem retorno', tom: 'aviso', msg: 'Rastreio: sem retorno' },
  pos_procedimento: { rotulo: 'Pós-procedimento', tom: 'info', msg: 'Rastreio: pós-procedimento' },
  plano_encerrado: { rotulo: 'Plano encerrado', tom: 'erro', msg: 'Rastreio: plano encerrado' },
  lead_sem_agendamento: { rotulo: 'Contato sem agendar', tom: 'info', msg: 'Rastreio: lead sem agendamento' },
}

export const RESULTADOS: Record<ResultadoContato, string> = {
  agendou: '✅ Agendou',
  sem_resposta: '⏳ Sem resposta',
  retornar_depois: '📅 Pediu para falar depois',
  nao_quer: '🚫 Não quer retornar',
  numero_errado: '☎️ Número errado',
  outro: 'Outro',
}

const TEXTO_PADRAO: Record<MotivoRastreio, string> = {
  sem_retorno: 'Olá, {paciente}! Aqui é da Clínica da Dor Medianeira. O Dr. Israel pediu para saber como você está desde a sua última consulta. Posso verificar um horário de reavaliação para você?',
  pos_procedimento: 'Olá, {paciente}! Aqui é da Clínica da Dor Medianeira. Já faz algumas semanas do seu procedimento: como está a dor? Posso agendar sua reavaliação com o Dr. Israel?',
  lead_sem_agendamento: 'Olá, {paciente}! Aqui é da Clínica da Dor Medianeira. Você entrou em contato com a gente há alguns dias. Se ainda estiver com dor, posso ver um horário com o Dr. Israel para você?',
  plano_encerrado: 'Olá, {paciente}! Aqui é da Clínica da Dor Medianeira. Seu plano de acompanhamento terminou. Quer que eu te passe as opções para renovar e já reserve seu próximo horário?',
}

function RegistrarContato({ item, canalInicial, onClose, onSalvo }: {
  item: RastreioItem; canalInicial: ContatoRastreio['canal']; onClose: () => void; onSalvo: () => void
}) {
  const { nomeUsuario } = useApp()
  const toast = useToast()
  const [historico, setHistorico] = useState<ContatoRastreio[] | null>(null)
  const [f, setF] = useState({ canal: canalInicial, resultado: '' as ResultadoContato | '', retornar_em: addDias(hoje(), 15), observacao: '' })
  const [salvando, setSalvando] = useState(false)

  useEffect(() => {
    supabase.from('contatos_rastreio').select('*').eq('paciente_id', item.paciente_id).order('created_at', { ascending: false }).limit(20)
      .then(({ data }) => setHistorico((data as ContatoRastreio[]) || []))
  }, [item.paciente_id])

  async function salvar() {
    if (!f.resultado) { toast('Escolha o resultado do contato', 'erro'); return }
    setSalvando(true)
    const { error } = await supabase.from('contatos_rastreio').insert({
      paciente_id: item.paciente_id, motivo: item.motivo, canal: f.canal, resultado: f.resultado,
      retornar_em: f.resultado === 'retornar_depois' ? f.retornar_em : null, observacao: f.observacao.trim() || null,
    })
    setSalvando(false)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast(f.resultado === 'agendou' ? 'Ótimo! Paciente saiu da lista.' : 'Contato registrado')
    onSalvo(); onClose()
  }

  return (
    <Modal titulo={`Contato — ${item.nome}`} onClose={onClose} largo
      rodape={<button className="btn" disabled={salvando} onClick={salvar}>Registrar contato</button>}>
      <div className="detalhes">
        <div><span className="mudo">Telefone</span> {fmtTel(item.telefone) || '—'}</div>
        {item.ultima_data
          ? <div><span className="mudo">Última consulta</span> {dataBR(item.ultima_data)}{item.dias != null && ` (há ${item.dias} dias)`}</div>
          : <div><span className="mudo">Primeiro contato</span> {dataBR(item.cadastrado_em)}{item.origem && ` via ${item.origem}`}</div>}
        <div><span className="mudo">Motivo</span> <Badge tom={MOTIVOS[item.motivo].tom}>{MOTIVOS[item.motivo].rotulo}</Badge></div>
        {item.ultimo_procedimento && <div><span className="mudo">Último atendimento</span> {item.ultimo_procedimento}</div>}
      </div>
      <div className="secao-titulo">Como foi o contato?</div>
      <div className="chips">
        {([['whatsapp', '💬 WhatsApp'], ['ligacao', '📞 Ligação'], ['outro', 'Outro']] as const).map(([k, r]) => (
          <button type="button" key={k} className={`chip ${f.canal === k ? 'chip-on' : ''}`} onClick={() => setF({ ...f, canal: k })}>{r}</button>
        ))}
      </div>
      <div className="secao-titulo">Resultado</div>
      <div className="chips">
        {(Object.keys(RESULTADOS) as ResultadoContato[]).map(k => (
          <button type="button" key={k} className={`chip ${f.resultado === k ? 'chip-on' : ''}`} onClick={() => setF({ ...f, resultado: k })}>{RESULTADOS[k]}</button>
        ))}
      </div>
      <p className="mudo pequeno">
        {f.resultado === 'agendou' && 'Sai da lista. Se não vier consultar em 30 dias, volta para a lista.'}
        {f.resultado === 'sem_resposta' && 'Volta para a lista em alguns dias para nova tentativa.'}
        {f.resultado === 'retornar_depois' && 'Volta para a lista na data escolhida.'}
        {(f.resultado === 'nao_quer' || f.resultado === 'numero_errado') && 'Sai da lista. Só volta se o paciente consultar de novo e depois parar de vir.'}
      </p>
      <div className="grade-2">
        {f.resultado === 'retornar_depois' && (
          <Campo rotulo="Falar de novo em"><input type="date" min={hoje()} value={f.retornar_em} onChange={e => setF({ ...f, retornar_em: e.target.value })} /></Campo>
        )}
        <Campo rotulo="Observação" largo={f.resultado !== 'retornar_depois'}>
          <input value={f.observacao} placeholder="Ex.: agendou para 15/01; está viajando; dor melhorou" onChange={e => setF({ ...f, observacao: e.target.value })} />
        </Campo>
      </div>
      <div className="secao-titulo">Histórico de contatos</div>
      {!historico ? <Carregando /> : historico.length === 0 ? <div className="mudo pequeno">Nenhum contato registrado ainda.</div> : (
        <ul className="lista-simples">
          {historico.map(c => (
            <li key={c.id}>{dataHoraBR(c.created_at)} · {RESULTADOS[c.resultado]} · {c.canal === 'ligacao' ? 'ligação' : c.canal}
              <span className="mudo"> · {nomeUsuario(c.usuario_id)}{c.retornar_em && ` · falar em ${dataBR(c.retornar_em)}`}{c.observacao && ` · ${c.observacao}`}</span></li>
          ))}
        </ul>
      )}
    </Modal>
  )
}

type Faixa = '' | 'ate90' | '90a180' | 'mais180'

function AbaRetorno() {
  const { cad, nomeUsuario, profissionais, eh } = useApp()
  const toast = useToast()
  const [lista, setLista] = useState<RastreioItem[] | null>(null)
  const [resumo, setResumo] = useState<{ contatos: number; pacientes_contatados: number; agendaram: number; retornaram: number } | null>(null)
  const [mensagens, setMensagens] = useState<Mensagem[]>([])
  const [motivo, setMotivo] = useState<MotivoRastreio | ''>('')
  const [faixa, setFaixa] = useState<Faixa>('')
  const [umaVez, setUmaVez] = useState(false)
  const [prof, setProf] = useState('')
  const [busca, setBusca] = useState('')
  const [contato, setContato] = useState<{ item: RastreioItem; canal: ContatoRastreio['canal'] } | null>(null)

  const carregar = useCallback(async () => {
    const [l, r, m] = await Promise.all([
      supabase.rpc('rastreio_pacientes'),
      supabase.rpc('rastreio_resumo'),
      supabase.from('mensagens').select('*').eq('categoria', 'Rastreio').eq('ativo', true),
    ])
    if (l.error) toast(erroMsg(l.error), 'erro')
    setLista((l.data as RastreioItem[]) || [])
    setResumo(((r.data as typeof resumo[]) || [])[0] || null)
    setMensagens((m.data as Mensagem[]) || [])
  }, [toast])
  useEffect(() => { carregar() }, [carregar])

  const t = norm(busca.trim())
  const filtrada = useMemo(() => (lista || []).filter(i => {
    if (motivo && i.motivo !== motivo) return false
    if (umaVez && i.visitas !== 1) return false
    if (prof && i.profissional_id !== prof) return false
    if (t && !norm(i.nome).includes(t)) return false
    const d = i.dias ?? 0
    if (faixa === 'ate90' && d > 90) return false
    if (faixa === '90a180' && (d <= 90 || d > 180)) return false
    if (faixa === 'mais180' && d <= 180) return false
    return true
  }), [lista, motivo, umaVez, prof, t, faixa])

  const conta = (m: MotivoRastreio) => (lista || []).filter(i => i.motivo === m).length

  function whatsapp(item: RastreioItem) {
    const modelo = mensagens.find(m => m.titulo === MOTIVOS[item.motivo].msg)
    const texto = (modelo?.texto || TEXTO_PADRAO[item.motivo]).replace(/\{paciente\}/g, item.nome.split(' ')[0])
    window.open(linkWhatsApp(item.telefone, texto), '_blank')
    if (modelo) supabase.rpc('registrar_uso_mensagem', { mensagem: modelo.id }).then(() => {})
    setContato({ item, canal: 'whatsapp' })
  }

  const taxa = resumo && resumo.pacientes_contatados ? resumo.retornaram / resumo.pacientes_contatados * 100 : null

  return (
    <div>
      <div className="pagina-cab">
        <p className="mudo" style={{ margin: 0 }}>Particulares sem retorno há {cad.config?.rastreio_dias ?? 45}+ dias, pós-procedimento há {cad.config?.rastreio_proc_dias ?? 30}+ dias, planos encerrados e contatos que ainda não agendaram.</p>
        <div className="linha-botoes">
          <input className="busca-curta" placeholder="Buscar paciente…" value={busca} onChange={e => setBusca(e.target.value)} />
          <BotaoExportar nome="rastreio" linhas={filtrada} colunas={[
            ['Paciente', i => i.nome], ['Telefone', i => fmtTel(i.telefone)], ['Motivo', i => MOTIVOS[i.motivo].rotulo],
            ['Última consulta', i => dataBR(i.ultima_data)], ['Dias sem vir', i => i.dias], ['Último atendimento', i => i.ultimo_procedimento],
            ['Profissional', i => nomeUsuario(i.profissional_id)], ['Visitas', i => i.visitas], ['Plano', i => i.plano_nome], ['Fim do plano', i => dataBR(i.plano_fim)],
            ['Último contato', i => dataBR(i.ultimo_contato_em)], ['Resultado', i => i.ultimo_contato_resultado ? RESULTADOS[i.ultimo_contato_resultado] : ''],
            ['Tentativas', i => i.tentativas], ['Observação', i => i.ultimo_contato_obs],
          ]} />
        </div>
      </div>

      <div className="kpis">
        <Kpi rotulo="Para contatar agora" valor={lista ? String(lista.length) : '…'} />
        <Kpi rotulo="Contatos neste mês" valor={resumo ? String(resumo.contatos) : '…'} sub={resumo ? `${resumo.pacientes_contatados} paciente(s)` : undefined} />
        <Kpi rotulo="Agendaram" valor={resumo ? String(resumo.agendaram) : '…'} />
        <Kpi rotulo="Voltaram a consultar" valor={resumo ? String(resumo.retornaram) : '…'} sub={taxa != null ? `${pct(taxa)} dos contatados` : 'após o contato, neste mês'} />
      </div>

      <div className="chips" style={{ marginBottom: 8 }}>
        <button className={`chip ${motivo === '' ? 'chip-on' : ''}`} onClick={() => setMotivo('')}>Todos ({lista?.length ?? 0})</button>
        {(Object.keys(MOTIVOS) as MotivoRastreio[]).map(m => (
          <button key={m} className={`chip ${motivo === m ? 'chip-on' : ''}`} onClick={() => setMotivo(m)}>{MOTIVOS[m].rotulo} ({conta(m)})</button>
        ))}
      </div>
      <div className="chips" style={{ marginBottom: 14 }}>
        {([['', 'Qualquer tempo'], ['ate90', 'Até 90 dias'], ['90a180', '90 a 180 dias'], ['mais180', 'Mais de 180 dias']] as [Faixa, string][]).map(([k, r]) => (
          <button key={k} className={`chip ${faixa === k ? 'chip-on' : ''}`} onClick={() => setFaixa(k)}>{r}</button>
        ))}
        <button className={`chip ${umaVez ? 'chip-on' : ''}`} onClick={() => setUmaVez(v => !v)}>Só vieram 1 vez</button>
        {eh('gestor', 'secretaria', 'financeiro') && profissionais.length > 1 && (
          <select className="chip-select" value={prof} onChange={e => setProf(e.target.value)} aria-label="Profissional">
            <option value="">Todos os profissionais</option>
            {profissionais.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
          </select>
        )}
      </div>

      {!lista ? <Carregando /> : filtrada.length === 0 ? <Vazio>Nenhum paciente para contatar com esses filtros. 🎉</Vazio> : (
        <div className="tabela-wrap">
          <table className="tabela">
            <thead><tr><th>Paciente</th><th>Última consulta</th><th>Último atendimento</th><th>Motivo</th><th>Último contato</th><th></th></tr></thead>
            <tbody>
              {filtrada.map(i => (
                <tr key={i.paciente_id}>
                  <td><b>{i.nome}</b><div className="mudo pequeno">{fmtTel(i.telefone) || 'sem telefone'}</div></td>
                  <td>{i.ultima_data ? <>{dataBR(i.ultima_data)}<div className="mudo pequeno">há {i.dias} dias</div></>
                    : i.motivo === 'lead_sem_agendamento' ? <><span className="mudo">nunca consultou</span><div className="mudo pequeno">contato em {dataBR(i.cadastrado_em)}{i.origem && ` via ${i.origem}`}</div></> : '—'}</td>
                  <td>{i.ultimo_procedimento || (i.ultima_categoria ? CATEGORIAS[i.ultima_categoria] : i.interesse ? `Procura: ${i.interesse}` : '—')}
                    <div className="mudo pequeno">{nomeUsuario(i.profissional_id)}{i.visitas === 1 && ' · veio 1 vez'}</div></td>
                  <td><Badge tom={MOTIVOS[i.motivo].tom}>{MOTIVOS[i.motivo].rotulo}</Badge>
                    {i.motivo === 'plano_encerrado' && i.plano_fim && <div className="mudo pequeno">{i.plano_nome} · fim {dataBR(i.plano_fim)}</div>}</td>
                  <td>{i.ultimo_contato_em && i.tentativas > 0
                    ? <>{i.ultimo_contato_resultado && RESULTADOS[i.ultimo_contato_resultado]}<div className="mudo pequeno">{dataBR(i.ultimo_contato_em)} · {i.tentativas} tentativa(s)</div></>
                    : <span className="mudo">Nenhum</span>}</td>
                  <td className="acoes">
                    {i.telefone && <button className="btn btn-ok btn-peq" onClick={() => whatsapp(i)}>💬 WhatsApp</button>}{' '}
                    <button className="btn btn-sec btn-peq" onClick={() => setContato({ item: i, canal: i.telefone ? 'ligacao' : 'outro' })}>Registrar contato</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {contato && <RegistrarContato item={contato.item} canalInicial={contato.canal} onClose={() => setContato(null)} onSalvo={carregar} />}
    </div>
  )
}

type AbaR = 'retorno' | 'orcamentos' | 'nps' | 'aniversarios' | 'indicacoes'

export function Rastreio() {
  const { eh, cad } = useApp()
  const [params, setParams] = useSearchParams()
  const equipe = eh('gestor', 'secretaria', 'financeiro')
  const aba = (params.get('aba') as AbaR) || 'retorno'
  const [cont, setCont] = useState<Partial<Record<AbaR, number>>>({})
  useEffect(() => {
    if (!equipe) return
    let timer = 0
    const contar = () => {
      window.clearTimeout(timer)
      timer = window.setTimeout(() => contarRelacionamento(cad.config?.orcamento_dias ?? 3)
        .then(c => setCont({ orcamentos: c.orcamentos, nps: c.nps, aniversarios: c.aniversarios, indicacoes: c.indicacoes })), 300)
    }
    contar()
    window.addEventListener('relacionamento', contar)
    return () => { window.removeEventListener('relacionamento', contar); window.clearTimeout(timer) }
  }, [equipe, cad.config?.orcamento_dias])

  const abas: [AbaR, string][] = [
    ['retorno', '🔁 Retorno'], ['orcamentos', '💰 Orçamentos'], ['nps', '⭐ Satisfação'],
    ...(equipe ? [['aniversarios', '🎂 Aniversários'], ['indicacoes', '🤝 Indicações']] as [AbaR, string][] : []),
  ]
  return (
    <div>
      <div className="pagina-cab"><h1>Rastreio e relacionamento</h1></div>
      <div className="abas abas-rolagem">
        {abas.map(([k, r]) => (
          <button key={k} className={`aba ${aba === k ? 'aba-on' : ''}`} onClick={() => setParams(k === 'retorno' ? {} : { aba: k })}>
            {r}{!!cont[k] && <span className="sino-num">{cont[k]}</span>}
          </button>
        ))}
      </div>
      {aba === 'retorno' && <AbaRetorno />}
      {aba === 'orcamentos' && <AbaOrcamentos />}
      {aba === 'nps' && <AbaNps />}
      {aba === 'aniversarios' && equipe && <AbaAniversarios />}
      {aba === 'indicacoes' && equipe && <AbaIndicacoes />}
    </div>
  )
}

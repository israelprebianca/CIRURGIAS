import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { Badge, Carregando, useToast } from '../components/ui'
import { dataBR, erroMsg, hoje } from '../util'
import type { ClinicaAdmin } from '../types'

const PLANOS = ['teste', 'fundador', 'mensal', 'anual', 'cortesia']

function LinhaClinica({ c, onSalvo }: { c: ClinicaAdmin; onSalvo: () => void }) {
  const toast = useToast()
  const inicial = () => ({ ativa: c.ativa, plano: c.plano, teste: c.teste_ate || '', obs: c.observacoes || '' })
  const [f, setF] = useState(inicial)
  useEffect(() => { setF(inicial()) }, [c]) // eslint-disable-line react-hooks/exhaustive-deps
  const sujo = f.ativa !== c.ativa || f.plano !== c.plano || f.teste !== (c.teste_ate || '') || f.obs !== (c.observacoes || '')
  const vencido = c.plano === 'teste' && c.teste_ate && c.teste_ate < hoje()

  async function salvar() {
    const { error } = await supabase.rpc('admin_atualiza_clinica', {
      c: c.id, ativa: f.ativa, plano: f.plano, teste_ate: f.teste || null, observacoes: f.obs,
    })
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast('Clínica atualizada'); onSalvo()
  }

  return (
    <tr className={!c.ativa ? 'linha-inativa' : ''}>
      <td>
        <b>{c.nome}</b>
        <div className="mudo pequeno">desde {dataBR(c.created_at.slice(0, 10))}</div>
        {!c.ativa ? <Badge tom="erro">Suspensa</Badge> : vencido ? <Badge tom="aviso">Teste vencido</Badge> : null}
      </td>
      <td>{c.responsavel || '—'}<div className="mudo pequeno">{c.email}</div></td>
      <td className="num">{c.usuarios}</td>
      <td className="num">{c.pacientes}</td>
      <td className="num">{c.atendimentos_30d}</td>
      <td>{c.ultimo_uso ? dataBR(c.ultimo_uso) : '—'}</td>
      <td>
        <select aria-label="Plano" style={{ minWidth: 110 }} value={f.plano} onChange={e => setF({ ...f, plano: e.target.value })}>
          {[...new Set([...PLANOS, c.plano])].map(p => <option key={p} value={p}>{p}</option>)}
        </select>
      </td>
      <td><input type="date" aria-label="Teste até" value={f.teste} onChange={e => setF({ ...f, teste: e.target.value })} /></td>
      <td><input type="checkbox" aria-label="Ativa" checked={f.ativa} onChange={e => setF({ ...f, ativa: e.target.checked })} /></td>
      <td><input aria-label="Anotações" style={{ minWidth: 160 }} value={f.obs} placeholder="Anotações" onChange={e => setF({ ...f, obs: e.target.value })} /></td>
      <td>{sujo && <button className="btn btn-peq" onClick={salvar}>Salvar</button>}</td>
    </tr>
  )
}

/** Painel do dono do sistema: clínicas cadastradas e uso (sem dados de pacientes). */
export function Plataforma() {
  const toast = useToast()
  const [lista, setLista] = useState<ClinicaAdmin[] | null>(null)
  const carregar = useCallback(async () => {
    const { data, error } = await supabase.rpc('admin_clinicas')
    if (error) toast(erroMsg(error), 'erro')
    setLista((data as ClinicaAdmin[]) || [])
  }, [toast])
  useEffect(() => { carregar() }, [carregar])

  const convite = `Olá! Para começar a usar o sistema de gestão da clínica: acesse ${window.location.origin}, ` +
    `clique em "Criar cadastro", escolha "Cadastrar minha clínica" e preencha o nome da clínica, seu nome, e-mail e senha. ` +
    `Você entra como gestor e depois convida sua equipe em Configurações → Usuários.`

  async function copiar() {
    try { await navigator.clipboard.writeText(convite); toast('Mensagem copiada: cole no WhatsApp ou e-mail') }
    catch { toast('Não foi possível copiar', 'erro') }
  }

  const ativas = (lista || []).filter(c => c.ativa)
  return (
    <div>
      <div className="pagina-cab">
        <div>
          <h1>Plataforma</h1>
          <p className="mudo">Clínicas que usam o sistema. Aqui aparecem só números de uso; os dados dos pacientes de cada clínica ficam visíveis apenas para a própria clínica.</p>
        </div>
        <button className="btn" onClick={copiar}>📋 Copiar convite para nova clínica</button>
      </div>
      {lista === null ? <Carregando /> : (
        <>
          <div className="kpis">
            <div className="kpi"><div className="kpi-rotulo">Clínicas ativas</div><div className="kpi-valor">{ativas.length}</div></div>
            <div className="kpi"><div className="kpi-rotulo">Em teste</div><div className="kpi-valor">{ativas.filter(c => c.plano === 'teste').length}</div></div>
            <div className="kpi"><div className="kpi-rotulo">Usuários ativos</div><div className="kpi-valor">{ativas.reduce((s, c) => s + c.usuarios, 0)}</div></div>
            <div className="kpi"><div className="kpi-rotulo">Atendimentos (30 dias)</div><div className="kpi-valor">{ativas.reduce((s, c) => s + c.atendimentos_30d, 0)}</div></div>
          </div>
          <div className="tabela-wrap">
            <table className="tabela">
              <thead><tr>
                <th>Clínica</th><th>Responsável</th><th className="num">Usuários</th><th className="num">Pacientes</th>
                <th className="num">Atend. 30 dias</th><th>Último uso</th><th>Plano</th><th>Teste até</th><th>Ativa</th><th>Anotações</th><th></th>
              </tr></thead>
              <tbody>{lista.map(c => <LinhaClinica key={c.id} c={c} onSalvo={carregar} />)}</tbody>
            </table>
          </div>
          <p className="mudo pequeno">Desmarcar <b>Ativa</b> suspende o acesso de todos os usuários daquela clínica na hora (os dados continuam guardados). Marcar de novo libera.</p>
        </>
      )}
    </div>
  )
}

import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useApp } from '../app-context'
import type { Papel, PlanoModelo, ProcCirurgico, Profile } from '../types'
import { ListaEditavel, type Coluna } from '../components/ListaEditavel'
import { Badge, Campo, lerValor, useToast, valorTexto } from '../components/ui'
import { CATEGORIAS, CATEGORIAS_PROC, dataHoraBR, erroMsg, norm, PAPEIS } from '../util'

const ABAS = [
  ['clinica', 'Clínica e repasse'], ['usuarios', 'Usuários'], ['procedimentos', 'Procedimentos e exames'],
  ['precos', 'Valores por convênio'], ['planos', 'Planos padrão'], ['convenios', 'Convênios'], ['origens', 'Origens de pacientes'],
  ['pendencias', 'Tipos de pendência'], ['despesas', 'Categorias de despesa'], ['hospitais', 'Hospitais'],
  ['cirurgicos', 'Procedimentos cirúrgicos'], ['auditoria', 'Histórico de alterações'],
] as const
type Aba = typeof ABAS[number][0]

function AbaClinica() {
  const { cad, recarregarCadastros } = useApp()
  const toast = useToast()
  const c = cad.config
  const [f, setF] = useState({
    rDias: String(c?.rastreio_dias ?? 45), rProc: String(c?.rastreio_proc_dias ?? 30), rConv: c?.rastreio_incluir_convenio ?? false,
    rReap: String(c?.rastreio_reaparece_dias ?? 7),
    google: c?.link_avaliacao_google || '', nps: String(c?.nps_dias ?? 2), lead: String(c?.lead_dias ?? 2), orc: String(c?.orcamento_dias ?? 3),
    link: c?.link_controle_cirurgico || '', nome_clinica: c?.nome_clinica || '', repasse: String(c?.repasse_medico_padrao ?? 70), nf: String(c?.nf_alerta_dias ?? 3), pend: String(c?.pendencia_prazo_dias ?? 2) })
  async function salvar() {
    const rep = Number(f.repasse)
    if (!(rep >= 0 && rep <= 100)) { toast('Repasse deve ser entre 0 e 100%', 'erro'); return }
    const { error } = await supabase.from('config').update({
      nome_clinica: f.nome_clinica.trim(), repasse_medico_padrao: rep, nf_alerta_dias: Number(f.nf) || 3,
      pendencia_prazo_dias: Number(f.pend) || 2, link_controle_cirurgico: f.link.trim() || null,
      rastreio_dias: Number(f.rDias) || 45, rastreio_proc_dias: Number(f.rProc) || 30, rastreio_incluir_convenio: f.rConv,
      rastreio_reaparece_dias: Number(f.rReap) || 7,
      link_avaliacao_google: f.google.trim() || null, nps_dias: Number(f.nps) || 2, lead_dias: Number(f.lead) || 2, orcamento_dias: Number(f.orc) || 3,
      atualizado_em: new Date().toISOString(),
    }).eq('id', 1)
    if (error) { toast(erroMsg(error), 'erro'); return }
    toast('Configurações salvas'); recarregarCadastros()
  }
  const rep = Number(f.repasse) || 0
  return (
    <div className="cartao">
      <div className="grade-2">
        <Campo rotulo="Nome da clínica"><input value={f.nome_clinica} onChange={e => setF({ ...f, nome_clinica: e.target.value })} /></Campo>
        <Campo rotulo="Repasse padrão ao médico (%)" dica={`Divisão padrão: ${100 - rep}% clínica / ${rep}% médico. Pode ser ajustado por profissional em Usuários.`}>
          <input type="number" min={0} max={100} value={f.repasse} onChange={e => setF({ ...f, repasse: e.target.value })} />
        </Campo>
        <Campo rotulo="Alertar nota fiscal parada após (dias)"><input type="number" min={1} value={f.nf} onChange={e => setF({ ...f, nf: e.target.value })} /></Campo>
        <Campo rotulo="Prazo padrão das pendências (dias)"><input type="number" min={0} value={f.pend} onChange={e => setF({ ...f, pend: e.target.value })} /></Campo>
        <Campo rotulo="Endereço do Controle Cirúrgico (opcional)" dica="Seu aplicativo de cirurgias continua separado e sem alterações. Com o endereço aqui, aparece um atalho no menu do gestor." largo>
          <input type="url" placeholder="https://…" value={f.link} onChange={e => setF({ ...f, link: e.target.value })} />
        </Campo>
        <div className="secao-titulo campo-largo">Rastreio de pacientes</div>
        <Campo rotulo="Sem retorno após (dias)" dica="Particulares cuja última consulta foi há mais que isso."><input type="number" min={1} value={f.rDias} onChange={e => setF({ ...f, rDias: e.target.value })} /></Campo>
        <Campo rotulo="Reavaliação pós-procedimento após (dias)" dica="Para procedimentos de dor e medicina regenerativa."><input type="number" min={1} value={f.rProc} onChange={e => setF({ ...f, rProc: e.target.value })} /></Campo>
        <Campo rotulo="Tentar de novo quem não respondeu após (dias)"><input type="number" min={1} value={f.rReap} onChange={e => setF({ ...f, rReap: e.target.value })} /></Campo>
        <label className="check"><input type="checkbox" checked={f.rConv} onChange={e => setF({ ...f, rConv: e.target.checked })} /> Incluir pacientes de convênio no rastreio</label>
        <Campo rotulo="Contato que não agendou entra no rastreio após (dias)"><input type="number" min={1} value={f.lead} onChange={e => setF({ ...f, lead: e.target.value })} /></Campo>
        <Campo rotulo="Cobrar orçamento em aberto após (dias)"><input type="number" min={1} value={f.orc} onChange={e => setF({ ...f, orc: e.target.value })} /></Campo>
        <Campo rotulo="Enviar pesquisa de satisfação após (dias)"><input type="number" min={0} value={f.nps} onChange={e => setF({ ...f, nps: e.target.value })} /></Campo>
        <Campo rotulo="Link para avaliar a clínica no Google" dica="No Perfil da Empresa do Google: Pedir avaliações → copiar link">
          <input type="url" placeholder="https://g.page/r/…/review" value={f.google} onChange={e => setF({ ...f, google: e.target.value })} />
        </Campo>
      </div>
      <p className="mudo pequeno">O percentual é gravado em cada atendimento no momento do lançamento. Mudar aqui vale para os próximos lançamentos.</p>
      <button className="btn" onClick={salvar}>Salvar</button>
    </div>
  )
}

function LinhaUsuario({ u, onSalvo }: { u: Profile; onSalvo: () => void }) {
  const toast = useToast()
  const { session } = useApp()
  const [f, setF] = useState({ papel: u.papel || '', ativo: u.ativo, atende: u.atende, conselho: u.conselho || '', repasse: u.repasse_percentual == null ? '' : String(u.repasse_percentual) })
  const sujo = f.papel !== (u.papel || '') || f.ativo !== u.ativo || f.atende !== u.atende || f.conselho !== (u.conselho || '') || f.repasse !== (u.repasse_percentual == null ? '' : String(u.repasse_percentual))
  async function salvar() {
    if (f.ativo && !f.papel) { toast('Escolha o perfil antes de ativar', 'erro'); return }
    const { error } = await supabase.from('profiles').update({
      papel: f.papel || null, ativo: f.ativo, atende: f.atende, conselho: f.conselho.trim() || null,
      repasse_percentual: f.repasse.trim() === '' ? null : Number(f.repasse),
    }).eq('id', u.id)
    if (error) { toast(error.message.includes('gestor ativo') ? 'O sistema precisa de pelo menos um gestor ativo.' : erroMsg(error), 'erro'); return }
    toast('Usuário atualizado'); onSalvo()
  }
  return (
    <tr className={!u.papel ? 'linha-nova' : ''}>
      <td><b>{u.nome}</b>{u.id === session?.user.id && <span className="mudo"> (você)</span>}<div className="mudo pequeno">{u.email}</div>
        {!u.papel && <Badge tom="aviso">Aguardando liberação</Badge>}</td>
      <td>
        <select value={f.papel} onChange={e => setF({ ...f, papel: e.target.value, atende: e.target.value === 'medico' ? true : f.atende, ativo: e.target.value ? true : f.ativo })}>
          <option value="">—</option>
          {(Object.keys(PAPEIS) as Papel[]).map(p => <option key={p} value={p}>{PAPEIS[p]}</option>)}
        </select>
      </td>
      <td><input type="checkbox" aria-label="Ativo" checked={f.ativo} onChange={e => setF({ ...f, ativo: e.target.checked })} /></td>
      <td><input type="checkbox" aria-label="Realiza atendimentos" checked={f.atende} onChange={e => setF({ ...f, atende: e.target.checked })} /></td>
      <td><input value={f.conselho} placeholder="CRM" onChange={e => setF({ ...f, conselho: e.target.value })} /></td>
      <td><input type="number" min={0} max={100} value={f.repasse} placeholder="padrão" disabled={!f.atende} onChange={e => setF({ ...f, repasse: e.target.value })} /></td>
      <td>{sujo && <button className="btn btn-peq" onClick={salvar}>Salvar</button>}</td>
    </tr>
  )
}

function AbaUsuarios() {
  const { cad, recarregarCadastros } = useApp()
  const lista = [...cad.usuarios].sort((a, b) => Number(!!a.papel) - Number(!!b.papel) || a.nome.localeCompare(b.nome))
  return (
    <div>
      <div className="alerta alerta-info">
        Novos usuários se cadastram pela tela de login ("Criar cadastro") e aparecem aqui como <b>Aguardando liberação</b>.
        Defina o perfil e marque <b>Ativo</b>. Marque <b>Atende</b> para quem realiza atendimentos (aparece como profissional
        nos lançamentos e pendências). <b>Repasse %</b> em branco usa o padrão da clínica.
      </div>
      <div className="tabela-wrap">
        <table className="tabela tabela-edit">
          <thead><tr><th>Usuário</th><th>Perfil</th><th>Ativo</th><th>Atende</th><th>Conselho</th><th>Repasse %</th><th></th></tr></thead>
          <tbody>{lista.map(u => <LinhaUsuario key={u.id + u.papel + u.ativo + u.atende + u.repasse_percentual} u={u} onSalvo={recarregarCadastros} />)}</tbody>
        </table>
      </div>
    </div>
  )
}

function AbaPrecos() {
  const { cad, recarregarCadastros } = useApp()
  const toast = useToast()
  const convenios = cad.convenios.filter(c => c.ativo)
  const procs = cad.procedimentos.filter(p => p.ativo)
  const valor = (p: string, c: string) => cad.precos.find(x => x.procedimento_id === p && x.convenio_id === c)?.valor

  async function salvar(p: string, c: string, texto: string) {
    const v = lerValor(texto)
    const atual = valor(p, c)
    if (v === (atual == null ? null : Number(atual))) return
    const r = v == null
      ? await supabase.from('precos_convenio').delete().eq('procedimento_id', p).eq('convenio_id', c)
      : await supabase.from('precos_convenio').upsert({ procedimento_id: p, convenio_id: c, valor: v })
    if (r.error) { toast(erroMsg(r.error), 'erro'); return }
    toast('Valor salvo'); recarregarCadastros()
  }

  if (!procs.length) return <div className="vazio">Cadastre procedimentos primeiro.</div>
  return (
    <div>
      <p className="mudo">Valor que cada convênio paga por procedimento. Em branco = a secretária digita na hora. O valor é salvo ao sair do campo.</p>
      <div className="tabela-wrap">
        <table className="tabela tabela-edit">
          <thead><tr><th>Procedimento</th><th>Particular</th>{convenios.map(c => <th key={c.id}>{c.nome}</th>)}</tr></thead>
          <tbody>
            {procs.map(p => (
              <tr key={p.id}>
                <td>{p.nome}<div className="mudo pequeno">{CATEGORIAS[p.categoria]}</div></td>
                <td className="mudo">{p.valor_particular != null ? valorTexto(p.valor_particular) : '—'}</td>
                {convenios.map(c => (
                  <td key={c.id}>
                    <input inputMode="decimal" aria-label={`${p.nome} — ${c.nome}`} defaultValue={valorTexto(valor(p.id, c.id))}
                      key={String(valor(p.id, c.id))} onBlur={e => salvar(p.id, c.id, e.target.value)} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

function AbaCirurgicos() {
  const [lista, setLista] = useState<ProcCirurgico[]>([])
  const [busca, setBusca] = useState('')
  const carregar = useCallback(async () => {
    const { data } = await supabase.from('procedimentos_cirurgicos').select('*').order('nome')
    setLista((data as ProcCirurgico[]) || [])
  }, [])
  useEffect(() => { carregar() }, [carregar])
  const t = norm(busca)
  return (
    <div>
      <input className="busca-curta" placeholder="Filtrar…" value={busca} onChange={e => setBusca(e.target.value)} style={{ marginBottom: 8 }} />
      <ListaEditavel tabela="procedimentos_cirurgicos" onMudou={carregar}
        linhas={lista.filter(p => !t || norm(p.nome).includes(t) || (p.codigo || '').includes(t)) as never}
        colunas={[
          { campo: 'codigo', rotulo: 'Código', largura: 150 }, { campo: 'nome', rotulo: 'Nome', obrigatorio: true },
          { campo: 'valor_referencia', rotulo: 'Valor ref. (R$)', tipo: 'dinheiro', largura: 130 }, { campo: 'ativo', rotulo: 'Ativo', tipo: 'bool' },
        ]} />
    </div>
  )
}

function AbaAuditoria() {
  const { nomeUsuario } = useApp()
  const [lista, setLista] = useState<{ id: number; tabela: string; acao: string; usuario_id: string; em: string; antes: Record<string, unknown> | null; depois: Record<string, unknown> | null }[]>([])
  useEffect(() => {
    supabase.from('auditoria').select('*').order('em', { ascending: false }).limit(200).then(({ data }) => setLista(data || []))
  }, [])
  const resumo = (a: typeof lista[number]) => {
    if (a.acao !== 'UPDATE' || !a.antes || !a.depois) return ''
    return Object.keys(a.depois).filter(k => JSON.stringify(a.antes![k]) !== JSON.stringify(a.depois![k]) && !k.endsWith('_em'))
      .map(k => `${k}: ${JSON.stringify(a.antes![k])} → ${JSON.stringify(a.depois![k])}`).join('; ')
  }
  return (
    <div className="tabela-wrap">
      <table className="tabela">
        <thead><tr><th>Quando</th><th>Quem</th><th>Onde</th><th>Ação</th><th>Mudança</th></tr></thead>
        <tbody>{lista.map(a => (
          <tr key={a.id}><td>{dataHoraBR(a.em)}</td><td>{nomeUsuario(a.usuario_id)}</td><td>{a.tabela}</td>
            <td>{{ INSERT: 'Criou', UPDATE: 'Alterou', DELETE: 'Excluiu' }[a.acao] || a.acao}</td><td className="pequeno trunc-largo">{resumo(a)}</td></tr>
        ))}</tbody>
      </table>
    </div>
  )
}

export function AbaPlanos() {
  const [lista, setLista] = useState<PlanoModelo[]>([])
  const carregar = useCallback(async () => {
    const { data } = await supabase.from('planos_modelo').select('*').order('ordem').order('nome')
    setLista((data as PlanoModelo[]) || [])
  }, [])
  useEffect(() => { carregar() }, [carregar])
  return (
    <>
      <p className="mudo">Modelos que a secretária escolhe na hora de vender: o sistema preenche nome, consultas/sessões, data de fim (pela duração) e valor. Tudo pode ser ajustado na venda. Vale para acompanhamento e para pacotes de procedimento, como <b>PRP — 3 sessões</b>.</p>
      <ListaEditavel tabela="planos_modelo" linhas={lista as never} onMudou={carregar} colunas={[
        { campo: 'nome', rotulo: 'Nome do plano', obrigatorio: true },
        { campo: 'descricao', rotulo: 'O que inclui' },
        { campo: 'qtd_consultas', rotulo: 'Consultas/sessões', tipo: 'numero', largura: 100, obrigatorio: true },
        { campo: 'duracao_dias', rotulo: 'Duração (dias)', tipo: 'numero', largura: 120, obrigatorio: true },
        { campo: 'valor', rotulo: 'Valor (R$)', tipo: 'dinheiro', largura: 120 },
        { campo: 'ordem', rotulo: 'Ordem', tipo: 'numero', largura: 80, padrao: 0 },
        { campo: 'ativo', rotulo: 'Ativo', tipo: 'bool' },
      ]} />
    </>
  )
}

export function Configuracoes() {
  const { cad, recarregarCadastros } = useApp()
  const [aba, setAba] = useState<Aba>('clinica')
  const pendentes = cad.usuarios.filter(u => !u.papel).length
  const simples: Coluna[] = [{ campo: 'nome', rotulo: 'Nome', obrigatorio: true }, { campo: 'ordem', rotulo: 'Ordem', tipo: 'numero', largura: 90, padrao: 0 }, { campo: 'ativo', rotulo: 'Ativo', tipo: 'bool' }]

  return (
    <div>
      <div className="pagina-cab"><h1>Configurações</h1></div>
      <div className="abas abas-rolagem">
        {ABAS.map(([k, r]) => (
          <button key={k} className={`aba ${aba === k ? 'aba-on' : ''}`} onClick={() => setAba(k)}>
            {r}{k === 'usuarios' && pendentes > 0 && <span className="sino-num">{pendentes}</span>}
          </button>
        ))}
      </div>
      {aba === 'clinica' && <AbaClinica key={cad.config?.repasse_medico_padrao} />}
      {aba === 'usuarios' && <AbaUsuarios />}
      {aba === 'procedimentos' && (
        <>
          <p className="mudo">Procedimentos e exames do consultório. Marque <b>Botão rápido</b> nos mais usados: eles aparecem como botões na tela de lançamento.</p>
          <ListaEditavel tabela="procedimentos" linhas={cad.procedimentos as never} onMudou={recarregarCadastros} colunas={[
            { campo: 'nome', rotulo: 'Nome', obrigatorio: true },
            { campo: 'categoria', rotulo: 'Categoria', tipo: 'select', opcoes: CATEGORIAS_PROC.map(c => [c, CATEGORIAS[c]]), obrigatorio: true, largura: 190 },
            { campo: 'codigo_tuss', rotulo: 'Código TUSS', largura: 120 },
            { campo: 'valor_particular', rotulo: 'Valor particular (R$)', tipo: 'dinheiro', largura: 140 },
            { campo: 'botao_rapido', rotulo: 'Botão rápido', tipo: 'bool' },
            { campo: 'ordem', rotulo: 'Ordem', tipo: 'numero', largura: 80, padrao: 0 },
            { campo: 'ativo', rotulo: 'Ativo', tipo: 'bool' },
          ]} />
        </>
      )}
      {aba === 'precos' && <AbaPrecos />}
      {aba === 'planos' && <AbaPlanos />}
      {aba === 'convenios' && <ListaEditavel tabela="convenios" linhas={cad.convenios as never} onMudou={recarregarCadastros} colunas={[
        { campo: 'nome', rotulo: 'Nome', obrigatorio: true }, { campo: 'prazo_pagamento_dias', rotulo: 'Prazo de pagamento (dias)', tipo: 'numero', largura: 190 },
        { campo: 'ordem', rotulo: 'Ordem', tipo: 'numero', largura: 90, padrao: 0 }, { campo: 'ativo', rotulo: 'Ativo', tipo: 'bool' },
      ]} />}
      {aba === 'origens' && (
        <>
          <p className="mudo">Opções de "Como conheceu a clínica?". Marque <b>Pede quem</b> para perguntar o nome de quem indicou.</p>
          <ListaEditavel tabela="origens" linhas={cad.origens as never} onMudou={recarregarCadastros} colunas={[
            { campo: 'nome', rotulo: 'Nome', obrigatorio: true }, { campo: 'pede_quem', rotulo: 'Pede quem', tipo: 'bool' },
            { campo: 'ordem', rotulo: 'Ordem', tipo: 'numero', largura: 90, padrao: 0 }, { campo: 'ativo', rotulo: 'Ativo', tipo: 'bool' },
          ]} />
        </>
      )}
      {aba === 'pendencias' && <ListaEditavel tabela="tipos_pendencia" linhas={cad.tiposPendencia as never} onMudou={recarregarCadastros} colunas={simples} />}
      {aba === 'despesas' && <ListaEditavel tabela="categorias_despesa" linhas={cad.categoriasDespesa as never} onMudou={recarregarCadastros} colunas={simples} />}
      {aba === 'hospitais' && <ListaEditavel tabela="hospitais" linhas={cad.hospitais as never} onMudou={recarregarCadastros} colunas={[
        { campo: 'nome', rotulo: 'Nome', obrigatorio: true }, { campo: 'telefone', rotulo: 'Telefone do centro cirúrgico' },
        { campo: 'contato', rotulo: 'Contato' }, { campo: 'observacoes', rotulo: 'Observações' }, { campo: 'ativo', rotulo: 'Ativo', tipo: 'bool' },
      ]} />}
      {aba === 'cirurgicos' && <AbaCirurgicos />}
      {aba === 'auditoria' && <AbaAuditoria />}
    </div>
  )
}

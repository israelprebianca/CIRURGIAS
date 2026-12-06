import { useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { useToast, confirmar, lerValor, valorTexto } from './ui'
import { erroMsg } from '../util'

export interface Coluna {
  campo: string
  rotulo: string
  tipo?: 'texto' | 'numero' | 'dinheiro' | 'bool' | 'select'
  opcoes?: [string, string][]
  largura?: number
  obrigatorio?: boolean
  padrao?: unknown   // valor usado quando o campo fica vazio
}

type Linha = Record<string, unknown> & { id?: string }

function paraForm(c: Coluna, v: unknown) {
  if (c.tipo === 'bool') return Boolean(v)
  if (c.tipo === 'dinheiro') return valorTexto(v as number | null)
  return v == null ? '' : String(v)
}
function doForm(c: Coluna, v: unknown) {
  const r = doFormBruto(c, v)
  return r == null && c.padrao !== undefined ? c.padrao : r
}
function doFormBruto(c: Coluna, v: unknown) {
  if (c.tipo === 'bool') return Boolean(v)
  if (c.tipo === 'dinheiro') return lerValor(String(v))
  if (c.tipo === 'numero') return String(v).trim() === '' ? null : Number(v)
  const s = String(v ?? '').trim()
  return s === '' ? null : s
}

function LinhaEdit({ tabela, colunas, linha, novos, onSalvo, permiteExcluir, pk }: {
  tabela: string; colunas: Coluna[]; linha: Linha; novos: Record<string, unknown>; onSalvo: () => void; permiteExcluir: boolean; pk: string
}) {
  const toast = useToast()
  const inicial = () => Object.fromEntries(colunas.map(c => [c.campo, paraForm(c, linha[c.campo])]))
  const [f, setF] = useState<Record<string, unknown>>(inicial)
  useEffect(() => { setF(inicial()) }, [linha]) // eslint-disable-line react-hooks/exhaustive-deps
  const sujo = colunas.some(c => f[c.campo] !== paraForm(c, linha[c.campo]))
  const nova = !linha[pk]

  async function salvar() {
    for (const c of colunas) {
      if (c.obrigatorio && (f[c.campo] === '' || f[c.campo] == null)) { toast(`Preencha "${c.rotulo}"`, 'erro'); return }
    }
    const reg = Object.fromEntries(colunas.map(c => [c.campo, doForm(c, f[c.campo])])
      .filter(([, v]) => !nova || v != null))
    const r = nova ? await supabase.from(tabela).insert({ ...novos, ...reg }) : await supabase.from(tabela).update(reg).eq(pk, linha[pk] as string)
    if (r.error) { toast(erroMsg(r.error), 'erro'); return }
    toast('Salvo')
    if (nova) setF(inicial())
    onSalvo()
  }
  async function excluir() {
    if (!confirmar('Excluir este item? Se ele já foi usado em lançamentos, prefira desmarcar "Ativo".')) return
    const r = await supabase.from(tabela).delete().eq(pk, linha[pk] as string)
    if (r.error) { toast(r.error.message.includes('foreign key') ? 'Este item já foi usado. Desmarque "Ativo" em vez de excluir.' : erroMsg(r.error), 'erro'); return }
    onSalvo()
  }

  return (
    <tr className={nova ? 'linha-nova' : ''}>
      {colunas.map(c => (
        <td key={c.campo} style={c.largura ? { width: c.largura } : undefined}>
          {c.tipo === 'bool' ? (
            <input type="checkbox" aria-label={c.rotulo} checked={Boolean(f[c.campo])} onChange={e => setF({ ...f, [c.campo]: e.target.checked })} />
          ) : c.tipo === 'select' ? (
            <select aria-label={c.rotulo} value={String(f[c.campo])} onChange={e => setF({ ...f, [c.campo]: e.target.value })}>
              <option value="">—</option>
              {c.opcoes!.map(([v, r]) => <option key={v} value={v}>{r}</option>)}
            </select>
          ) : (
            <input aria-label={c.rotulo} placeholder={nova ? c.rotulo : ''}
              inputMode={c.tipo === 'numero' ? 'numeric' : c.tipo === 'dinheiro' ? 'decimal' : undefined}
              value={String(f[c.campo])} onChange={e => setF({ ...f, [c.campo]: e.target.value })}
              onKeyDown={e => { if (e.key === 'Enter' && sujo) salvar() }} />
          )}
        </td>
      ))}
      <td className="acoes">
        {(sujo || nova) && <button className="btn btn-peq" disabled={!sujo} onClick={salvar}>{nova ? 'Adicionar' : 'Salvar'}</button>}
        {!nova && !sujo && permiteExcluir && <button className="btn-icone" aria-label="Excluir" onClick={excluir}>🗑</button>}
      </td>
    </tr>
  )
}

export function ListaEditavel({ tabela, colunas, linhas, onMudou, novos = {}, permiteExcluir = true, pk = 'id' }: {
  tabela: string; colunas: Coluna[]; linhas: Linha[]; onMudou: () => void; novos?: Record<string, unknown>; permiteExcluir?: boolean
  /** coluna da chave primária (padrão: id) */
  pk?: string
}) {
  const vazia: Linha = Object.fromEntries(colunas.map(c => [c.campo, c.tipo === 'bool' ? c.campo === 'ativo' : null]))
  return (
    <div className="tabela-wrap">
      <table className="tabela tabela-edit">
        <thead><tr>{colunas.map(c => <th key={c.campo}>{c.rotulo}</th>)}<th></th></tr></thead>
        <tbody>
          <LinhaEdit key="novo" tabela={tabela} colunas={colunas} linha={vazia} novos={novos} onSalvo={onMudou} permiteExcluir={false} pk={pk} />
          {linhas.map(l => <LinhaEdit key={String(l[pk])} tabela={tabela} colunas={colunas} linha={l} novos={novos} onSalvo={onMudou} permiteExcluir={permiteExcluir} pk={pk} />)}
        </tbody>
      </table>
    </div>
  )
}

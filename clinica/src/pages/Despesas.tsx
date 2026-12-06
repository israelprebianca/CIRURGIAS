import { useCallback, useEffect, useRef, useState } from 'react'
import { supabase } from '../supabase'
import { BotaoExportar, num } from '../components/Exportar'
import { useApp } from '../app-context'
import type { Despesa } from '../types'
import { Anexos, enviarArquivos } from '../components/Anexos'
import { Badge, Campo, Carregando, Modal, Vazio, confirmar, lerValor, useToast, valorTexto } from '../components/ui'
import { brl, dataBR, diasAte, erroMsg, FORMAS, fimMes, hoje, inicioMes, nomeMes } from '../util'

function FormDespesa({ d, onClose, onSalvo }: { d: Despesa | null; onClose: () => void; onSalvo: () => void }) {
  const { cad } = useApp()
  const toast = useToast()
  const [f, setF] = useState({
    descricao: d?.descricao || '', categoria: d?.categoria || '', fornecedor: d?.fornecedor || '',
    valor: valorTexto(d?.valor), data: d?.data || hoje(), vencimento: d?.vencimento || '',
    forma_pagamento: d?.forma_pagamento || '', pago: d?.pago ?? true, pago_em: d?.pago_em || hoje(), observacoes: d?.observacoes || '',
  })
  const [arquivos, setArquivos] = useState<File[]>([])
  const [salvando, setSalvando] = useState(false)
  const cam = useRef<HTMLInputElement>(null)
  const arq = useRef<HTMLInputElement>(null)
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  async function salvar() {
    const valor = lerValor(f.valor)
    if (!f.descricao.trim() || !f.categoria || valor == null) { toast('Preencha descrição, categoria e valor', 'erro'); return }
    setSalvando(true)
    const reg = {
      ...f, valor, descricao: f.descricao.trim(), fornecedor: f.fornecedor.trim() || null, vencimento: f.vencimento || null,
      forma_pagamento: f.forma_pagamento || null, pago_em: f.pago ? f.pago_em || hoje() : null, observacoes: f.observacoes.trim() || null,
    }
    const r = d ? await supabase.from('despesas').update(reg).eq('id', d.id).select().single()
      : await supabase.from('despesas').insert(reg).select().single()
    if (r.error) { setSalvando(false); toast(erroMsg(r.error), 'erro'); return }
    try {
      if (arquivos.length) await enviarArquivos('despesa', r.data.id, arquivos)
      toast('Despesa salva')
    } catch (e) {
      toast('Despesa salva, mas o comprovante falhou: ' + erroMsg(e), 'erro')
    }
    setSalvando(false)
    onSalvo(); onClose()
  }

  async function excluir() {
    if (!d || !confirmar('Excluir esta despesa?')) return
    const { error } = await supabase.from('despesas').delete().eq('id', d.id)
    if (error) { toast(erroMsg(error), 'erro'); return }
    onSalvo(); onClose()
  }

  return (
    <Modal titulo={d ? 'Despesa' : 'Nova despesa'} onClose={onClose} largo
      rodape={<>{d && <button className="btn btn-sec" onClick={excluir}>Excluir</button>}<button className="btn" disabled={salvando} onClick={salvar}>{salvando ? 'Salvando…' : 'Salvar'}</button></>}>
      <div className="grade-2">
        <Campo rotulo="Descrição *"><input autoFocus value={f.descricao} onChange={set('descricao')} /></Campo>
        <Campo rotulo="Valor (R$) *"><input inputMode="decimal" value={f.valor} onChange={set('valor')} /></Campo>
        <Campo rotulo="Categoria *">
          <select value={f.categoria} onChange={set('categoria')}>
            <option value="">Selecione…</option>
            {cad.categoriasDespesa.filter(c => c.ativo || c.nome === f.categoria).map(c => <option key={c.id}>{c.nome}</option>)}
          </select>
        </Campo>
        <Campo rotulo="Fornecedor"><input value={f.fornecedor} onChange={set('fornecedor')} /></Campo>
        <Campo rotulo="Competência (mês da despesa)"><input type="date" value={f.data} onChange={set('data')} /></Campo>
        <Campo rotulo="Vencimento"><input type="date" value={f.vencimento} onChange={set('vencimento')} /></Campo>
        <Campo rotulo="Forma de pagamento">
          <select value={f.forma_pagamento} onChange={set('forma_pagamento')}>
            <option value="">—</option>
            {['pix', 'boleto', 'transferencia', 'debito', 'credito', 'dinheiro'].map(k => <option key={k} value={k}>{FORMAS[k]}</option>)}
          </select>
        </Campo>
        <div className="campo">
          <label className="check"><input type="checkbox" checked={f.pago} onChange={e => setF({ ...f, pago: e.target.checked })} /> Já está paga</label>
          {f.pago && <input type="date" value={f.pago_em} onChange={set('pago_em')} aria-label="Pago em" />}
        </div>
        <Campo rotulo="Observações" largo><input value={f.observacoes} onChange={set('observacoes')} /></Campo>
      </div>
      {d ? <Anexos entidade="despesa" entidadeId={d.id} titulo="Nota / comprovante" /> : (
        <div className="anexos">
          <div className="anexos-cab">
            <strong>Nota / comprovante</strong>
            <div className="linha-botoes">
              <button type="button" className="btn btn-sec btn-peq" onClick={() => cam.current?.click()}>📷 Tirar foto</button>
              <button type="button" className="btn btn-sec btn-peq" onClick={() => arq.current?.click()}>📎 Arquivo</button>
            </div>
            <input ref={cam} type="file" hidden accept="image/*" capture="environment" onChange={e => setArquivos(a => [...a, ...Array.from(e.target.files || [])])} />
            <input ref={arq} type="file" hidden multiple accept="image/*,application/pdf" onChange={e => setArquivos(a => [...a, ...Array.from(e.target.files || [])])} />
          </div>
          {arquivos.length === 0 ? <div className="anexos-vazio">Nenhum comprovante selecionado.</div> : (
            <ul className="anexos-lista">
              {arquivos.map((a, i) => <li key={i}>{a.type.startsWith('image/') ? '🖼️' : '📄'} {a.name}
                <button type="button" className="btn-icone" aria-label="Remover" onClick={() => setArquivos(x => x.filter((_, j) => j !== i))}>✕</button></li>)}
            </ul>
          )}
        </div>
      )}
    </Modal>
  )
}

export function Despesas() {
  const { cad } = useApp()
  const toast = useToast()
  const [mes, setMes] = useState(hoje().slice(0, 7))
  const [cat, setCat] = useState('')
  const [lista, setLista] = useState<Despesa[] | null>(null)
  const [comComprovante, setComComprovante] = useState<Set<string>>(new Set())
  const [aPagar, setAPagar] = useState<Despesa[]>([])
  const [editar, setEditar] = useState<Despesa | null | 'nova'>(null)

  const carregar = useCallback(async () => {
    const ref = mes + '-01'
    const [r, ab] = await Promise.all([
      supabase.from('despesas').select('*').gte('data', inicioMes(ref)).lte('data', fimMes(ref)).order('data', { ascending: false }),
      supabase.from('despesas').select('*').eq('pago', false).order('vencimento', { nullsFirst: false }),
    ])
    if (r.error) toast(erroMsg(r.error), 'erro')
    const ds = (r.data as Despesa[]) || []
    setLista(ds)
    setAPagar((ab.data as Despesa[]) || [])
    if (ds.length) {
      const { data } = await supabase.from('anexos').select('entidade_id').eq('entidade', 'despesa').in('entidade_id', ds.map(d => d.id))
      setComComprovante(new Set((data || []).map(a => a.entidade_id as string)))
    } else setComComprovante(new Set())
  }, [mes, toast])
  useEffect(() => { carregar() }, [carregar])

  async function marcarPaga(d: Despesa) {
    const { error } = await supabase.from('despesas').update({ pago: true, pago_em: hoje() }).eq('id', d.id)
    if (error) toast(erroMsg(error), 'erro'); else carregar()
  }

  const filtrada = (lista || []).filter(d => !cat || d.categoria === cat)
  const total = filtrada.reduce((s, d) => s + Number(d.valor), 0)
  const porCat = new Map<string, number>()
  for (const d of lista || []) porCat.set(d.categoria, (porCat.get(d.categoria) || 0) + Number(d.valor))
  const semComprovante = (lista || []).filter(d => !comComprovante.has(d.id)).length

  return (
    <div>
      <div className="pagina-cab">
        <h1>Despesas</h1>
        <div className="linha-botoes">
          <BotaoExportar nome={`despesas-${mes}`} linhas={filtrada} colunas={[
            ['Data', d => dataBR(d.data)], ['Descrição', d => d.descricao], ['Categoria', d => d.categoria], ['Fornecedor', d => d.fornecedor],
            ['Valor (R$)', d => num(d.valor)], ['Forma de pagamento', d => d.forma_pagamento ? FORMAS[d.forma_pagamento] || d.forma_pagamento : ''],
            ['Vencimento', d => dataBR(d.vencimento)], ['Paga', d => d.pago], ['Paga em', d => dataBR(d.pago_em)],
            ['Comprovante anexado', d => comComprovante.has(d.id)], ['Observações', d => d.observacoes],
          ]} />
          <button className="btn" onClick={() => setEditar('nova')}>+ Nova despesa</button>
        </div>
      </div>

      {aPagar.length > 0 && (
        <div className="caixa-destaque">
          <strong>Contas a pagar</strong>
          <ul className="lista-simples">
            {aPagar.map(d => {
              const dias = d.vencimento ? diasAte(d.vencimento) : null
              return (
                <li key={d.id}>
                  <button className="link" onClick={() => setEditar(d)}>{d.descricao}</button> · {brl(Number(d.valor))} ·{' '}
                  {dias == null ? 'sem vencimento' : dias < 0 ? <Badge tom="erro">Vencida há {-dias}d</Badge> : dias <= 3 ? <Badge tom="aviso">Vence {dataBR(d.vencimento)}</Badge> : `vence ${dataBR(d.vencimento)}`}
                  {' '}<button className="btn btn-sec btn-peq" onClick={() => marcarPaga(d)}>Marcar paga</button>
                </li>
              )
            })}
          </ul>
        </div>
      )}

      <div className="filtros">
        <Campo rotulo="Mês"><input type="month" value={mes} onChange={e => setMes(e.target.value)} /></Campo>
        <Campo rotulo="Categoria">
          <select value={cat} onChange={e => setCat(e.target.value)}>
            <option value="">Todas</option>
            {cad.categoriasDespesa.map(c => <option key={c.id}>{c.nome}</option>)}
          </select>
        </Campo>
      </div>

      {!lista ? <Carregando /> : lista.length === 0 ? <Vazio>Nenhuma despesa em {nomeMes(mes)}.</Vazio> : (
        <>
          <div className="resumo-linha">
            <span>Total {cat ? `em ${cat}` : `de ${nomeMes(mes)}`}: <b>{brl(total)}</b></span>
            {semComprovante > 0 && <Badge tom="aviso">{semComprovante} sem comprovante</Badge>}
          </div>
          {!cat && (
            <div className="chips" style={{ marginBottom: 12 }}>
              {[...porCat.entries()].sort((a, b) => b[1] - a[1]).map(([c, v]) => (
                <button key={c} className="chip" onClick={() => setCat(c)}>{c}: {brl(v)}</button>
              ))}
            </div>
          )}
          <div className="tabela-wrap">
            <table className="tabela">
              <thead><tr><th>Data</th><th>Descrição</th><th>Categoria</th><th>Fornecedor</th><th className="num">Valor</th><th>Situação</th><th>Comprovante</th></tr></thead>
              <tbody>
                {filtrada.map(d => (
                  <tr key={d.id} className="clicavel" onClick={() => setEditar(d)}>
                    <td>{dataBR(d.data)}</td><td>{d.descricao}</td><td>{d.categoria}</td><td>{d.fornecedor || '—'}</td>
                    <td className="num">{brl(Number(d.valor))}</td>
                    <td>{d.pago ? <Badge tom="ok">Paga</Badge> : <Badge tom="aviso">A pagar</Badge>}</td>
                    <td>{comComprovante.has(d.id) ? '📎' : <Badge tom="erro">Falta</Badge>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
      {editar && <FormDespesa d={editar === 'nova' ? null : editar} onClose={() => setEditar(null)} onSalvo={carregar} />}
    </div>
  )
}

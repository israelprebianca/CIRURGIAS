import { useCallback, useEffect, useState } from 'react'
import { supabase } from '../supabase'
import { BotaoExportar, num } from '../components/Exportar'
import { useApp } from '../app-context'
import type { Caixa as TCaixa } from '../types'
import { Badge, Campo, Carregando, Vazio, lerValor, useToast, valorTexto } from '../components/ui'
import { addDias, brl, dataBR, dataHoraBR, erroMsg, hoje } from '../util'

const CAMPOS = [['dinheiro', 'Dinheiro'], ['pix', 'Pix'], ['debito', 'Cartão débito'], ['credito', 'Cartão crédito']] as const
type Forma = typeof CAMPOS[number][0]

function FormCaixa({ existente, onSalvo }: { existente: TCaixa | null; onSalvo: () => void }) {
  const toast = useToast()
  const [f, setF] = useState<Record<Forma, string>>({
    dinheiro: valorTexto(existente?.dinheiro), pix: valorTexto(existente?.pix),
    debito: valorTexto(existente?.debito), credito: valorTexto(existente?.credito),
  })
  const [obs, setObs] = useState(existente?.observacoes || '')
  const [salvando, setSalvando] = useState(false)
  const total = CAMPOS.reduce((s, [k]) => s + (lerValor(f[k]) || 0), 0)

  async function salvar() {
    setSalvando(true)
    const reg = { dinheiro: lerValor(f.dinheiro) || 0, pix: lerValor(f.pix) || 0, debito: lerValor(f.debito) || 0, credito: lerValor(f.credito) || 0, observacoes: obs.trim() || null }
    const r = existente ? await supabase.from('caixa_fechamentos').update(reg).eq('id', existente.id) : await supabase.from('caixa_fechamentos').insert(reg)
    setSalvando(false)
    if (r.error) { toast(erroMsg(r.error), 'erro'); return }
    toast('Fechamento de caixa registrado'); onSalvo()
  }

  return (
    <div className="cartao">
      <strong>{existente ? 'Seu fechamento de hoje (pode corrigir até ser conferido)' : 'Fechamento de caixa de hoje'}</strong>
      <p className="mudo">Informe o que você <b>contou/conferiu</b> em cada forma de pagamento: dinheiro na gaveta, Pix no extrato e comprovantes da maquininha.</p>
      <div className="grade-4">
        {CAMPOS.map(([k, r]) => (
          <Campo key={k} rotulo={r}><input inputMode="decimal" placeholder="0,00" value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })} /></Campo>
        ))}
      </div>
      <Campo rotulo="Observações" largo><input value={obs} placeholder="Ex.: troco inicial de R$ 100; paciente pagará amanhã" onChange={e => setObs(e.target.value)} /></Campo>
      <div className="linha-botoes" style={{ marginTop: 10 }}>
        <button className="btn" disabled={salvando} onClick={salvar}>{existente ? 'Atualizar' : 'Registrar fechamento'} · {brl(total)}</button>
      </div>
    </div>
  )
}

interface Dia { data: string; fechamentos: TCaixa[]; lancado: Record<Forma, number> }

export function Caixa() {
  const { session, veFinanceiro, nomeUsuario } = useApp()
  const toast = useToast()
  const uid = session!.user.id
  const [meus, setMeus] = useState<TCaixa[] | null>(null)
  const [dias, setDias] = useState<Dia[] | null>(null)
  const [de, setDe] = useState(addDias(hoje(), -14))

  const carregar = useCallback(async () => {
    const { data } = await supabase.from('caixa_fechamentos').select('*').eq('usuario_id', uid).order('data', { ascending: false }).limit(10)
    setMeus((data as TCaixa[]) || [])
    if (!veFinanceiro) return
    const [fc, at] = await Promise.all([
      supabase.from('caixa_fechamentos').select('*').gte('data', de).order('data', { ascending: false }),
      supabase.from('atendimentos').select('data, valor, forma_pagamento').eq('tipo', 'particular').gte('data', de),
    ])
    const mapa = new Map<string, Dia>()
    const dia = (d: string) => {
      if (!mapa.has(d)) mapa.set(d, { data: d, fechamentos: [], lancado: { dinheiro: 0, pix: 0, debito: 0, credito: 0 } })
      return mapa.get(d)!
    }
    for (const f of (fc.data as TCaixa[]) || []) dia(f.data).fechamentos.push(f)
    for (const a of at.data || []) {
      const k = a.forma_pagamento as Forma
      if (k in dia(a.data).lancado) dia(a.data).lancado[k] += Number(a.valor)
    }
    setDias([...mapa.values()].sort((a, b) => b.data.localeCompare(a.data)))
  }, [uid, veFinanceiro, de])
  useEffect(() => { carregar() }, [carregar])

  async function conferir(d: Dia) {
    const ids = d.fechamentos.map(f => f.id)
    if (!ids.length) return
    const { error } = await supabase.from('caixa_fechamentos').update({ conferido: true }).in('id', ids)
    if (error) toast(erroMsg(error), 'erro'); else { toast('Dia marcado como conferido'); carregar() }
  }

  const deHoje = meus?.find(m => m.data === hoje()) || null

  return (
    <div>
      <div className="pagina-cab"><h1>Caixa do dia</h1></div>
      {!meus ? <Carregando /> : (deHoje?.conferido
        ? <div className="alerta alerta-ok">Seu fechamento de hoje já foi conferido pela gestão. ✓</div>
        : <FormCaixa key={deHoje?.id || 'novo'} existente={deHoje} onSalvo={carregar} />)}

      {veFinanceiro && (
        <>
          <div className="pagina-cab" style={{ marginTop: 24 }}>
            <h2>Conferência (visível só para gestor e financeiro)</h2>
            <div className="linha-botoes" style={{ alignItems: 'flex-end' }}>
              <Campo rotulo="Desde"><input type="date" value={de} onChange={e => setDe(e.target.value)} /></Campo>
              <BotaoExportar nome="conferencia-caixa" linhas={(dias || []).flatMap(d => CAMPOS.map(([k, r]) => {
                const inf = d.fechamentos.reduce((s, f) => s + Number(f[k]), 0)
                return { d, r, lanc: d.lancado[k], inf, tem: d.fechamentos.length > 0 }
              }))} colunas={[
                ['Data', x => dataBR(x.d.data)], ['Forma', x => x.r], ['Lançado no sistema (R$)', x => num(x.lanc)],
                ['Informado no caixa (R$)', x => x.tem ? num(x.inf) : ''], ['Diferença (R$)', x => x.tem ? num(x.inf - x.lanc) : ''],
                ['Fechado por', x => x.d.fechamentos.map(f => nomeUsuario(f.usuario_id)).join(', ')],
                ['Conferido', x => x.tem && x.d.fechamentos.every(f => f.conferido)],
                ['Observações', x => x.d.fechamentos.map(f => f.observacoes).filter(Boolean).join(' | ')],
              ]} />
            </div>
          </div>
          {!dias ? <Carregando /> : dias.length === 0 ? <Vazio>Sem movimento no período.</Vazio> : (
            <div className="tabela-wrap">
              <table className="tabela">
                <thead><tr><th>Data</th><th>Forma</th><th className="num">Lançado no sistema</th><th className="num">Informado no caixa</th><th className="num">Diferença</th><th></th></tr></thead>
                <tbody>
                  {dias.map(d => {
                    const informado = (k: Forma) => d.fechamentos.reduce((s, f) => s + Number(f[k]), 0)
                    const conferido = d.fechamentos.length > 0 && d.fechamentos.every(f => f.conferido)
                    return CAMPOS.map(([k, r], i) => {
                      const dif = informado(k) - d.lancado[k]
                      return (
                        <tr key={d.data + k} className={i === 0 ? 'linha-grupo' : ''}>
                          {i === 0 && <td rowSpan={4}>
                            <b>{dataBR(d.data)}</b>
                            <div className="mudo pequeno">{d.fechamentos.length ? d.fechamentos.map(f => `${nomeUsuario(f.usuario_id)} ${dataHoraBR(f.created_at)}`).join('; ') : 'sem fechamento'}</div>
                            {d.fechamentos.map(f => f.observacoes && <div key={f.id} className="pequeno">“{f.observacoes}”</div>)}
                          </td>}
                          <td>{r}</td>
                          <td className="num">{brl(d.lancado[k])}</td>
                          <td className="num">{d.fechamentos.length ? brl(informado(k)) : '—'}</td>
                          <td className="num">{d.fechamentos.length ? (Math.abs(dif) < 0.01 ? <Badge tom="ok">OK</Badge> : <Badge tom="erro">{dif > 0 ? '+' : ''}{brl(dif)}</Badge>) : '—'}</td>
                          {i === 0 && <td rowSpan={4}>{conferido ? <Badge tom="ok">Conferido</Badge> : d.fechamentos.length > 0 && <button className="btn btn-sec btn-peq" onClick={() => conferir(d)}>Marcar conferido</button>}</td>}
                        </tr>
                      )
                    })
                  })}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
    </div>
  )
}

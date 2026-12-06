import { useState } from 'react'

/* Gráficos simples em HTML/SVG, uma série por gráfico (cor única, rótulos diretos). */

export function Kpi({ rotulo, valor, sub, tom }: { rotulo: string; valor: string; sub?: React.ReactNode; tom?: 'ok' | 'erro' }) {
  return (
    <div className="kpi">
      <div className="kpi-rotulo">{rotulo}</div>
      <div className={`kpi-valor ${tom ? 'kpi-' + tom : ''}`}>{valor}</div>
      {sub && <div className="kpi-sub">{sub}</div>}
    </div>
  )
}

export function Variacao({ atual, anterior }: { atual: number; anterior: number }) {
  if (!anterior) return <span className="mudo">sem base no mês anterior</span>
  const v = (atual - anterior) / anterior * 100
  return <span className={v >= 0 ? 'txt-ok' : 'txt-erro'}>{v >= 0 ? '▲' : '▼'} {Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}% vs mês anterior</span>
}

/** Barras horizontais ordenadas, com valor escrito ao lado */
export function BarList({ itens, formatar, vazio = 'Sem dados no período.', extra }: {
  itens: { rotulo: string; valor: number; detalhe?: string }[]
  formatar: (v: number) => string
  vazio?: string
  extra?: (i: { rotulo: string; valor: number }) => React.ReactNode
}) {
  const max = Math.max(...itens.map(i => i.valor), 0)
  if (!itens.length || max === 0) return <div className="vazio pequeno">{vazio}</div>
  return (
    <div className="barlist" role="table">
      {itens.map(i => (
        <div key={i.rotulo} className="barlist-linha" role="row" title={`${i.rotulo}: ${formatar(i.valor)}${i.detalhe ? ' · ' + i.detalhe : ''}`}>
          <div className="barlist-rotulo" role="cell">{i.rotulo}</div>
          <div className="barlist-trilho" role="cell">
            <div className="barlist-barra" style={{ width: `${Math.max(1, i.valor / max * 100)}%` }} />
          </div>
          <div className="barlist-valor" role="cell">{formatar(i.valor)}{i.detalhe && <span className="mudo"> · {i.detalhe}</span>}{extra?.(i)}</div>
        </div>
      ))}
    </div>
  )
}

/** Colunas por dia do mês com tooltip ao passar o mouse (altura fixa, texto nítido) */
export function ColunasDia({ dias, formatar }: { dias: { dia: string; valor: number; qtd: number }[]; formatar: (v: number) => string }) {
  const [foco, setFoco] = useState<number | null>(null)
  const max = Math.max(...dias.map(d => d.valor), 0)
  if (max === 0) return <div className="vazio pequeno">Sem faturamento no período.</div>
  const passo = Math.pow(10, Math.floor(Math.log10(max)))
  const marca = Math.ceil(max / passo) * passo
  const f = foco != null ? dias[foco] : null
  return (
    <div className="colunas" role="img" aria-label="Faturamento por dia">
      <div className="colunas-area">
        {[1, 0.5].map(p => (
          <div key={p} className="colunas-grade" style={{ bottom: `${p * 100}%` }}><span>{formatar(marca * p)}</span></div>
        ))}
        {dias.map((d, i) => (
          <div key={d.dia} className="colunas-dia" onMouseEnter={() => setFoco(i)} onMouseLeave={() => setFoco(null)}>
            {d.valor > 0 && <div className={`coluna ${foco === i ? 'coluna-foco' : ''}`} style={{ height: `${d.valor / marca * 100}%` }} />}
          </div>
        ))}
        {f && (
          <div className="tooltip" style={{ left: `${((foco! + 0.5) / dias.length) * 100}%` }}>
            <b>{f.dia.slice(8)}/{f.dia.slice(5, 7)}</b><br />{formatar(f.valor)}<br /><span className="mudo">{f.qtd} lançamento(s)</span>
          </div>
        )}
      </div>
      <div className="colunas-eixo">
        {dias.map((d, i) => <span key={d.dia}>{i === 0 || (i + 1) % 5 === 0 ? Number(d.dia.slice(8)) : ''}</span>)}
      </div>
    </div>
  )
}

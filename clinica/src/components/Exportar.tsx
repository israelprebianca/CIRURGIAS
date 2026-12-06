import { hoje } from '../util'

type Valor = string | number | boolean | null | undefined
export type ColunaExport<T> = [rotulo: string, valor: (linha: T) => Valor]

/** Número no formato que o Excel em português entende (vírgula decimal, sem milhar). */
export const num = (v: number | string | null | undefined) =>
  v == null || v === '' ? '' : Number(v).toFixed(2).replace('.', ',')

function celula(v: Valor) {
  if (v == null) return ''
  const s = typeof v === 'boolean' ? (v ? 'Sim' : 'Não') : String(v) === '—' ? '' : String(v)
  return /[";\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Gera um CSV (separado por ponto e vírgula, com BOM) que abre direto no Excel e no Google Planilhas. */
export function baixarPlanilha<T>(nome: string, colunas: ColunaExport<T>[], linhas: T[]) {
  const csv = [colunas.map(c => celula(c[0])).join(';'), ...linhas.map(l => colunas.map(c => celula(c[1](l))).join(';'))].join('\r\n')
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `${nome}-${hoje()}.csv`
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export function BotaoExportar<T>({ nome, colunas, linhas, rotulo = 'Exportar planilha', className = 'btn btn-sec' }: {
  nome: string; colunas: ColunaExport<T>[]; linhas: T[] | null | undefined; rotulo?: string; className?: string
}) {
  return (
    <button type="button" className={className} disabled={!linhas || linhas.length === 0}
      title="Baixa um arquivo .csv que abre no Excel ou no Google Planilhas" onClick={() => baixarPlanilha(nome, colunas, linhas || [])}>
      ⬇ {rotulo}
    </button>
  )
}

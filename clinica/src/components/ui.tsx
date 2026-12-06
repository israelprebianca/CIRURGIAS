import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react'

/* ---------------- Toast ---------------- */
type TipoToast = 'ok' | 'erro' | 'aviso'
const ToastCtx = createContext<(msg: string, tipo?: TipoToast) => void>(() => {})
export const useToast = () => useContext(ToastCtx)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [itens, setItens] = useState<{ id: number; msg: string; tipo: TipoToast }[]>([])
  const mostrar = useCallback((msg: string, tipo: TipoToast = 'ok') => {
    const id = Date.now() + Math.random()
    setItens(i => [...i, { id, msg, tipo }])
    setTimeout(() => setItens(i => i.filter(x => x.id !== id)), tipo === 'erro' ? 6000 : 3500)
  }, [])
  return (
    <ToastCtx.Provider value={mostrar}>
      {children}
      <div className="toasts" role="status" aria-live="polite">
        {itens.map(t => <div key={t.id} className={`toast toast-${t.tipo}`}>{t.msg}</div>)}
      </div>
    </ToastCtx.Provider>
  )
}

/* ---------------- Modal ---------------- */
export function Modal({ titulo, onClose, children, largo, rodape }: {
  titulo: string; onClose: () => void; children: ReactNode; largo?: boolean; rodape?: ReactNode
}) {
  useEffect(() => {
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', h)
    document.body.classList.add('modal-aberto')
    return () => { window.removeEventListener('keydown', h); document.body.classList.remove('modal-aberto') }
  }, [onClose])
  return (
    <div className="modal-fundo" onMouseDown={e => { if (e.target === e.currentTarget) onClose() }}>
      <div className={`modal ${largo ? 'modal-largo' : ''}`} role="dialog" aria-modal="true" aria-label={titulo}>
        <div className="modal-cab">
          <h2>{titulo}</h2>
          <button className="btn-icone" onClick={onClose} aria-label="Fechar">✕</button>
        </div>
        <div className="modal-corpo">{children}</div>
        {rodape && <div className="modal-rodape">{rodape}</div>}
      </div>
    </div>
  )
}

/* ---------------- Campos ---------------- */
export function Campo({ rotulo, children, dica, largo }: { rotulo: string; children: ReactNode; dica?: string; largo?: boolean }) {
  return (
    <label className={`campo ${largo ? 'campo-largo' : ''}`}>
      <span className="campo-rotulo">{rotulo}</span>
      {children}
      {dica && <span className="campo-dica">{dica}</span>}
    </label>
  )
}

export function Vazio({ children }: { children: ReactNode }) {
  return <div className="vazio">{children}</div>
}

export function Carregando() {
  return <div className="carregando" aria-label="Carregando"><span /></div>
}

export function Badge({ tom = 'neutro', children }: { tom?: 'ok' | 'aviso' | 'erro' | 'info' | 'neutro'; children: ReactNode }) {
  return <span className={`badge badge-${tom}`}>{children}</span>
}

export function confirmar(msg: string) {
  return window.confirm(msg)
}

/** Converte "1.234,56" / "1234.56" / "1234,5" em número */
export function lerValor(s: string): number | null {
  const t = s.trim()
  if (!t) return null
  const n = Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)
  return Number.isFinite(n) ? n : null
}
export function valorTexto(n: number | null | undefined) {
  return n == null ? '' : Number(n).toFixed(2).replace('.', ',')
}

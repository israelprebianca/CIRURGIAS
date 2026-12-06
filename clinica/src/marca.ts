/** Identidade visual e textos de cada clínica (vêm de Configurações → Clínica). */

const hexRgb = (h: string) => {
  const m = /^#?([0-9a-f]{6})$/i.exec(h.trim())
  if (!m) return null
  const n = parseInt(m[1], 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const mistura = (rgb: number[], alvo: number, t: number) =>
  '#' + rgb.map(c => Math.round(c + (alvo - c) * t).toString(16).padStart(2, '0')).join('')

/** Aplica a cor principal da clínica em todo o sistema. */
export const COR_PADRAO = '#185FA5'

export function aplicarCor(cor: string | null | undefined) {
  cor = cor || COR_PADRAO
  const rgb = hexRgb(cor)
  if (!rgb) return
  const r = document.documentElement.style
  r.setProperty('--accent', '#' + rgb.map(c => c.toString(16).padStart(2, '0')).join(''))
  r.setProperty('--accent-hover', mistura(rgb, 0, 0.2))
  r.setProperty('--accent-bg', mistura(rgb, 255, 0.88))
  r.setProperty('--accent-text', mistura(rgb, 0, 0.4))
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', cor!)
}

/** Troca {clinica}, {medico}, {cidade} e outras variáveis pelo valor. */
export function preencherTexto(texto: string, vars: Record<string, string | null | undefined>) {
  return texto.replace(/\{(\w+)\}/g, (inteiro, k: string) => (vars[k] != null && vars[k] !== '' ? String(vars[k]) : inteiro))
}

/** Reduz uma imagem (logo) para no máximo `lado` px e devolve um data URL PNG. */
export function reduzirImagem(arquivo: File, lado = 256): Promise<string> {
  return new Promise((ok, erro) => {
    const img = new Image()
    img.onload = () => {
      const k = Math.min(1, lado / Math.max(img.width, img.height))
      const c = document.createElement('canvas')
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
      c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
      URL.revokeObjectURL(img.src)
      ok(c.toDataURL('image/png'))
    }
    img.onerror = () => erro(new Error('Imagem inválida'))
    img.src = URL.createObjectURL(arquivo)
  })
}

/** Nome do sistema (o mesmo para todas as clínicas): definido no Netlify por VITE_NOME_APP */
export const NOME_APP: string = import.meta.env.VITE_NOME_APP || 'Gestão da Clínica'

/** Logo da clínica (ou o símbolo padrão) */
export function LogoClinica({ logo, className }: { logo: string | null | undefined; className: string }) {
  return logo
    ? <img src={logo} alt="" className={className + ' logo-img'} />
    : <span className={className}>✚</span>
}

import { ShieldX } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'

/** Écran interdit au rôle de la personne (adresse tapée à la main, lien partagé…), affiché dans le cadre. */
export function AccesRefuse() {
  const { t } = useTranslation()
  return (
    <section className="flex flex-col items-center justify-center gap-3 py-16 text-center">
      <title>{`${t('accesRefuse.titre')} · Relnis`}</title>
      <ShieldX aria-hidden="true" className="size-10 text-muted-foreground" />
      <h1 className="text-2xl font-semibold">{t('accesRefuse.titre')}</h1>
      <p className="max-w-md text-muted-foreground">{t('accesRefuse.texte')}</p>
      <Link to="/" className="text-lien underline underline-offset-4">
        {t('accesRefuse.retour')}
      </Link>
    </section>
  )
}

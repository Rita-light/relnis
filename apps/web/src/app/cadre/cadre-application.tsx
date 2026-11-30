import { useState } from 'react'
import { Menu } from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router'
import { useSession } from '@/app/session/contexte-session'
import { ErreurFormulaire } from '@/shared/components/messages-formulaire'
import { SelecteurLangue } from '@/shared/components/selecteur-langue'
import { buttonVariants } from '@/shared/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/shared/ui/sheet'
import { MenuProfil } from './menu-profil'
import { Navigation } from './navigation'

/** Logo et nom de l'application, en haut du menu. */
function Marque() {
  return (
    <div className="flex items-center gap-2 px-5 py-4">
      <img src="/relnis-logo-fonce.svg" alt="" className="size-8" />
      <span className="text-lg font-semibold">Relnis</span>
    </div>
  )
}

/**
 * Cadre des écrans connectés : menu à gauche (replié derrière un bouton sur téléphone),
 * barre du haut (entreprise, langue, profil) et contenu de la page.
 */
export function CadreApplication() {
  const { t } = useTranslation()
  const { etat, deconnecter } = useSession()
  const [menuOuvert, setMenuOuvert] = useState(false)
  const [erreur, setErreur] = useState<unknown>(null)

  if (etat.statut !== 'connecte') return null // RoutePrivee garantit déjà la connexion
  const { utilisateur } = etat

  const quitter = () => {
    setErreur(null)
    deconnecter().catch(setErreur)
  }

  return (
    <div className="flex min-h-svh bg-background text-foreground">
      <a
        href="#contenu"
        className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring"
      >
        {t('cadre.allerAuContenu')}
      </a>

      <aside className="hidden w-64 shrink-0 flex-col bg-sidebar text-sidebar-foreground md:flex">
        <Marque />
        <Navigation />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center gap-2 border-b border-border bg-background px-3 py-2 sm:px-4">
          <Sheet open={menuOuvert} onOpenChange={setMenuOuvert}>
            <SheetTrigger
              aria-label={t('cadre.menu.ouvrir')}
              className={cn(buttonVariants({ variant: 'ghost', size: 'icon' }), 'md:hidden')}
            >
              <Menu aria-hidden="true" />
            </SheetTrigger>
            <SheetContent libelleFermer={t('cadre.menu.fermer')} className="bg-sidebar text-sidebar-foreground">
              <SheetTitle className="sr-only">{t('cadre.menu.titre')}</SheetTitle>
              <Marque />
              <Navigation onNaviguer={() => setMenuOuvert(false)} />
            </SheetContent>
          </Sheet>
          <span className="truncate font-semibold">{utilisateur.entreprise.nom}</span>
          <SelecteurLangue className="ml-auto" />
          <MenuProfil utilisateur={utilisateur} deconnecter={quitter} />
        </header>

        <main id="contenu" tabIndex={-1} className="flex-1 p-4 outline-none sm:p-6">
          <ErreurFormulaire erreur={erreur} />
          <Outlet />
        </main>
      </div>
    </div>
  )
}

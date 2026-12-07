import { useEffect, useId, useRef, useState, type KeyboardEvent, type Ref } from 'react'
import { LoaderCircle, ScanBarcode } from 'lucide-react'
import { cn } from 'cn'
import { useTranslation } from 'react-i18next'
import { usePeut } from '@/app/session/contexte-session'
import type { LigneArticle, PageArticles } from '@/features/articles/types'
import { appelerApi } from '@/shared/lib/api'
import { Input } from '@/shared/ui/input'

/** L'article choisi : ce que la saisie d'un mouvement en a besoin. */
export type ArticleChoisi = Pick<LigneArticle, 'id' | 'sku' | 'nom'> & { uniteBase: { symbole: string } }

/** Attente après la dernière touche avant de chercher (une douchette tape bien plus vite). */
export const DELAI_ARTICLE = 250
const libelle = (a: ArticleChoisi) => `${a.nom} (${a.sku})`

/**
 * Champ « Article » (motif combobox de l'ARIA) : on tape un nom, un SKU ou un code-barres, la liste suit.
 * Entrée ne choisit qu'une correspondance exacte (option choisie aux flèches, code-barres, ou SKU) :
 * une douchette tape le code puis Entrée, et ne doit jamais prendre « le premier qui ressemble ».
 */
export function ChoixArticle({
  id,
  valeur,
  onChange,
  apresScan,
  refChamp,
  invalide,
  descriptionIds,
}: {
  id: string
  valeur: ArticleChoisi | null
  onChange: (article: ArticleChoisi | null) => void
  apresScan: () => void // article trouvé par Entrée : on passe au champ suivant
  refChamp?: Ref<HTMLInputElement>
  invalide?: boolean
  descriptionIds?: string
}) {
  const { t } = useTranslation()
  const idListe = useId()
  const [texte, setTexte] = useState(valeur ? libelle(valeur) : '')
  const [valeurSuivie, setValeurSuivie] = useState(valeur)
  const [resultats, setResultats] = useState<LigneArticle[] | null>(null)
  const [ouverte, setOuverte] = useState(false)
  const [active, setActive] = useState(-1) // option choisie aux flèches ; -1 : aucune
  const [recherche, setRecherche] = useState(false)
  // Entrée sans résultat choisi : rien d'exact, ou un article archivé (qu'on ne choisit pas).
  const [refus, setRefus] = useState<{ archive?: LigneArticle } | null>(null)
  const peutRestaurer = usePeut('articles.gerer')
  // Change à chaque frappe ou choix : une recherche exacte partie avant est alors périmée.
  const tour = useRef(0)

  // Valeur changée d'ailleurs (nouvelle saisie remise à zéro) : le champ suit.
  if (valeur !== valeurSuivie) {
    setValeurSuivie(valeur)
    if (valeur) setTexte(libelle(valeur))
    else if (valeurSuivie) setTexte('')
  }

  const cherche = texte.trim()
  useEffect(() => {
    if (!ouverte || !cherche) return
    let abandonnee = false
    const minuterie = setTimeout(() => {
      setRecherche(true)
      appelerApi<PageArticles>(`/articles?${new URLSearchParams({ recherche: cherche, parPage: '25' })}`)
        .then((page) => !abandonnee && setResultats(page.articles))
        .catch(() => !abandonnee && setResultats([]))
        .finally(() => !abandonnee && setRecherche(false))
    }, DELAI_ARTICLE)
    return () => {
      abandonnee = true
      clearTimeout(minuterie)
    }
  }, [cherche, ouverte])

  const choisir = (article: ArticleChoisi) => {
    tour.current += 1
    onChange(article)
    setValeurSuivie(article)
    setTexte(libelle(article))
    setOuverte(false)
    setActive(-1)
    setRefus(null)
  }

  /**
   * Entrée sans option choisie : le code-barres exact, puis le SKU exact, archivés compris pour pouvoir
   * le dire (un archivé n'est jamais choisi : l'API le refuserait). Réponse ignorée si on a retapé entre-temps.
   */
  const chercherExact = async () => {
    const depart = tour.current
    const exacte = async (parametres: Record<string, string>) =>
      (await appelerApi<PageArticles>(`/articles?${new URLSearchParams({ ...parametres, archives: 'true' })}`)).articles
    setRecherche(true)
    try {
      const parCode = await exacte({ codeBarres: cherche })
      const trouve =
        (parCode.length === 1 ? parCode[0] : undefined) ??
        (await exacte({ recherche: cherche })).find((a) => a.sku === cherche.toUpperCase())
      if (tour.current !== depart) return
      if (!trouve) setRefus({})
      else if (trouve.archive) setRefus({ archive: trouve })
      else {
        choisir(trouve)
        apresScan()
      }
    } catch {
      if (tour.current === depart) setRefus({})
    } finally {
      setRecherche(false)
    }
  }

  const options = ouverte && cherche ? (resultats ?? []) : []
  const clavier = (e: KeyboardEvent<HTMLInputElement>) => {
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !valeur) {
      // Un article déjà choisi : retaper pour chercher (« Nom (SKU) » ne trouverait rien).
      e.preventDefault()
      setOuverte(true)
      if (options.length > 0) {
        const pas = e.key === 'ArrowDown' ? 1 : -1
        setActive((i) => (i + pas + options.length) % options.length)
      }
    } else if (e.key === 'Enter') {
      e.preventDefault() // jamais d'envoi du formulaire depuis ce champ
      if (active >= 0 && options[active]) choisir(options[active])
      else if (cherche && !valeur) void chercherExact()
    } else if (e.key === 'Escape' && ouverte) {
      e.stopPropagation() // ferme la liste, pas le panneau
      setOuverte(false)
      setActive(-1)
    }
  }

  const etat = recherche
    ? t('mouvements.saisie.recherche')
    : refus?.archive
      ? `${t('mouvements.saisie.articleArchive', { article: libelle(refus.archive) })}${
          peutRestaurer ? ` ${t('mouvements.saisie.articleArchiveRestaurer')}` : ''
        }`
      : refus
        ? t('mouvements.saisie.articleIntrouvable', { texte: cherche })
        : ouverte && cherche && resultats
          ? t('mouvements.saisie.articlesTrouves', { nombre: resultats.length })
          : ''

  return (
    <div className="relative">
      <ScanBarcode
        aria-hidden="true"
        className="pointer-events-none absolute top-2 left-2.5 size-4 text-muted-foreground"
      />
      <Input
        id={id}
        ref={refChamp}
        role="combobox"
        autoComplete="off"
        aria-autocomplete="list"
        aria-expanded={options.length > 0}
        aria-controls={idListe}
        aria-activedescendant={active >= 0 && options[active] ? `${idListe}-${active}` : undefined}
        aria-invalid={invalide || !!refus}
        aria-describedby={descriptionIds}
        className="pl-8"
        value={texte}
        onChange={(e) => {
          tour.current += 1
          setTexte(e.target.value)
          setOuverte(true)
          setActive(-1)
          setRefus(null)
          setResultats(null)
          if (valeur) {
            onChange(null) // on retape : l'article choisi ne vaut plus
            setValeurSuivie(null)
          }
        }}
        onKeyDown={clavier}
        onBlur={() => setOuverte(false)}
      />
      {recherche && (
        <LoaderCircle
          aria-hidden="true"
          className="absolute top-2 right-2.5 size-4 animate-spin text-muted-foreground motion-reduce:animate-none"
        />
      )}
      <ul
        id={idListe}
        role="listbox"
        aria-label={t('mouvements.saisie.articlesProposes')}
        className={cn(
          'mt-1 max-h-64 overflow-y-auto rounded-md border border-border/60 bg-popover text-sm shadow-md',
          options.length === 0 && 'hidden',
        )}
      >
        {options.map((article, i) => (
          <li
            key={article.id}
            id={`${idListe}-${i}`}
            role="option"
            aria-selected={i === active}
            className={cn('flex cursor-pointer flex-col px-3 py-2', i === active && 'bg-accent')}
            onMouseDown={(e) => e.preventDefault()} // le champ garde le focus
            onClick={() => choisir(article)}
          >
            <span>{article.nom}</span>
            <span className="font-mono text-xs text-muted-foreground">{article.sku}</span>
          </li>
        ))}
      </ul>
      <p aria-live="polite" className={cn('mt-1 text-xs', refus ? 'text-destructive' : 'text-muted-foreground')}>
        {etat}
      </p>
    </div>
  )
}

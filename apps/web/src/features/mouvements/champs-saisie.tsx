import { TriangleAlert } from 'lucide-react'
import { useFormContext, useWatch } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { FicheArticle } from '@/features/articles/types'
import { ErreurChamp } from '@/shared/components/messages-formulaire'
import { SelectNatif } from '@/shared/components/select-natif'
import { formaterQuantite, nombreSaisi } from '@/shared/lib/montants'
import { Field, FieldDescription, FieldLabel } from '@/shared/ui/field'
import { Input } from '@/shared/ui/input'
import { FORMAT_COUT, FORMAT_QUANTITE_SAISIE, multiplier, tombeJuste } from './regles'
import { messageDe, unitesDe, type Valeurs } from './saisie'

// Champs du formulaire de saisie, sortis du panneau : ils lisent le formulaire par useFormContext.

/** Une liste sans choix possible bloque la saisie : on le dit, avec le chemin pour la remplir si on en a le droit. */
export function ListeVide({ texte, lien, libelleLien }: { texte: string; lien: string | null; libelleLien: string }) {
  const { t } = useTranslation()
  return (
    <p className="flex flex-wrap items-start gap-x-1 text-sm text-muted-foreground">
      <TriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-alerte-foreground" />
      <span>{texte}</span>
      {lien ? (
        <Link to={lien} className="text-lien underline-offset-2 hover:underline">
          {libelleLien}
        </Link>
      ) : (
        <span>{t('mouvements.saisie.demanderAdministrateur')}</span>
      )}
    </p>
  )
}

/** Quantité et unité : la conversion (« Soit 75 pc »), refusée si elle ne tombe pas juste ; le disponible en sortie. */
export function ChampQuantite({
  fiche,
  symboleBase,
  disponible,
}: {
  fiche: FicheArticle | null
  symboleBase: string
  disponible: string | null // en unité de base ; null : pas une sortie
}) {
  const { t, i18n } = useTranslation()
  const langue = i18n.resolvedLanguage ?? 'fr'
  const {
    register,
    control,
    formState: { errors },
  } = useFormContext<Valeurs>()
  const [quantite, uniteId] = useWatch({ control, name: ['quantite', 'uniteId'] })

  const unites = unitesDe(fiche, symboleBase)
  const unite = unites.find((u) => u.id === uniteId)
  const quantiteNette = nombreSaisi(quantite)
  const enBase =
    unite && unite.id !== '' && FORMAT_QUANTITE_SAISIE.test(quantiteNette)
      ? multiplier(quantiteNette, unite.facteur)
      : null
  const enUniteDeBase = (q: string) => `${formaterQuantite(q, langue)} ${symboleBase}`
  // Facteur (4 décimales) et conversion inexacte : écrits en entier, sans l'arrondi des quantités.
  const exact = (n: string) =>
    new Intl.NumberFormat(langue.startsWith('fr') ? 'fr-CA' : 'en-CA', { maximumFractionDigits: 7 }).format(Number(n))

  return (
    <div className="grid gap-5 sm:grid-cols-[1fr_12rem]">
      <Field data-invalid={!!errors.quantite}>
        <FieldLabel htmlFor="mouvement-quantite">{t('mouvements.saisie.quantite')}</FieldLabel>
        <Input
          id="mouvement-quantite"
          inputMode="decimal"
          autoComplete="off"
          aria-invalid={!!errors.quantite}
          aria-describedby="mouvement-quantite-aide"
          {...register('quantite', {
            validate: {
              format: (q) => FORMAT_QUANTITE_SAISIE.test(nombreSaisi(q)),
              juste: (q) => !enBase || tombeJuste(multiplier(nombreSaisi(q), unite?.facteur ?? '1')),
            },
          })}
        />
        <div id="mouvement-quantite-aide" className="flex flex-col gap-0.5 text-sm text-muted-foreground">
          {enBase && tombeJuste(enBase) && (
            <span>{t('mouvements.saisie.enBase', { quantite: enUniteDeBase(enBase) })}</span>
          )}
          {disponible !== null && (
            <span>{t('mouvements.saisie.disponible', { quantite: enUniteDeBase(disponible) })}</span>
          )}
        </div>
        <ErreurChamp
          erreur={errors.quantite}
          message={messageDe(errors.quantite, {
            format: t('mouvements.saisie.quantiteInvalide'),
            juste: t('mouvements.saisie.conversionInexacte', {
              quantite: enBase ? `${exact(enBase)} ${symboleBase}` : '',
            }),
          })}
        />
      </Field>
      <Field data-invalid={!!errors.uniteId}>
        <FieldLabel htmlFor="mouvement-unite">{t('mouvements.saisie.unite')}</FieldLabel>
        <SelectNatif
          id="mouvement-unite"
          disabled={unites.length <= 1}
          aria-invalid={!!errors.uniteId}
          {...register('uniteId')}
        >
          {unites.length === 0 ? (
            <option value="">{symboleBase || '—'}</option>
          ) : (
            unites.map((u) => (
              <option key={u.id} value={u.id}>
                {u.id === ''
                  ? `${u.nom} (${u.symbole})`
                  : t('mouvements.saisie.uniteConvertie', {
                      nom: u.nom,
                      symbole: u.symbole,
                      facteur: exact(u.facteur),
                      base: symboleBase,
                    })}
              </option>
            ))
          )}
        </SelectNatif>
        <ErreurChamp erreur={errors.uniteId} message={errors.uniteId?.message || undefined} />
      </Field>
    </div>
  )
}

/** Coût pour l'unité saisie, dans la devise de l'entreprise (entrée, stock initial, hausse sans coût connu). */
export function ChampCout({ symbole, devise }: { symbole: string; devise: string }) {
  const { t } = useTranslation()
  const {
    register,
    formState: { errors },
  } = useFormContext<Valeurs>()

  return (
    <Field data-invalid={!!errors.coutUnitaire}>
      <FieldLabel htmlFor="mouvement-cout">
        {t('mouvements.saisie.cout', { unite: symbole || t('mouvements.saisie.uniteSaisie') })}
      </FieldLabel>
      <div className="relative sm:max-w-xs">
        <Input
          id="mouvement-cout"
          inputMode="decimal"
          autoComplete="off"
          className="pr-12"
          aria-invalid={!!errors.coutUnitaire}
          aria-describedby="mouvement-cout-aide"
          {...register('coutUnitaire', {
            validate: {
              requis: (c) => c.trim() !== '',
              format: (c) => FORMAT_COUT.test(nombreSaisi(c)),
            },
          })}
        />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 right-2.5 -translate-y-1/2 text-sm text-muted-foreground"
        >
          {devise}
        </span>
      </div>
      <FieldDescription id="mouvement-cout-aide">{t('mouvements.saisie.coutAide', { devise })}</FieldDescription>
      <ErreurChamp
        erreur={errors.coutUnitaire}
        message={messageDe(errors.coutUnitaire, {
          requis: t('validation.requis'),
          format: t('mouvements.saisie.coutInvalide'),
        })}
      />
    </Field>
  )
}

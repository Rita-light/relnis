// Mêmes listes et règles que l'API (apps/api/src/entreprise/parametres.ts, src/commun/montants.ts) :
// une erreur s'affiche avant même l'envoi. Libellés : parametres.* dans locales.

/** Provinces et territoires du Canada. */
export const REGIONS = ['AB', 'BC', 'MB', 'NB', 'NL', 'NS', 'NT', 'NU', 'ON', 'PE', 'QC', 'SK', 'YT'] as const

/** Fuseaux horaires du Canada, d'est en ouest. */
export const FUSEAUX_HORAIRES = [
  'America/St_Johns',
  'America/Halifax',
  'America/Toronto',
  'America/Winnipeg',
  'America/Regina',
  'America/Edmonton',
  'America/Vancouver',
  'America/Whitehorse',
] as const

export const DEVISES = ['CAD', 'USD', 'EUR'] as const
export const METHODES = ['COUT_MOYEN', 'PEPS'] as const

/** Paramètres renvoyés par GET et PATCH /entreprise. */
export interface ParametresEntreprise {
  id: string
  nom: string
  adresse: string | null
  pays: string
  region: (typeof REGIONS)[number]
  langue: string
  fuseauHoraire: (typeof FUSEAUX_HORAIRES)[number]
  devise: (typeof DEVISES)[number]
  methodeValorisation: (typeof METHODES)[number]
  seuilApprobation: string // montant en texte (« 100.00 »)
  stockNegatifAutorise: boolean
  finExerciceMois: number
  finExerciceJour: number
}

/** Montant positif, au plus 2 décimales, avec un point (forme envoyée à l'API). */
export const FORMAT_MONTANT = /^\d{1,10}(\.\d{1,2})?$/

/** Montant tapé (« 250,5 » ou « 250.5 ») : la virgule devient un point, comme l'attend l'API. */
export const montantSaisi = (saisie: string) => saisie.trim().replace(',', '.')

/** Montant reçu (« 250.50 ») : avec la virgule en français (« 250,50 »). */
export const montantAffiche = (montant: string, langue: string) =>
  langue.startsWith('fr') ? montant.replace('.', ',') : montant

// Février : 28, car le 29 n'existe pas chaque année (même règle que l'API).
const JOURS_PAR_MOIS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]

/** Nombre de jours proposés pour ce mois (1 à 12). */
export const joursDuMois = (mois: number) => JOURS_PAR_MOIS[mois - 1] ?? 31

/** Les 12 mois écrits dans la langue de l'interface (« janvier », « January »…). */
export const nomsDesMois = (langue: string) => {
  const format = new Intl.DateTimeFormat(langue, { month: 'long', timeZone: 'UTC' })
  return Array.from({ length: 12 }, (_, i) => format.format(Date.UTC(2001, i, 1)))
}

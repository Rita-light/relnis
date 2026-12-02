// Montants et quantités : en texte avec un point dans l'API (« 250.50 »), avec la virgule en français à l'écran.

/** Montant positif, au plus 2 décimales, avec un point (forme envoyée à l'API, même règle qu'elle). */
export const FORMAT_MONTANT = /^\d{1,10}(\.\d{1,2})?$/

/** Nombre tapé (« 250,5 » ou « 250.5 ») : sans espaces autour, la virgule devient un point, comme l'attend l'API. */
export const nombreSaisi = (saisie: string) => saisie.trim().replace(',', '.')

/** Nombre reçu (« 250.50 ») : avec la virgule en français (« 250,50 »), pour un champ à modifier. */
export const nombreAffiche = (nombre: string, langue: string) =>
  langue.startsWith('fr') ? nombre.replace('.', ',') : nombre

/**
 * Montant reçu de l'API (« 1.50 ») écrit pour la lecture, avec la devise de l'entreprise :
 * « 1,50 $ » en français, « $1.50 » en anglais ; une autre devise est précisée (« 1,50 $ US »).
 */
export const formaterPrix = (montant: string, devise: string, langue: string) =>
  new Intl.NumberFormat(langue.startsWith('fr') ? 'fr-CA' : 'en-CA', { style: 'currency', currency: devise }).format(
    Number(montant),
  )

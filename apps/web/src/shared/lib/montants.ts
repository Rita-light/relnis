// Montants et quantités : en texte avec un point dans l'API (« 250.50 »), avec la virgule en français à l'écran.

/** Montant positif, au plus 2 décimales, avec un point (forme envoyée à l'API, même règle qu'elle). */
export const FORMAT_MONTANT = /^\d{1,10}(\.\d{1,2})?$/
/** Quantité d'un mouvement : plus grande que 0, 3 décimales au plus (règle de l'API). */
export const FORMAT_QUANTITE_SAISIE = /^(?=.*[1-9])\d{1,11}(\.\d{1,3})?$/
/** Coût unitaire d'un mouvement : 6 décimales au plus (règle de l'API). */
export const FORMAT_COUT = /^\d{1,12}(\.\d{1,6})?$/

/** Nombre tapé (« 250,5 » ou « 250.5 ») : sans espaces autour, la virgule devient un point, comme l'attend l'API. */
export const nombreSaisi = (saisie: string) => saisie.trim().replace(',', '.')

/** Nombre reçu (« 250.50 ») : avec la virgule en français (« 250,50 »), pour un champ à modifier. */
export const nombreAffiche = (nombre: string, langue: string) =>
  langue.startsWith('fr') ? nombre.replace('.', ',') : nombre

/** Quantité reçue de l'API (« 1234.5 ») écrite pour la lecture : « 1 234,5 » en français. */
export const formaterQuantite = (quantite: string, langue: string) =>
  new Intl.NumberFormat(langue.startsWith('fr') ? 'fr-CA' : 'en-CA', { maximumFractionDigits: 3 }).format(
    Number(quantite),
  )

/** « +75 pc (3 bte) » : quantité d'un mouvement, signée en unité de base, et la saisie si elle était dans une autre unité. */
export function texteQuantite(
  m: { quantite: string; quantiteSaisie: string; uniteSaisie: { symbole: string } },
  symboleBase: string,
  langue: string,
): string {
  const signe = Number(m.quantite) > 0 ? '+' : '−'
  const enBase = `${signe}${formaterQuantite(m.quantite.replace('-', ''), langue)} ${symboleBase}`
  return m.uniteSaisie.symbole === symboleBase
    ? enBase
    : `${enBase} (${formaterQuantite(m.quantiteSaisie, langue)} ${m.uniteSaisie.symbole})`
}

/**
 * Montant reçu de l'API (« 1.50 ») écrit pour la lecture, avec la devise de l'entreprise :
 * « 1,50 $ » en français, « $1.50 » en anglais ; une autre devise est précisée (« 1,50 $ US »).
 */
export const formaterPrix = (montant: string, devise: string, langue: string) =>
  new Intl.NumberFormat(langue.startsWith('fr') ? 'fr-CA' : 'en-CA', { style: 'currency', currency: devise }).format(
    Number(montant),
  )

/**
 * Montant reçu de l'API (« 1.50 ») écrit pour la lecture, avec la devise de l'entreprise :
 * « 1,50 $ » en français, « $1.50 » en anglais ; une autre devise est précisée (« 1,50 $ US »).
 */
export const formaterPrix = (montant: string, devise: string, langue: string) =>
  new Intl.NumberFormat(langue.startsWith('fr') ? 'fr-CA' : 'en-CA', { style: 'currency', currency: devise }).format(
    Number(montant),
  )

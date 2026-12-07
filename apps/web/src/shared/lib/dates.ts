/** Date et heure d'un instant (ISO de l'API), dans le fuseau de l'entreprise : « 3 déc. 2026, 14 h 05 ». */
export const formaterDateHeure = (iso: string, fuseau: string, langue: string) =>
  new Intl.DateTimeFormat(langue.startsWith('fr') ? 'fr-CA' : 'en-CA', {
    timeZone: fuseau,
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(iso))

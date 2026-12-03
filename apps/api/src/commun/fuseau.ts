/** Décalage (ms) d'un fuseau à un instant donné : heure locale − heure UTC. */
function decalage(instant: number, fuseau: string) {
  const parties = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: fuseau,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    })
      .formatToParts(instant)
      .map((p) => [p.type, Number(p.value)]),
  );
  const local = Date.UTC(
    parties.year,
    parties.month - 1,
    parties.day,
    parties.hour,
    parties.minute,
    parties.second,
  );
  return local - Math.floor(instant / 1000) * 1000;
}

/** L'instant où commence un jour (« 2026-12-03 ») dans le fuseau de l'entreprise, heure d'été comprise. */
export function debutDuJour(jour: string, fuseau: string) {
  const [annee, mois, date] = jour.split('-').map(Number);
  const minuitUtc = Date.UTC(annee, mois - 1, date);
  // Deux passes : le décalage peut changer autour de minuit les jours de changement d'heure.
  const premier = minuitUtc - decalage(minuitUtc, fuseau);
  return new Date(minuitUtc - decalage(premier, fuseau));
}

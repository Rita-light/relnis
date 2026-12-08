import { Prisma } from '../generated/prisma/client.js';

type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

/** Coût unitaire : 6 décimales (10 $ pour 3 pièces = 3,333333 $). */
export const arrondirCout = (d: Decimal) =>
  d.toDecimalPlaces(6, Decimal.ROUND_HALF_UP);
/** Montant : au cent. */
export const arrondirMontant = (d: Decimal) =>
  d.toDecimalPlaces(2, Decimal.ROUND_HALF_UP);

/**
 * Coût moyen après une entrée. Stock total de 0 ou moins avant : le coût de l'entrée, et un écart
 * pour les unités reprises (sorties au coût d'alors, remplacées au coût de l'entrée).
 */
export function entreeCoutMoyen(p: {
  totalAvant: Decimal;
  coutMoyen: Decimal;
  quantite: Decimal;
  cout: Decimal;
}) {
  if (p.totalAvant.gt(0)) {
    const total = p.totalAvant.plus(p.quantite);
    const valeur = p.totalAvant
      .times(p.coutMoyen)
      .plus(p.quantite.times(p.cout));
    return {
      coutMoyen: arrondirCout(valeur.div(total)),
      ecart: new Decimal(0),
    };
  }
  const reprises = Decimal.min(p.quantite, p.totalAvant.neg());
  return {
    coutMoyen: p.cout,
    ecart: arrondirMontant(reprises.times(p.cout.minus(p.coutMoyen))),
  };
}

/**
 * Coût moyen après l'annulation d'une entrée : ses unités repartent à leur coût d'origine.
 * Plus de stock, ou une valeur restante négative : le coût moyen reste, et l'écart garde la
 * différence (quantité × (coût moyen − coût d'origine)). Invariant : somme des valeurs − somme
 * des écarts = stock × coût moyen.
 */
export function retraitCoutMoyen(p: {
  totalAvant: Decimal;
  coutMoyen: Decimal;
  quantite: Decimal;
  cout: Decimal;
}) {
  const totalApres = p.totalAvant.minus(p.quantite);
  const valeurApres = p.totalAvant
    .times(p.coutMoyen)
    .minus(p.quantite.times(p.cout));
  if (totalApres.gt(0) && valeurApres.gte(0)) {
    return {
      coutMoyen: arrondirCout(valeurApres.div(totalApres)),
      ecart: new Decimal(0),
    };
  }
  return {
    coutMoyen: p.coutMoyen,
    ecart: arrondirMontant(p.quantite.times(p.coutMoyen.minus(p.cout))),
  };
}

/** Une couche PEPS : quantité restante (négative : à combler) et son coût. */
export interface Couche {
  id: string;
  restante: Decimal;
  cout: Decimal;
}

/** Ce qu'un mouvement prend dans une couche (ou y comble), au coût de la couche. */
export interface Prise {
  coucheId: string;
  quantite: Decimal;
  cout: Decimal;
}

/** Sortie PEPS : prend dans les couches, la plus ancienne d'abord ; ce qui reste manque (stock négatif). */
export function consommer(couches: Couche[], quantite: Decimal) {
  const prises: Prise[] = [];
  let reste = quantite;
  for (const couche of couches) {
    if (reste.isZero()) break;
    const prise = Decimal.min(reste, couche.restante);
    if (prise.lte(0)) continue;
    prises.push({ coucheId: couche.id, quantite: prise, cout: couche.cout });
    reste = reste.minus(prise);
  }
  return { prises, manque: reste };
}

/**
 * Entrée PEPS : comble d'abord les couches négatives, la plus ancienne d'abord. Écart : unités
 * comblées × (coût de l'entrée − coût auquel elles étaient sorties).
 */
export function combler(negatives: Couche[], quantite: Decimal, cout: Decimal) {
  const prises: Prise[] = [];
  let reste = quantite;
  let ecart = new Decimal(0);
  for (const couche of negatives) {
    if (reste.isZero()) break;
    const prise = Decimal.min(reste, couche.restante.neg());
    if (prise.lte(0)) continue;
    prises.push({ coucheId: couche.id, quantite: prise, cout: couche.cout });
    ecart = ecart.plus(prise.times(cout.minus(couche.cout)));
    reste = reste.minus(prise);
  }
  return { prises, reste, ecart: arrondirMontant(ecart) };
}

/** Valeur exacte des prises (somme des quantités × coûts). */
export const valeurDesPrises = (prises: Prise[]) =>
  prises.reduce(
    (total, p) => total.plus(p.quantite.times(p.cout)),
    new Decimal(0),
  );

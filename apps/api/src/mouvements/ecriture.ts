import { HttpStatus } from '@nestjs/common';
import { ErreurApi } from '../commun/erreur-api.js';
import { Prisma } from '../generated/prisma/client.js';
import { verrouiller } from '../prisma/verrou.js';
import { arrondirCout } from './valorisation.js';

// Morceaux communs à l'écriture d'un mouvement, d'un transfert et d'une annulation (dans leur transaction).

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

// Au-delà, les colonnes déborderaient (erreur 500) : refusé avec un code clair.
export const QUANTITE_MAX = new Decimal('1e11'); // Decimal(14, 3)
const MONTANT_MAX = new Decimal('1e12'); // valeur Decimal(14, 2), coût Decimal(18, 6)

export const refus = (
  statut: HttpStatus,
  code: string,
  message: string,
  details?: Record<string, unknown>,
) => new ErreurApi(statut, code, message, details);

export const quantiteTropGrande = () =>
  refus(HttpStatus.BAD_REQUEST, 'QUANTITE_TROP_GRANDE', 'Quantité trop grande');

/** Les montants d'un mouvement, refusés s'ils ne tiennent pas dans leurs colonnes. */
export const borner = <
  T extends {
    coutUnitaire: Decimal;
    valeur: Decimal;
    ecartRegularisation?: Decimal;
  },
>(
  donnees: T,
) => {
  const montants = [
    donnees.coutUnitaire,
    donnees.valeur,
    donnees.ecartRegularisation,
  ];
  if (montants.some((m) => m?.abs().gte(MONTANT_MAX))) {
    throw refus(
      HttpStatus.BAD_REQUEST,
      'MONTANT_TROP_GRAND',
      'Coût ou valeur trop grand',
    );
  }
  return donnees;
};

/** Verrou partagé sur l'entreprise : un changement des réglages attend la fin de ce mouvement (ou l'inverse). */
export async function verrouillerEntreprise(tx: Tx, entrepriseId: string) {
  const [entreprise] = await tx.$queryRaw<
    {
      methodeValorisation: string;
      stockNegatifAutorise: boolean;
      fuseauHoraire: string;
    }[]
  >`
    SELECT methode_valorisation AS "methodeValorisation", stock_negatif_autorise AS "stockNegatifAutorise",
           fuseau_horaire AS "fuseauHoraire"
    FROM entreprises WHERE id = ${entrepriseId}::uuid FOR SHARE`;
  return entreprise;
}

/**
 * Verrouille l'article (toute écriture de son stock ou de son coût passe après), puis le lit : actif
 * seulement, sauf pour une annulation (on corrige l'historique d'un article archivé, sans le restaurer).
 */
export async function verrouillerArticle(
  tx: Tx,
  articleId: string,
  { archiveAccepte = false } = {},
) {
  await verrouiller(tx, `stock:${articleId}`);
  const article = await tx.article.findUnique({
    where: { id: articleId },
    select: {
      archive: true,
      uniteBaseId: true,
      conversions: { select: { uniteId: true, facteur: true } },
    },
  });
  if (!article || (article.archive && !archiveAccepte)) {
    throw refus(
      HttpStatus.BAD_REQUEST,
      'ARTICLE_INVALIDE',
      'Article introuvable ou archivé',
    );
  }
  return article;
}

/** Un emplacement actif ; champ : celui du corps en cause, quand il y en a plusieurs (transfert). */
export async function exigerEmplacementActif(
  tx: Tx,
  emplacementId: string,
  champ?: string,
) {
  const emplacement = await tx.emplacement.findUnique({
    where: { id: emplacementId },
    select: { archive: true },
  });
  if (!emplacement || emplacement.archive) {
    throw refus(
      HttpStatus.BAD_REQUEST,
      'EMPLACEMENT_INVALIDE',
      'Emplacement introuvable ou archivé',
      champ ? { champ } : undefined,
    );
  }
}

/** La quantité saisie, en unité de base : exacte à 3 décimales (sinon le stock dériverait), et bornée. */
export function enUniteDeBase(
  article: {
    uniteBaseId: string;
    conversions: { uniteId: string; facteur: Decimal }[];
  },
  quantiteSaisie: string,
  uniteId: string | undefined,
) {
  const uniteSaisieId = uniteId ?? article.uniteBaseId;
  const facteur =
    uniteSaisieId === article.uniteBaseId
      ? new Decimal(1)
      : article.conversions.find((c) => c.uniteId === uniteSaisieId)?.facteur;
  if (!facteur) {
    throw refus(
      HttpStatus.BAD_REQUEST,
      'UNITE_INVALIDE',
      'Unité qui n’est pas celle de cet article',
    );
  }
  const saisie = new Decimal(quantiteSaisie);
  const enBase = saisie.times(facteur);
  if (enBase.decimalPlaces() > 3) {
    throw refus(
      HttpStatus.BAD_REQUEST,
      'CONVERSION_INEXACTE',
      'La quantité convertie dépasse 3 décimales',
      { quantite: enBase.toFixed() },
    );
  }
  if (enBase.gte(QUANTITE_MAX)) throw quantiteTropGrande();
  return { uniteSaisieId, facteur, saisie, enBase };
}

/**
 * Crée au besoin les soldes de l'article à ces emplacements, puis les verrouille jusqu'à la fin,
 * toujours dans l'ordre des identifiants d'emplacement (deux transferts croisés ne s'attendent pas
 * l'un l'autre). Renvoie la quantité de chacun.
 */
export async function verrouillerSoldes(
  tx: Tx,
  entrepriseId: string,
  articleId: string,
  emplacementIds: string[],
) {
  const tries = [...new Set(emplacementIds)].toSorted();
  for (const emplacementId of tries) {
    await tx.solde.upsert({
      where: { articleId_emplacementId: { articleId, emplacementId } },
      create: { entrepriseId, articleId, emplacementId },
      update: {},
    });
  }
  const lignes = await tx.$queryRaw<
    { emplacementId: string; quantite: string }[]
  >`
    SELECT emplacement_id::text AS "emplacementId", quantite::text AS quantite FROM soldes
    WHERE article_id = ${articleId}::uuid AND emplacement_id = ANY(${tries}::uuid[])
    ORDER BY emplacement_id FOR UPDATE`;
  return new Map(lignes.map((l) => [l.emplacementId, new Decimal(l.quantite)]));
}

/** Stock de l'article, tous emplacements (le coût est le même pour toute l'entreprise). */
export async function stockTotal(tx: Tx, articleId: string) {
  const { _sum } = await tx.solde.aggregate({
    where: { articleId },
    _sum: { quantite: true },
  });
  return _sum.quantite ?? new Decimal(0);
}

/**
 * Coût unitaire actuel de l'article : le coût moyen ; en PEPS, la valeur des couches restantes ÷ le
 * stock (le dernier coût connu s'il n'y a plus de stock). Le même pour la carte Stock et un transfert.
 */
export async function coutActuel(tx: Tx, articleId: string, methode: string) {
  const cout = await tx.coutArticle.findFirst({ where: { articleId } });
  if (methode !== 'PEPS') return cout?.coutMoyen ?? new Decimal(0);
  const total = await stockTotal(tx, articleId);
  if (total.lte(0)) return cout?.dernierCout ?? new Decimal(0);
  const couches = await tx.coucheCout.findMany({
    where: { articleId, NOT: { quantiteRestante: 0 } },
    select: { quantiteRestante: true, coutUnitaire: true },
  });
  const valeur = couches.reduce(
    (v, c) => v.plus(c.quantiteRestante.times(c.coutUnitaire)),
    new Decimal(0),
  );
  return arrondirCout(valeur.div(total));
}

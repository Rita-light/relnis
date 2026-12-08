import { createHash } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ErreurApi } from '../commun/erreur-api.js';
import type { Prisma } from '../generated/prisma/client.js';
import { verrouiller } from '../prisma/verrou.js';

/** L'en-tête Idempotency-Key d'une écriture : un UUID, obligatoire ; en minuscules. */
export function cleExigee(cle: string | undefined) {
  if (!cle || !isUUID(cle)) {
    throw new ErreurApi(
      HttpStatus.BAD_REQUEST,
      'CLE_REQUISE',
      'En-tête Idempotency-Key manquant ou mal formé',
    );
  }
  return cle.toLowerCase();
}

/** Une clé d'idempotence est gardée 7 jours ; au-delà, elle peut resservir. */
const DUREE_JOURS = 7;

/** Empreinte d'un contenu : mêmes valeurs, même empreinte, quel que soit l'ordre des clés. */
export function empreinte(contenu: Record<string, unknown>) {
  const ordonne = Object.fromEntries(
    Object.entries(contenu)
      .filter(([, valeur]) => valeur !== undefined)
      .toSorted(([a], [b]) => (a < b ? -1 : 1)),
  );
  return createHash('sha256').update(JSON.stringify(ordonne)).digest('hex');
}

/**
 * Début d'une opération idempotente, dans sa transaction : une requête à la fois par clé, vieilles
 * clés effacées. Renvoie l'id déjà créé si la clé a servi avec le même contenu ; autre contenu : 409.
 */
export async function cleDejaTraitee(
  tx: Prisma.TransactionClient,
  entrepriseId: string,
  cle: string,
  operation: string,
  empreinteContenu: string,
): Promise<string | null> {
  await verrouiller(tx, `idempotence:${entrepriseId}:${cle}`);
  // Quelques vieilles clés à chaque écriture (la table ne grossit pas), et celle-ci si elle a expiré.
  await tx.$executeRaw`
    DELETE FROM requetes_traitees WHERE id IN (
      SELECT id FROM requetes_traitees
      WHERE cree_le < now() - make_interval(days => ${DUREE_JOURS}) ORDER BY cree_le LIMIT 100)
    OR (cle = ${cle}::uuid AND cree_le < now() - make_interval(days => ${DUREE_JOURS}))`;
  const deja = await tx.requeteTraitee.findUnique({
    where: { entrepriseId_cle: { entrepriseId, cle } },
    select: { operation: true, empreinte: true, ressourceId: true },
  });
  if (!deja) return null;
  if (deja.operation !== operation || deja.empreinte !== empreinteContenu) {
    throw new ErreurApi(
      HttpStatus.CONFLICT,
      'CLE_DEJA_UTILISEE',
      'Cette clé a déjà servi pour une autre demande',
    );
  }
  return deja.ressourceId;
}

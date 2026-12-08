import { montantTexte } from '../commun/montants.js';
import { nombreTexte } from '../commun/quantites.js';
import type { Prisma } from '../generated/prisma/client.js';

/** Ce que renvoie un mouvement. */
export const FICHE = {
  id: true,
  numero: true,
  type: true,
  statut: true,
  quantite: true,
  quantiteSaisie: true,
  facteurSaisie: true,
  coutUnitaire: true,
  valeur: true,
  ecartRegularisation: true,
  commentaire: true,
  numeroTransfert: true,
  creeLe: true,
  article: {
    select: {
      id: true,
      sku: true,
      nom: true,
      uniteBase: { select: { symbole: true } },
    },
  },
  emplacement: { select: { id: true, nom: true } },
  uniteSaisie: { select: { id: true, nom: true, symbole: true } },
  motif: { select: { id: true, nom: true } },
  auteur: { select: { id: true, prenom: true, nom: true } },
  // Annulé : par quel inverse, pourquoi, par qui. Un inverse : le mouvement qu'il annule.
  annulation: {
    select: {
      motif: true,
      creeLe: true,
      inverse: { select: { id: true, numero: true } },
      auteur: { select: { id: true, prenom: true, nom: true } },
    },
  },
  annule: { select: { original: { select: { id: true, numero: true } } } },
} satisfies Prisma.MouvementSelect;

/** Nombres en texte ; coûts et valeurs seulement pour qui peut les voir (absents, pas masqués). */
export const presenter = (
  {
    coutUnitaire,
    valeur,
    ecartRegularisation,
    annule,
    ...m
  }: Prisma.MouvementGetPayload<{ select: typeof FICHE }>,
  voirCouts: boolean,
) => ({
  ...m,
  annule: annule?.original ?? null,
  quantite: nombreTexte(m.quantite),
  quantiteSaisie: nombreTexte(m.quantiteSaisie),
  facteurSaisie: nombreTexte(m.facteurSaisie),
  ...(voirCouts && {
    coutUnitaire: nombreTexte(coutUnitaire),
    valeur: montantTexte(valeur),
    ecartRegularisation: montantTexte(ecartRegularisation),
  }),
});

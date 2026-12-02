import type { Prisma } from '../generated/prisma/client.js';
import type { TypeMotif } from '../generated/prisma/enums.js';

interface DonneesDepart {
  emplacement: string;
  unites: [nom: string, symbole: string][];
  motifs: [nom: string, type: TypeMotif][];
}

/**
 * Exemples donnés à chaque nouvelle entreprise, dans la langue de l'inscription : de vraies lignes,
 * qu'elle renomme, archive ou supprime (tant qu'elles n'ont pas servi).
 * Les entreprises déjà inscrites les ont reçues par la migration 20261130234434_listes_de_base.
 */
export const DONNEES_DEPART: Record<'fr' | 'en', DonneesDepart> = {
  fr: {
    emplacement: 'Entrepôt principal',
    unites: [
      ['Pièce', 'pc'],
      ['Boîte', 'bte'],
      ['Paquet', 'pqt'],
      ['Rouleau', 'rl'],
      ['Mètre', 'm'],
      ['Pied', 'pi'],
      ['Kilogramme', 'kg'],
      ['Litre', 'L'],
    ],
    motifs: [
      ['Achat', 'ENTREE'],
      ["Retour d'un client", 'ENTREE'],
      ['Vente', 'SORTIE'],
      ['Usage interne', 'SORTIE'],
      ['Perte', 'SORTIE'],
      ['Casse', 'AJUSTEMENT'],
      ['Perte', 'AJUSTEMENT'],
      ['Vol', 'AJUSTEMENT'],
      ['Erreur de comptage', 'AJUSTEMENT'],
    ],
  },
  en: {
    emplacement: 'Main warehouse',
    unites: [
      ['Piece', 'pc'],
      ['Box', 'box'],
      ['Pack', 'pk'],
      ['Roll', 'roll'],
      ['Metre', 'm'],
      ['Foot', 'ft'],
      ['Kilogram', 'kg'],
      ['Litre', 'L'],
    ],
    motifs: [
      ['Purchase', 'ENTREE'],
      ['Customer return', 'ENTREE'],
      ['Sale', 'SORTIE'],
      ['Internal use', 'SORTIE'],
      ['Loss', 'SORTIE'],
      ['Breakage', 'AJUSTEMENT'],
      ['Loss', 'AJUSTEMENT'],
      ['Theft', 'AJUSTEMENT'],
      ['Counting error', 'AJUSTEMENT'],
    ],
  },
};

/** Crée les exemples d'une nouvelle entreprise, dans la transaction de son inscription. */
export async function creerDonneesDepart(
  tx: Prisma.TransactionClient,
  entrepriseId: string,
  langue: string = 'fr',
): Promise<void> {
  const donnees = DONNEES_DEPART[langue === 'en' ? 'en' : 'fr'];
  // createMany : sans RETURNING, relnis_systeme (ajout seulement, sans lecture) peut écrire.
  await tx.emplacement.createMany({
    data: [{ entrepriseId, nom: donnees.emplacement, type: 'ENTREPOT' }],
  });
  await tx.unite.createMany({
    data: donnees.unites.map(([nom, symbole]) => ({
      entrepriseId,
      nom,
      symbole,
    })),
  });
  await tx.motif.createMany({
    data: donnees.motifs.map(([nom, type]) => ({ entrepriseId, nom, type })),
  });
}

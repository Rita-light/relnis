import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';
import type { Prisma } from '../generated/prisma/client.js';
import type { Role } from '../generated/prisma/enums.js';

/** Événements inscrits au journal (domaine.evenement). Nouvelle action métier : une ligne ici. */
export const ACTIONS_JOURNAL = [
  'auth.inscription',
  'auth.courriel_verifie',
  'auth.connexion',
  'auth.connexion_echec',
  'auth.deconnexion',
  'auth.mot_de_passe_reinitialise',
  'auth.reutilisation_detectee',
  'utilisateur.profil_modifie',
  'utilisateur.mot_de_passe_change',
  // Par un administrateur : rôle, désactivation ou réactivation (et sessions fermées)
  'utilisateur.modifie',
  // Invitations (envoyee : première fois ou renvoi, nouveau lien ; acceptee : compte créé)
  'invitation.envoyee',
  'invitation.annulee',
  'invitation.acceptee',
  'entreprise.parametres_modifies',
  // Listes de base (modifie : archiver et restaurer compris)
  'emplacement.cree',
  'emplacement.modifie',
  'emplacement.supprime',
  'categorie.cree',
  'categorie.modifie',
  'categorie.supprime',
  'unite.cree',
  'unite.modifie',
  'unite.supprime',
  'motif.cree',
  'motif.modifie',
  'motif.supprime',
  // Articles (modifie : codes-barres, unités secondaires, archiver et restaurer compris)
  'article.cree',
  'article.modifie',
  'article.supprime',
  // Mouvements (jamais modifiés : une erreur se corrige par une annulation)
  'mouvement.cree',
  // Transfert : ses deux lignes, sous un même numéro TR
  'transfert.cree',
  // Annulation : un mouvement inverse, relié à l'original (qui ne change pas)
  'mouvement.annule',
] as const;

export type ActionJournal = (typeof ACTIONS_JOURNAL)[number];

/** D'où vient la requête. */
export interface Provenance {
  adresseIp?: string;
  appareil?: string;
}

/** Injecte la provenance de la requête (adresse IP, navigateur) dans un paramètre de contrôleur. */
export const ProvenanceRequete = createParamDecorator(
  (_: unknown, contexte: ExecutionContext): Provenance => {
    const requete = contexte.switchToHttp().getRequest<Request>();
    return { adresseIp: requete.ip, appareil: requete.get('user-agent') };
  },
);

export interface EntreeJournal {
  entrepriseId: string;
  /** Absent : action du système (tâche automatique). */
  utilisateurId?: string;
  /** Rôle au moment de l'action. */
  role?: Role;
  action: ActionJournal;
  tableConcernee?: string;
  ligneId?: string;
  valeurAvant?: object;
  valeurApres?: object;
}

// Une clé qui ressemble à un secret est masquée, même passée par erreur.
const CLE_SECRETE = /mot_?de_?passe|password|jeton|token|secret|hache/i;
export const SECRET_RETIRE = '[secret retiré]';

/** Copie JSON de la valeur (dates en texte), secrets remplacés à toute profondeur. */
export const sansSecrets = (valeur: object): Prisma.InputJsonValue => {
  const masquer = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(masquer);
    if (v !== null && typeof v === 'object') {
      return Object.fromEntries(
        Object.entries(v).map(([cle, val]) => [
          cle,
          CLE_SECRETE.test(cle) ? SECRET_RETIRE : masquer(val),
        ]),
      );
    }
    return v;
  };
  return masquer(JSON.parse(JSON.stringify(valeur))) as Prisma.InputJsonValue;
};

/**
 * Inscrit une ligne au journal, avec le client de la transaction de l'action :
 * si l'action échoue, rien n'est inscrit ; si l'inscription échoue, l'action est annulée.
 * Seule exception, voulue : un événement sans donnée modifiée (ex. auth.connexion_echec) peut être
 * inscrit seul, en arrière-plan ; il peut alors se perdre si l'API s'arrête (BullMQ, phase 3).
 */
export const enregistrerAuJournal = async (
  tx: Prisma.TransactionClient,
  { valeurAvant, valeurApres, ...entree }: EntreeJournal,
  provenance: Provenance = {},
): Promise<void> => {
  // createMany : sans RETURNING, relnis_systeme (ajout seulement, sans lecture) peut écrire.
  await tx.journalAudit.createMany({
    data: [
      {
        ...entree,
        valeurAvant: valeurAvant ? sansSecrets(valeurAvant) : undefined,
        valeurApres: valeurApres ? sansSecrets(valeurApres) : undefined,
        // Tailles des colonnes : un en-tête trop long ne doit pas faire échouer l'action.
        adresseIp: provenance.adresseIp?.slice(0, 45),
        appareil: provenance.appareil?.slice(0, 255),
      },
    ],
  });
};

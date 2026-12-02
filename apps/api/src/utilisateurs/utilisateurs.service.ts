import { HttpStatus, Injectable } from '@nestjs/common';
import { revoquerSessions, type UtilisateurConnecte } from '../auth/session.js';
import { ErreurApi } from '../commun/erreur-api.js';
import { trierPersonnes } from '../commun/noms.js';
import {
  MotifFermeture,
  type Prisma,
  Role,
} from '../generated/prisma/client.js';
import { enregistrerAuJournal, type Provenance } from '../journal/journal.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { verrouiller } from '../prisma/verrou.js';
import { RedisService } from '../redis/redis.service.js';
import type { ModifierUtilisateurDto } from './dto/modifier-utilisateur.dto.js';

type Tx = Prisma.TransactionClient;

/** Ce que voit l'administrateur d'une personne (jamais le mot de passe haché). */
const CHAMPS = {
  id: true,
  prenom: true,
  nom: true,
  courriel: true,
  role: true,
  actif: true,
  derniereConnexion: true,
  creeLe: true,
} satisfies Prisma.UtilisateurSelect;

/** Une administratrice ou un administrateur actif, qui peut gérer l'entreprise. */
const estAdminActif = (p: { role: Role; actif: boolean }) =>
  p.role === Role.ADMINISTRATEUR && p.actif;

/** Les personnes de l'entreprise : l'administrateur change leur rôle, les désactive ou les réactive. */
@Injectable()
export class UtilisateursService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  /** Toutes, désactivées comprises, par nom de famille puis prénom. */
  async lister({ entrepriseId }: UtilisateurConnecte) {
    const personnes = await this.prisma.avecEntreprise(entrepriseId, (tx) =>
      tx.utilisateur.findMany({ select: CHAMPS }),
    );
    return trierPersonnes(personnes);
  }

  /**
   * Change le rôle et/ou le statut. Une seule transaction : la modification, le journal, la fermeture
   * des sessions (fonction de la base) et leur révocation dans Redis. Si Redis échoue, rien n'est
   * appliqué ; si tout passe, la personne est déconnectée tout de suite.
   */
  modifier(
    auteur: UtilisateurConnecte,
    id: string,
    dto: ModifierUtilisateurDto,
    provenance: Provenance,
  ) {
    return this.prisma.avecEntreprise(auteur.entrepriseId, async (tx) => {
      // Une modification à la fois dans l'entreprise : le compte des administrateurs reste juste.
      await verrouiller(tx, `utilisateurs:${auteur.entrepriseId}`);

      const avant = await tx.utilisateur.findUnique({
        where: { id },
        select: CHAMPS,
      });
      if (!avant) {
        throw new ErreurApi(
          HttpStatus.NOT_FOUND,
          'INTROUVABLE',
          'Personne introuvable',
        );
      }
      const changes = (['role', 'actif'] as const).filter(
        (champ) => dto[champ] !== undefined && dto[champ] !== avant[champ],
      );
      if (changes.length === 0) return avant; // rien à écrire, rien à journaliser

      if (id === auteur.id) {
        throw new ErreurApi(
          HttpStatus.CONFLICT,
          'PROPRE_COMPTE',
          'Vous ne pouvez ni changer votre propre rôle ni désactiver votre compte',
        );
      }
      await this.exigerDroitsActuels(tx, auteur);

      const apres = {
        role: dto.role ?? avant.role,
        actif: dto.actif ?? avant.actif,
      };
      // Toujours au moins un administrateur actif : sinon, plus personne ne gérerait l'entreprise.
      if (estAdminActif(avant) && !estAdminActif(apres)) {
        const autres = await tx.utilisateur.count({
          where: { id: { not: id }, role: Role.ADMINISTRATEUR, actif: true },
        });
        if (autres === 0) {
          throw new ErreurApi(
            HttpStatus.CONFLICT,
            'DERNIER_ADMINISTRATEUR',
            "L'entreprise doit garder au moins un administrateur actif",
          );
        }
      }

      const nouveau: { role?: Role; actif?: boolean } = {};
      for (const champ of changes)
        Object.assign(nouveau, { [champ]: apres[champ] });
      const modifie = await tx.utilisateur.update({
        where: { id },
        data: nouveau,
        select: CHAMPS,
      });

      // Nouveau rôle ou compte désactivé : ses sessions sont fermées (reconnexion avec les nouveaux droits).
      const fermer = changes.includes('role') || !apres.actif;
      const sessions = fermer
        ? await this.fermerSessions(
            tx,
            id,
            apres.actif
              ? MotifFermeture.ROLE_MODIFIE
              : MotifFermeture.COMPTE_DESACTIVE,
          )
        : [];
      await enregistrerAuJournal(
        tx,
        {
          entrepriseId: auteur.entrepriseId,
          utilisateurId: auteur.id,
          role: auteur.role,
          action: 'utilisateur.modifie',
          tableConcernee: 'utilisateurs',
          ligneId: id,
          valeurAvant: Object.fromEntries(changes.map((c) => [c, avant[c]])),
          valeurApres: { ...nouveau, sessionsFermees: sessions.length },
        },
        provenance,
      );
      // Dernier pas, encore dans la transaction : si Redis échoue, tout est annulé.
      await revoquerSessions(this.redis, sessions);
      return modifie;
    });
  }

  /**
   * L'auteur a-t-il encore, en base, son compte actif et le rôle de son jeton ? Sinon, ses droits ont
   * changé depuis sa connexion (ex. rétrogradé à l'instant par un autre administrateur) : refusé.
   */
  private async exigerDroitsActuels(tx: Tx, auteur: UtilisateurConnecte) {
    const lui = await tx.utilisateur.findUnique({
      where: { id: auteur.id },
      select: { role: true, actif: true },
    });
    if (!lui?.actif || lui.role !== auteur.role) {
      throw new ErreurApi(
        HttpStatus.FORBIDDEN,
        'PERMISSION_REFUSEE',
        'Vos droits ont changé : reconnectez-vous',
      );
    }
  }

  /**
   * Ferme les sessions ouvertes de cette personne par la fonction de la base fermer_sessions_utilisateur
   * (relnis_app ne lit pas les sessions ; elle ne ferme que celles de l'entreprise courante).
   */
  private async fermerSessions(tx: Tx, id: string, motif: MotifFermeture) {
    const fermees = await tx.$queryRaw<{ id: string }[]>`
      SELECT s AS id FROM fermer_sessions_utilisateur(${id}::uuid, ${motif}::motif_fermeture) AS s`;
    return fermees.map((session) => session.id);
  }
}

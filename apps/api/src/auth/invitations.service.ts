import { randomBytes, randomUUID } from 'node:crypto';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { hash } from '@node-rs/argon2';
import { ErreurApi } from '../commun/erreur-api.js';
import { CourrielsService } from '../courriels/courriels.service.js';
import { Prisma, type Role } from '../generated/prisma/client.js';
import { enregistrerAuJournal, type Provenance } from '../journal/journal.js';
import {
  PrismaService,
  PrismaSystemeService,
} from '../prisma/prisma.service.js';
import { RedisService } from '../redis/redis.service.js';
import { AuthService, OPTIONS_ARGON2 } from './auth.service.js';
import { consentement } from './conditions.js';
import type { AccepterInvitationDto } from './dto/accepter-invitation.dto.js';
import type { InviterDto } from './dto/inviter.dto.js';
import { lireAcces } from './garde-connexion.js';
import { hacherJeton } from './hacher-jeton.js';
import type { UtilisateurConnecte } from './session.js';
import {
  exigerMotDePasseSolide,
  indicesPersonnels,
} from './solidite-mot-de-passe.js';

export const DUREE_INVITATION_JOURS = 3;
// Verrou « un envoi à la fois » par adresse et par entreprise. Plus long qu'un envoi raté (délais et
// essais : app.module.ts). S'il expirait quand même, la vérification en base (enregistrer) tranche.
const DUREE_ENVOI_MAX_MS = 2 * 60_000;
export const cleEnvoiInvitation = (entrepriseId: string, courriel: string) =>
  `invitation:envoi:${entrepriseId}:${courriel}`;
// Retire le verrou seulement s'il est encore le nôtre (expiré, il a pu être repris), en une opération.
const RELACHER_SI_PROPRIETAIRE =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) end return 0";

const LIBELLES_ROLES: Record<Role, string> = {
  ADMINISTRATEUR: 'Administrateur',
  GESTIONNAIRE: 'Gestionnaire',
  EMPLOYE: 'Employé',
  COMPTABLE: 'Comptable',
};

/** Ce que voit l'administrateur d'une invitation (jamais le haché du jeton). */
const CHAMPS = {
  id: true,
  courriel: true,
  role: true,
  expireLe: true,
  modifieLe: true,
  invitePar: { select: { prenom: true, nom: true } },
} satisfies Prisma.InvitationSelect;

const presenter = ({
  modifieLe,
  ...invitation
}: Prisma.InvitationGetPayload<{ select: typeof CHAMPS }>) => ({
  ...invitation,
  envoyeeLe: modifieLe, // dernier envoi
  statut:
    invitation.expireLe.getTime() > Date.now()
      ? ('EN_ATTENTE' as const)
      : ('EXPIREE' as const),
});

const courrielDejaUtilise = () =>
  new ErreurApi(
    HttpStatus.CONFLICT,
    'COURRIEL_DEJA_UTILISE',
    'Ce courriel a déjà un compte Relnis',
  );
const jetonInvalide = () =>
  new ErreurApi(
    HttpStatus.BAD_REQUEST,
    'JETON_INVALIDE',
    'Lien invalide ou déjà utilisé',
  );
const invitationModifiee = () =>
  new ErreurApi(
    HttpStatus.CONFLICT,
    'INVITATION_MODIFIEE',
    "L'invitation a changé pendant l'envoi (annulée, renvoyée ou acceptée) : rien n'a été enregistré",
  );

/** L'état d'une invitation lu avant l'envoi : l'écriture n'a lieu que s'il n'a pas changé. */
interface EtatAvantEnvoi {
  id: string;
  jetonHache: string;
  annuleeLe: Date | null;
}

/**
 * Invitations : l'administrateur invite, renvoie, annule (relnis_app, dans son entreprise) ; la personne
 * invitée, pas encore connectée, voit puis accepte son invitation (relnis_systeme, par le jeton du lien).
 */
@Injectable()
export class InvitationsService {
  private readonly logger = new Logger(InvitationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    // Système : savoir si un courriel a un compte dans une autre entreprise, et accepter sans être connecté.
    private readonly systeme: PrismaSystemeService,
    private readonly redis: RedisService,
    private readonly courriels: CourrielsService,
    private readonly auth: AuthService,
    private readonly jwt: JwtService,
  ) {}

  /** En attente ou expirées (pas celles acceptées ou annulées), les plus récentes d'abord. */
  async lister({ entrepriseId }: UtilisateurConnecte) {
    const invitations = await this.prisma.avecEntreprise(entrepriseId, (tx) =>
      tx.invitation.findMany({
        where: { accepteeLe: null, annuleeLe: null },
        select: CHAMPS,
        orderBy: { modifieLe: 'desc' },
      }),
    );
    return invitations.map(presenter);
  }

  /**
   * Invite, ou réinvite la même adresse. Le courriel part d'abord, l'invitation n'est enregistrée
   * qu'ensuite : si l'envoi échoue, rien ne change (le lien précédent, s'il existe, reste valable).
   * Si l'invitation change pendant l'envoi (annulée, renvoyée, acceptée), rien n'est enregistré.
   */
  async inviter(
    utilisateur: UtilisateurConnecte,
    { courriel, role }: InviterDto,
    provenance: Provenance,
  ) {
    await this.exigerSansCompte(courriel);

    // Un envoi à la fois : deux renvois simultanés livreraient un lien déjà remplacé.
    const cle = cleEnvoiInvitation(utilisateur.entrepriseId, courriel);
    const proprietaire = randomUUID(); // seul celui qui a posé le verrou peut le retirer
    const pose = await this.redis.set(
      cle,
      proprietaire,
      'PX',
      DUREE_ENVOI_MAX_MS,
      'NX',
    );
    if (pose !== 'OK') {
      throw new ErreurApi(
        HttpStatus.CONFLICT,
        'ENVOI_EN_COURS',
        'Un envoi est déjà en cours pour cette adresse',
      );
    }
    try {
      const jeton = randomBytes(32).toString('base64url');
      const { noms, avant } = await this.preparer(utilisateur, courriel);
      try {
        await this.courriels.envoyerInvitation(
          courriel,
          { ...noms, role: LIBELLES_ROLES[role] },
          jeton,
          DUREE_INVITATION_JOURS,
        );
      } catch (erreur) {
        this.logger.error(
          `Invitation non envoyée (entreprise ${utilisateur.entrepriseId})`,
          erreur,
        );
        throw new ErreurApi(
          HttpStatus.SERVICE_UNAVAILABLE,
          'COURRIEL_NON_ENVOYE',
          "Le courriel n'a pas pu être envoyé : rien n'a changé, réessayez",
        );
      }
      return await this.enregistrer(
        utilisateur,
        { courriel, role, jeton, avant },
        provenance,
      );
    } finally {
      await this.relacherVerrou(cle, proprietaire, utilisateur.entrepriseId);
    }
  }

  /** Annule une invitation en attente : son lien ne fonctionne plus. Déjà annulée : rien à faire. */
  async annuler(
    utilisateur: UtilisateurConnecte,
    id: string,
    provenance: Provenance,
  ) {
    await this.prisma.avecEntreprise(utilisateur.entrepriseId, async (tx) => {
      const invitation = await tx.invitation.findUnique({
        where: { id },
        select: { courriel: true, role: true, annuleeLe: true },
      });
      if (!invitation) {
        throw new ErreurApi(
          HttpStatus.NOT_FOUND,
          'INTROUVABLE',
          'Invitation introuvable',
        );
      }
      if (invitation.annuleeLe) return;
      // Conditionnelle : si la personne accepte au même moment, une seule des deux l'emporte.
      const { count } = await tx.invitation.updateMany({
        where: { id, accepteeLe: null, annuleeLe: null },
        data: { annuleeLe: new Date() },
      });
      if (count === 0) {
        throw new ErreurApi(
          HttpStatus.CONFLICT,
          'INVITATION_ACCEPTEE',
          'Cette invitation a déjà été acceptée',
        );
      }
      await enregistrerAuJournal(
        tx,
        {
          entrepriseId: utilisateur.entrepriseId,
          utilisateurId: utilisateur.id,
          role: utilisateur.role,
          action: 'invitation.annulee',
          tableConcernee: 'invitations',
          ligneId: id,
          valeurAvant: { courriel: invitation.courriel, role: invitation.role },
        },
        provenance,
      );
    });
  }

  /** Ce que la personne invitée voit avant de créer son compte. */
  async apercu(jeton: string) {
    const invitation = await this.valable(jeton);
    return {
      courriel: invitation.courriel,
      role: invitation.role,
      entreprise: { nom: invitation.entreprise.nom },
      invitePar: invitation.invitePar,
      expireLe: invitation.expireLe,
    };
  }

  /**
   * Crée le compte et ouvre sa session. Refusé si une session est déjà ouverte dans ce navigateur
   * (quelqu'un d'autre, puisque la personne invitée n'a pas encore de compte).
   */
  async accepter(
    dto: AccepterInvitationDto,
    cookies: CookiesSession,
    provenance: Provenance,
  ) {
    if (await this.sessionOuverte(cookies)) {
      throw new ErreurApi(
        HttpStatus.CONFLICT,
        'DEJA_CONNECTE',
        "Déconnectez-vous d'abord pour accepter cette invitation",
      );
    }
    const invitation = await this.valable(dto.jeton);
    exigerMotDePasseSolide(
      dto.motDePasse,
      indicesPersonnels(
        invitation.courriel,
        dto.prenom,
        dto.nom,
        invitation.entreprise.nom,
      ),
    );
    const motDePasseHache = await hash(dto.motDePasse, OPTIONS_ARGON2);

    try {
      const { utilisateur, session } = await this.systeme.$transaction(
        async (tx) => {
          // Le lien ne sert qu'une fois : de deux acceptations simultanées, une seule passe.
          const { count } = await tx.invitation.updateMany({
            where: {
              id: invitation.id,
              jetonHache: hacherJeton(dto.jeton), // pas remplacé par un renvoi entre-temps
              accepteeLe: null,
              annuleeLe: null,
              expireLe: { gt: new Date() },
            },
            data: { accepteeLe: new Date() },
          });
          if (count === 0) throw jetonInvalide();

          const cree = await tx.utilisateur.create({
            data: {
              entrepriseId: invitation.entrepriseId,
              prenom: dto.prenom,
              nom: dto.nom,
              courriel: invitation.courriel,
              courrielVerifie: true, // le lien reçu prouve que l'adresse est la sienne
              motDePasseHache,
              role: invitation.role,
              langue: invitation.entreprise.langue,
              derniereConnexion: new Date(),
              ...consentement(),
            },
            select: {
              id: true,
              entrepriseId: true,
              role: true,
              prenom: true,
              nom: true,
            },
          });
          await enregistrerAuJournal(
            tx,
            {
              entrepriseId: cree.entrepriseId,
              utilisateurId: cree.id,
              role: cree.role,
              action: 'invitation.acceptee',
              tableConcernee: 'invitations',
              ligneId: invitation.id,
              valeurApres: {
                prenom: cree.prenom,
                nom: cree.nom,
                courriel: invitation.courriel,
                role: cree.role,
              },
            },
            provenance,
          );
          return {
            utilisateur: cree,
            session: await this.auth.ouvrirSession(tx, cree, provenance),
          };
        },
      );
      return {
        jetonAcces: await this.auth.signerAcces(utilisateur, session.sessionId),
        jetonRenouvellement: session.jetonRenouvellement,
        utilisateur,
      };
    } catch (erreur) {
      // P2002 : ce courriel vient d'obtenir un compte (inscription, ou invitation d'une autre entreprise).
      if (
        erreur instanceof Prisma.PrismaClientKnownRequestError &&
        erreur.code === 'P2002'
      ) {
        throw courrielDejaUtilise();
      }
      throw erreur;
    }
  }

  /** Un courriel = un compte, dans toute l'application (le RLS cacherait les autres entreprises). */
  private async exigerSansCompte(courriel: string) {
    const compte = await this.systeme.utilisateur.findUnique({
      where: { courriel },
      select: { id: true },
    });
    if (compte) throw courrielDejaUtilise();
  }

  /**
   * Quelqu'un est-il connecté dans ce navigateur ? Cookie d'accès valable (même vérification que le
   * garde), ou jeton de renouvellement d'une session ouverte : l'actuel, ou le précédent (deux onglets).
   */
  private async sessionOuverte({ acces, renouvellement }: CookiesSession) {
    if (await lireAcces(this.jwt, this.redis, acces)) return true;
    if (!renouvellement) return false;
    const hache = hacherJeton(renouvellement);
    const maintenant = new Date();
    const session = await this.systeme.session.findFirst({
      where: {
        OR: [
          { jetonRenouvellementHache: hache },
          { jetonPrecedentHache: hache },
        ],
        fermeeLe: null,
        expireLe: { gt: maintenant },
        expireAbsoluLe: { gt: maintenant },
        utilisateur: { actif: true },
      },
      select: { id: true },
    });
    return session !== null;
  }

  /** L'invitation de ce lien, si elle peut encore être acceptée. */
  private async valable(jeton: string) {
    const invitation = await this.systeme.invitation.findUnique({
      where: { jetonHache: hacherJeton(jeton) },
      select: {
        id: true,
        entrepriseId: true,
        courriel: true,
        role: true,
        expireLe: true,
        accepteeLe: true,
        annuleeLe: true,
        entreprise: { select: { nom: true, langue: true } },
        invitePar: { select: { prenom: true, nom: true } },
      },
    });
    if (!invitation || invitation.accepteeLe || invitation.annuleeLe) {
      throw jetonInvalide();
    }
    if (invitation.expireLe.getTime() <= Date.now()) {
      throw new ErreurApi(
        HttpStatus.BAD_REQUEST,
        'JETON_EXPIRE',
        'Lien expiré',
      );
    }
    // Compte créé entre-temps : par ce lien même (acceptation simultanée, il vient d'être accepté),
    // ou ailleurs (inscription, autre invitation). Relu, pour ne pas confondre les deux.
    const compte = await this.systeme.utilisateur.findUnique({
      where: { courriel: invitation.courriel },
      select: { id: true },
    });
    if (compte) {
      const relue = await this.systeme.invitation.findUnique({
        where: { id: invitation.id },
        select: { accepteeLe: true },
      });
      throw relue?.accepteeLe ? jetonInvalide() : courrielDejaUtilise();
    }
    return invitation;
  }

  /**
   * Avant l'envoi : les noms pour le courriel, et l'état actuel de l'invitation de cette adresse
   * (enregistrer vérifiera qu'il n'a pas changé pendant l'envoi).
   */
  private preparer(
    { id, entrepriseId }: UtilisateurConnecte,
    courriel: string,
  ) {
    return this.prisma.avecEntreprise(entrepriseId, async (tx) => {
      const invitant = await tx.utilisateur.findUniqueOrThrow({
        where: { id },
        select: {
          prenom: true,
          nom: true,
          entreprise: { select: { nom: true } },
        },
      });
      const avant: EtatAvantEnvoi | null = await tx.invitation.findUnique({
        where: { entrepriseId_courriel: { entrepriseId, courriel } },
        select: { id: true, jetonHache: true, annuleeLe: true },
      });
      return {
        noms: {
          entreprise: invitant.entreprise.nom,
          invitant: `${invitant.prenom} ${invitant.nom}`,
        },
        avant,
      };
    });
  }

  /**
   * Enregistre l'invitation après l'envoi, seulement si rien n'a bougé pendant l'envoi (verrouillage
   * optimiste) : une annulation, un autre envoi ou une acceptation l'emporte, et rien n'est écrit.
   */
  private enregistrer(
    utilisateur: UtilisateurConnecte,
    envoi: {
      courriel: string;
      role: Role;
      jeton: string;
      avant: EtatAvantEnvoi | null;
    },
    provenance: Provenance,
  ) {
    const { courriel, role, jeton, avant } = envoi;
    return this.prisma.avecEntreprise(utilisateur.entrepriseId, async (tx) => {
      const donnees = {
        role,
        inviteParId: utilisateur.id,
        jetonHache: hacherJeton(jeton), // l'ancien lien cesse de fonctionner
        expireLe: new Date(Date.now() + DUREE_INVITATION_JOURS * 86_400_000),
        annuleeLe: null, // réinviter après une annulation la remet en attente
        modifieLe: new Date(), // date du dernier envoi
      };
      let id: string;
      if (avant) {
        // Même lien et même état d'annulation qu'avant l'envoi, et pas acceptée entre-temps.
        const { count } = await tx.invitation.updateMany({
          where: {
            id: avant.id,
            jetonHache: avant.jetonHache,
            annuleeLe: avant.annuleeLe,
            accepteeLe: null,
          },
          data: donnees,
        });
        if (count === 0) throw invitationModifiee();
        id = avant.id;
      } else {
        try {
          ({ id } = await tx.invitation.create({
            data: {
              entrepriseId: utilisateur.entrepriseId,
              courriel,
              ...donnees,
            },
            select: { id: true },
          }));
        } catch (erreur) {
          // P2002 : un autre envoi l'a créée pendant le nôtre.
          if (
            erreur instanceof Prisma.PrismaClientKnownRequestError &&
            erreur.code === 'P2002'
          ) {
            throw invitationModifiee();
          }
          throw erreur;
        }
      }
      const invitation = await tx.invitation.findUniqueOrThrow({
        where: { id },
        select: CHAMPS,
      });
      await enregistrerAuJournal(
        tx,
        {
          entrepriseId: utilisateur.entrepriseId,
          utilisateurId: utilisateur.id,
          role: utilisateur.role,
          action: 'invitation.envoyee',
          tableConcernee: 'invitations',
          ligneId: invitation.id,
          valeurApres: { courriel, role, renvoi: avant !== null },
        },
        provenance,
      );
      return presenter(invitation);
    });
  }

  /**
   * Retire le verrou d'envoi s'il est encore le nôtre. Un échec ici (Redis) ne change pas une réussite
   * en erreur : l'invitation est déjà enregistrée, et le verrou expirera seul.
   */
  private async relacherVerrou(
    cle: string,
    proprietaire: string,
    entrepriseId: string,
  ) {
    try {
      await this.redis.eval(RELACHER_SI_PROPRIETAIRE, 1, cle, proprietaire);
    } catch (erreur) {
      this.logger.warn(
        `Verrou d'envoi d'invitation non retiré, il expirera seul (entreprise ${entrepriseId})`,
        erreur,
      );
    }
  }
}

/** Les cookies de session reçus avec la requête (absents : personne de connecté). */
export interface CookiesSession {
  acces?: string;
  renouvellement?: string;
}

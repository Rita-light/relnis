import { HttpStatus, Injectable } from '@nestjs/common';
import type { UtilisateurConnecte } from '../auth/session.js';
import { ErreurApi } from '../commun/erreur-api.js';
import { memeNom, trierParNom } from '../commun/noms.js';
import { Prisma } from '../generated/prisma/client.js';
import { enregistrerAuJournal, type Provenance } from '../journal/journal.js';
import { PrismaService } from '../prisma/prisma.service.js';

export type Tx = Prisma.TransactionClient;

/** Colonnes communes aux 4 listes de base. */
export interface LigneListe {
  id: string;
  nom: string;
  archive: boolean;
}

/** Une ligne sans son identifiant : ce qu'on crée, ou ce qu'on vérifie avant d'écrire. */
export type Valeurs<Ligne extends LigneListe> = Omit<Ligne, 'id'>;

/** Code d'erreur de la base renvoyé par Prisma (ex. P2002 : doublon ; P2003 : ligne utilisée). */
const codePrisma = (erreur: unknown) =>
  erreur instanceof Prisma.PrismaClientKnownRequestError
    ? erreur.code
    : undefined;

const nomDejaUtilise = (details?: Pick<LigneListe, 'id' | 'archive'>) =>
  new ErreurApi(
    HttpStatus.CONFLICT,
    'NOM_DEJA_UTILISE',
    'Ce nom est déjà utilisé (peut-être par un élément archivé)',
    details && { id: details.id, archive: details.archive },
  );

/**
 * Ce que les 4 listes (emplacements, catégories, unités, motifs) font de la même façon :
 * lister, créer, modifier (dont archiver et restaurer), supprimer ce qui n'a jamais servi.
 * Chaque liste donne ses accès à la base (méthodes abstraites) ; tout se passe dans la
 * transaction de l'entreprise (RLS), avec le journal dans la même transaction.
 */
// @Injectable ici aussi : les listes héritent de ce constructeur (Nest y lit PrismaService).
@Injectable()
export abstract class ServiceListe<
  Ligne extends LigneListe,
  Creation extends object,
> {
  /** Début des actions du journal (ex. emplacement.cree) et table concernée. */
  protected abstract readonly element:
    'emplacement' | 'categorie' | 'unite' | 'motif';
  protected abstract readonly table: string;

  constructor(protected readonly prisma: PrismaService) {}

  protected abstract tous(tx: Tx): Promise<Ligne[]>;
  protected abstract une(tx: Tx, id: string): Promise<Ligne | null>;
  /** Les lignes où le même nom ferait doublon (ex. pour un motif : celles du même type). */
  protected abstract voisines(
    tx: Tx,
    valeurs: Valeurs<Ligne>,
  ): Promise<LigneListe[]>;
  /** Valeurs d'une nouvelle ligne : champs facultatifs à null, non archivée. */
  protected abstract nouvelle(dto: Creation): Valeurs<Ligne>;
  protected abstract inserer(
    tx: Tx,
    entrepriseId: string,
    valeurs: Valeurs<Ligne>,
  ): Promise<Ligne>;
  protected abstract changer(
    tx: Tx,
    id: string,
    valeurs: Partial<Valeurs<Ligne>>,
  ): Promise<Ligne>;
  protected abstract effacer(tx: Tx, id: string): Promise<unknown>;

  /** Règles propres à une liste (ex. catégories : 2 niveaux). Aucune par défaut. */
  protected verifier(
    _tx: Tx,
    _apres: Valeurs<Ligne>,
    _avant?: Ligne,
  ): Promise<void> {
    return Promise.resolve();
  }

  /** Toutes les lignes, archivées comprises, par ordre alphabétique. */
  async lister({ entrepriseId }: UtilisateurConnecte) {
    return trierParNom(
      await this.prisma.avecEntreprise(entrepriseId, (tx) => this.tous(tx)),
    );
  }

  creer(
    utilisateur: UtilisateurConnecte,
    dto: Creation,
    provenance: Provenance,
  ) {
    return this.avecVerrou(utilisateur.entrepriseId, async (tx) => {
      const valeurs = this.nouvelle(dto);
      await this.verifierNomLibre(tx, valeurs);
      await this.verifier(tx, valeurs);
      const ligne = await this.ecrire(() =>
        this.inserer(tx, utilisateur.entrepriseId, valeurs),
      );
      await this.journaliser(tx, utilisateur, provenance, 'cree', ligne.id, {
        valeurApres: valeurs,
      });
      return ligne;
    });
  }

  /** Seuls les champs qui changent sont écrits et journalisés ; archive : true archive, false restaure. */
  modifier(
    utilisateur: UtilisateurConnecte,
    id: string,
    dto: Partial<Valeurs<Ligne>>,
    provenance: Provenance,
  ) {
    return this.avecVerrou(utilisateur.entrepriseId, async (tx) => {
      const avant = await this.trouver(tx, id);
      const changes = (Object.keys(dto) as (keyof Valeurs<Ligne>)[]).filter(
        (champ) => dto[champ] !== undefined && dto[champ] !== avant[champ],
      );
      if (changes.length === 0) return avant; // rien à écrire, rien à journaliser

      const nouveau: Partial<Valeurs<Ligne>> = {};
      for (const champ of changes) nouveau[champ] = dto[champ];
      const apres = { ...avant, ...nouveau };
      await this.verifierNomLibre(tx, apres, id);
      await this.verifier(tx, apres, avant);
      const ligne = await this.ecrire(() => this.changer(tx, id, nouveau));
      await this.journaliser(tx, utilisateur, provenance, 'modifie', id, {
        valeurAvant: Object.fromEntries(changes.map((c) => [c, avant[c]])),
        valeurApres: nouveau,
      });
      return ligne;
    });
  }

  /** Seulement ce qui n'a jamais servi : la base refuse le reste (clés étrangères RESTRICT). */
  supprimer(
    utilisateur: UtilisateurConnecte,
    id: string,
    provenance: Provenance,
  ) {
    return this.avecVerrou(utilisateur.entrepriseId, async (tx) => {
      const avant = await this.trouver(tx, id);
      try {
        await this.effacer(tx, id);
      } catch (erreur) {
        if (codePrisma(erreur) !== 'P2003') throw erreur;
        throw new ErreurApi(
          HttpStatus.CONFLICT,
          'ELEMENT_UTILISE',
          'Cet élément a déjà servi : archivez-le plutôt',
        );
      }
      await this.journaliser(tx, utilisateur, provenance, 'supprime', id, {
        valeurAvant: avant,
      });
    });
  }

  /**
   * Transaction de l'entreprise, une écriture à la fois par liste : sans ce verrou, deux
   * requêtes simultanées vérifient chacune avant que l'autre écrive (« Camion » et « CAMION »
   * passent, deux catégories se rangent l'une sous l'autre). Libéré à la fin de la transaction.
   */
  private avecVerrou<T>(entrepriseId: string, travail: (tx: Tx) => Promise<T>) {
    return this.prisma.avecEntreprise(entrepriseId, async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`${this.table}:${entrepriseId}`}, 0))`;
      return travail(tx);
    });
  }

  /** La ligne, si elle est dans l'entreprise (le RLS cache celles des autres : 404). */
  private async trouver(tx: Tx, id: string) {
    const ligne = await this.une(tx, id);
    if (!ligne) {
      throw new ErreurApi(
        HttpStatus.NOT_FOUND,
        'INTROUVABLE',
        'Élément introuvable',
      );
    }
    return ligne;
  }

  // La base refuse déjà un nom identique ; l'API refuse aussi « camion » s'il existe « Camion ».
  private async verifierNomLibre(tx: Tx, valeurs: Valeurs<Ligne>, id?: string) {
    const doublon = (await this.voisines(tx, valeurs)).find(
      (ligne) => ligne.id !== id && memeNom(ligne.nom, valeurs.nom),
    );
    if (doublon) throw nomDejaUtilise(doublon);
  }

  /** Écrit ; filet de sécurité : un doublon refusé par la base devient le même 409. */
  private async ecrire(ecriture: () => Promise<Ligne>) {
    try {
      return await ecriture();
    } catch (erreur) {
      if (codePrisma(erreur) === 'P2002') throw nomDejaUtilise();
      throw erreur;
    }
  }

  private journaliser(
    tx: Tx,
    utilisateur: UtilisateurConnecte,
    provenance: Provenance,
    operation: 'cree' | 'modifie' | 'supprime',
    ligneId: string,
    valeurs: { valeurAvant?: object; valeurApres?: object },
  ) {
    return enregistrerAuJournal(
      tx,
      {
        entrepriseId: utilisateur.entrepriseId,
        utilisateurId: utilisateur.id,
        role: utilisateur.role,
        action: `${this.element}.${operation}`,
        tableConcernee: this.table,
        ligneId,
        ...valeurs,
      },
      provenance,
    );
  }
}

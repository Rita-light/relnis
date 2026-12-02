import { HttpStatus, Injectable } from '@nestjs/common';
import type { UtilisateurConnecte } from '../auth/session.js';
import { ErreurApi } from '../commun/erreur-api.js';
import { montantTexte } from '../commun/montants.js';
import { nombreTexte } from '../commun/quantites.js';
import type { Prisma } from '../generated/prisma/client.js';
import { enregistrerAuJournal, type Provenance } from '../journal/journal.js';
import { codePrisma } from '../prisma/erreurs.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { verrouiller } from '../prisma/verrou.js';
import { CreerArticleDto, ModifierArticleDto } from './dto/article.dto.js';
import type { ListerArticlesDto } from './dto/lister-articles.dto.js';
import { chercherArticles } from './liste.js';

type Tx = Prisma.TransactionClient;

const UNITE = {
  id: true,
  nom: true,
  symbole: true,
  archive: true,
} satisfies Prisma.UniteSelect;

/** Ce que renvoie la fiche d'un article. */
const FICHE = {
  id: true,
  sku: true,
  nom: true,
  description: true,
  // Avec sa catégorie principale, pour afficher le chemin (« Plomberie › Raccords »).
  categorie: {
    select: {
      id: true,
      nom: true,
      archive: true,
      parent: { select: { id: true, nom: true } },
    },
  },
  uniteBase: { select: UNITE },
  prixVente: true,
  seuilAlerte: true,
  archive: true,
  codesBarres: { select: { code: true } },
  conversions: {
    select: { facteur: true, unite: { select: UNITE } },
    orderBy: [{ facteur: 'asc' }, { id: 'asc' }],
  },
  creeLe: true,
  modifieLe: true,
} satisfies Prisma.ArticleSelect;

/** La fiche telle que l'API l'envoie : nombres en texte, codes-barres en simple liste. */
const presenter = ({
  prixVente,
  seuilAlerte,
  codesBarres,
  conversions,
  ...article
}: Prisma.ArticleGetPayload<{ select: typeof FICHE }>) => ({
  ...article,
  prixVente: prixVente === null ? null : montantTexte(prixVente),
  seuilAlerte: seuilAlerte === null ? null : nombreTexte(seuilAlerte),
  codesBarres: codesBarres.map((c) => c.code).toSorted(),
  conversions: conversions.map(({ unite, facteur }) => ({
    unite,
    facteur: nombreTexte(facteur),
  })),
});

type Fiche = ReturnType<typeof presenter>;
type Conversion = { uniteId: string; facteur: string };

/** Ce qu'on peut changer, comme l'API le reçoit ; listes dans un ordre fixe pour les comparer. */
interface Valeurs {
  sku: string;
  nom: string;
  description: string | null;
  categorieId: string | null;
  prixVente: string | null;
  seuilAlerte: string | null;
  archive: boolean;
  codesBarres: string[];
  conversions: Conversion[];
}

const enOrdre = (valeurs: Valeurs): Valeurs => ({
  ...valeurs,
  codesBarres: valeurs.codesBarres.toSorted(),
  // Clés toujours dans l'ordre { uniteId, facteur } : celui de ConversionDto, quel que soit celui reçu.
  conversions: valeurs.conversions.toSorted((a, b) =>
    a.uniteId < b.uniteId ? -1 : 1,
  ),
});

const valeursDe = (fiche: Fiche): Valeurs =>
  enOrdre({
    sku: fiche.sku,
    nom: fiche.nom,
    description: fiche.description,
    categorieId: fiche.categorie?.id ?? null,
    prixVente: fiche.prixVente,
    seuilAlerte: fiche.seuilAlerte,
    archive: fiche.archive,
    codesBarres: fiche.codesBarres,
    conversions: fiche.conversions.map((c) => ({
      uniteId: c.unite.id,
      facteur: c.facteur,
    })),
  });

/** Les colonnes de l'article lui-même, sans ses codes-barres ni ses unités secondaires. */
const colonnes = (v: Valeurs) => ({
  sku: v.sku,
  nom: v.nom,
  description: v.description,
  categorieId: v.categorieId,
  prixVente: v.prixVente,
  seuilAlerte: v.seuilAlerte,
  archive: v.archive,
});

const memeValeur = (a: unknown, b: unknown) =>
  JSON.stringify(a) === JSON.stringify(b);

/**
 * Articles : fiche, création, modification (codes-barres et unités secondaires compris),
 * archivage, suppression de ce qui n'a jamais servi. Tout se passe dans la transaction de
 * l'entreprise (RLS), avec le journal dans la même transaction.
 */
@Injectable()
export class ArticlesService {
  constructor(private readonly prisma: PrismaService) {}

  /** Une page de la liste, avec le nombre total d'articles trouvés. */
  lister({ entrepriseId }: UtilisateurConnecte, filtres: ListerArticlesDto) {
    return this.prisma.avecEntreprise(entrepriseId, (tx) =>
      chercherArticles(tx, filtres),
    );
  }

  lire({ entrepriseId }: UtilisateurConnecte, id: string) {
    return this.prisma.avecEntreprise(entrepriseId, (tx) =>
      this.trouver(tx, id),
    );
  }

  creer(
    utilisateur: UtilisateurConnecte,
    dto: CreerArticleDto,
    provenance: Provenance,
  ) {
    const { entrepriseId } = utilisateur;
    return this.avecVerrou(entrepriseId, async (tx) => {
      const valeurs = enOrdre({
        sku: dto.sku,
        nom: dto.nom,
        description: dto.description ?? null,
        categorieId: dto.categorieId ?? null,
        prixVente: dto.prixVente ?? null,
        seuilAlerte: dto.seuilAlerte ?? null,
        archive: false,
        codesBarres: dto.codesBarres ?? [],
        conversions: dto.conversions ?? [],
      });
      await this.verifierUniteBase(tx, dto.uniteBaseId);
      await this.verifier(tx, valeurs, dto.uniteBaseId);

      const { id } = await tx.article.create({
        data: {
          ...colonnes(valeurs),
          entrepriseId,
          uniteBaseId: dto.uniteBaseId,
        },
        select: { id: true },
      });
      await this.ecrireListes(tx, entrepriseId, id, valeurs);
      await this.journaliser(tx, utilisateur, provenance, 'cree', id, {
        valeurApres: { ...valeurs, uniteBaseId: dto.uniteBaseId },
      });
      return this.trouver(tx, id);
    });
  }

  /** Seuls les champs qui changent sont écrits et journalisés ; archive : true archive, false restaure. */
  modifier(
    utilisateur: UtilisateurConnecte,
    id: string,
    dto: ModifierArticleDto,
    provenance: Provenance,
  ) {
    const { entrepriseId } = utilisateur;
    return this.avecVerrou(entrepriseId, async (tx) => {
      const fiche = await this.trouver(tx, id);
      const avant = valeursDe(fiche);
      const recu = Object.fromEntries(
        Object.entries(dto).filter(([, valeur]) => valeur !== undefined),
      ) as Partial<Valeurs>;
      const apres = enOrdre({ ...avant, ...recu });
      const changes = (Object.keys(recu) as (keyof Valeurs)[]).filter(
        (champ) => !memeValeur(avant[champ], apres[champ]),
      );
      if (changes.length === 0) return fiche; // rien à écrire, rien à journaliser

      await this.verifier(tx, apres, fiche.uniteBase.id, avant, id);
      // Même si seuls les codes-barres ou les unités changent : la date de modification avance.
      await tx.article.update({ where: { id }, data: colonnes(apres) });
      await this.ecrireListes(tx, entrepriseId, id, apres, avant);
      await this.journaliser(tx, utilisateur, provenance, 'modifie', id, {
        valeurAvant: Object.fromEntries(changes.map((c) => [c, avant[c]])),
        valeurApres: Object.fromEntries(changes.map((c) => [c, apres[c]])),
      });
      return this.trouver(tx, id);
    });
  }

  /** Seulement un article qui n'a jamais servi : la base refuse le reste (clés étrangères RESTRICT). */
  supprimer(
    utilisateur: UtilisateurConnecte,
    id: string,
    provenance: Provenance,
  ) {
    return this.avecVerrou(utilisateur.entrepriseId, async (tx) => {
      const fiche = await this.trouver(tx, id);
      try {
        // Ses codes-barres et unités secondaires partent avec lui.
        await tx.codeBarres.deleteMany({ where: { articleId: id } });
        await tx.conversionArticle.deleteMany({ where: { articleId: id } });
        await tx.article.delete({ where: { id } });
      } catch (erreur) {
        if (codePrisma(erreur) !== 'P2003') throw erreur;
        throw new ErreurApi(
          HttpStatus.CONFLICT,
          'ELEMENT_UTILISE',
          'Cet article a déjà servi : archivez-le plutôt',
        );
      }
      await this.journaliser(tx, utilisateur, provenance, 'supprime', id, {
        valeurAvant: { ...valeursDe(fiche), uniteBaseId: fiche.uniteBase.id },
      });
    });
  }

  /**
   * Transaction de l'entreprise, une écriture d'article à la fois : sans ce verrou, deux requêtes
   * simultanées vérifient chacune un SKU ou un code-barres libre avant que l'autre l'écrive.
   * Toute écriture d'articles passe par ici ; les index uniques de la base restent le dernier rempart.
   */
  private avecVerrou<T>(entrepriseId: string, travail: (tx: Tx) => Promise<T>) {
    return this.prisma.avecEntreprise(entrepriseId, async (tx) => {
      await verrouiller(tx, `articles:${entrepriseId}`);
      return travail(tx);
    });
  }

  /** La fiche, si l'article est dans l'entreprise (le RLS cache ceux des autres : 404). */
  private async trouver(tx: Tx, id: string) {
    const article = await tx.article.findUnique({
      where: { id },
      select: FICHE,
    });
    if (!article) {
      throw new ErreurApi(
        HttpStatus.NOT_FOUND,
        'INTROUVABLE',
        'Article introuvable',
      );
    }
    return presenter(article);
  }

  /** Unités actives de l'entreprise parmi ces identifiants (le RLS cache celles des autres). */
  private async unitesActives(tx: Tx, ids: string[]) {
    const unites = await tx.unite.findMany({
      where: { id: { in: ids }, archive: false },
      select: { id: true },
    });
    return new Set(unites.map((u) => u.id));
  }

  private async verifierUniteBase(tx: Tx, uniteBaseId: string) {
    if (!(await this.unitesActives(tx, [uniteBaseId])).has(uniteBaseId)) {
      throw new ErreurApi(
        HttpStatus.BAD_REQUEST,
        'UNITE_INVALIDE',
        'Unité de base introuvable ou archivée',
      );
    }
  }

  /**
   * Règles d'un article avant d'écrire. Seul ce qui change est vérifié : un article dont la
   * catégorie a été archivée depuis peut encore être modifié, tant qu'on n'en choisit pas une autre.
   */
  private async verifier(
    tx: Tx,
    apres: Valeurs,
    uniteBaseId: string,
    avant?: Valeurs,
    id?: string,
  ) {
    if (apres.sku !== avant?.sku) {
      // Le SKU est déjà en majuscules : « pvc-12 » et « PVC-12 » sont le même.
      const doublon = await tx.article.findFirst({
        where: { sku: apres.sku },
        select: { id: true, archive: true },
      });
      if (doublon && doublon.id !== id) {
        throw new ErreurApi(
          HttpStatus.CONFLICT,
          'SKU_DEJA_UTILISE',
          'Ce SKU est déjà utilisé (peut-être par un article archivé)',
          { id: doublon.id, archive: doublon.archive },
        );
      }
    }

    // Un code ajouté qui existe déjà appartient forcément à un autre article.
    const codesAjoutes = apres.codesBarres.filter(
      (code) => !avant?.codesBarres.includes(code),
    );
    if (codesAjoutes.length > 0) {
      const pris = await tx.codeBarres.findFirst({
        where: { code: { in: codesAjoutes } },
        select: {
          code: true,
          article: { select: { id: true, sku: true, archive: true } },
        },
      });
      if (pris) {
        throw new ErreurApi(
          HttpStatus.CONFLICT,
          'CODE_BARRES_DEJA_UTILISE',
          `Le code-barres ${pris.code} est déjà utilisé par l’article ${pris.article.sku}`,
          { code: pris.code, ...pris.article },
        );
      }
    }

    if (
      apres.categorieId !== null &&
      apres.categorieId !== avant?.categorieId
    ) {
      const categorie = await tx.categorie.findUnique({
        where: { id: apres.categorieId },
        select: { archive: true },
      });
      if (!categorie || categorie.archive) {
        throw new ErreurApi(
          HttpStatus.BAD_REQUEST,
          'CATEGORIE_INVALIDE',
          'Catégorie introuvable ou archivée',
        );
      }
    }

    // Une unité secondaire ajoutée : active, et jamais l'unité de base.
    const unitesAvant = new Set(avant?.conversions.map((c) => c.uniteId));
    const unitesAjoutees = apres.conversions
      .map((c) => c.uniteId)
      .filter((uniteId) => !unitesAvant.has(uniteId));
    const actives = await this.unitesActives(tx, unitesAjoutees);
    const refusee = unitesAjoutees.find(
      (uniteId) => uniteId === uniteBaseId || !actives.has(uniteId),
    );
    if (refusee) {
      throw new ErreurApi(
        HttpStatus.BAD_REQUEST,
        'CONVERSION_INVALIDE',
        refusee === uniteBaseId
          ? 'L’unité de base n’est pas une unité secondaire'
          : 'Unité secondaire introuvable ou archivée',
        { uniteId: refusee },
      );
    }
  }

  /** Écrit les codes-barres et unités secondaires : retire, change, puis ajoute ce qui diffère. */
  private async ecrireListes(
    tx: Tx,
    entrepriseId: string,
    articleId: string,
    apres: Valeurs,
    avant?: Valeurs,
  ) {
    const codesAvant = avant?.codesBarres ?? [];
    const retires = codesAvant.filter((c) => !apres.codesBarres.includes(c));
    if (retires.length > 0) {
      await tx.codeBarres.deleteMany({
        where: { articleId, code: { in: retires } },
      });
    }
    const ajoutes = apres.codesBarres.filter((c) => !codesAvant.includes(c));
    if (ajoutes.length > 0) {
      await tx.codeBarres.createMany({
        data: ajoutes.map((code) => ({ entrepriseId, articleId, code })),
      });
    }

    const conversionsAvant = new Map(
      avant?.conversions.map((c) => [c.uniteId, c.facteur]),
    );
    const unitesApres = new Set(apres.conversions.map((c) => c.uniteId));
    const unitesRetirees = [...conversionsAvant.keys()].filter(
      (uniteId) => !unitesApres.has(uniteId),
    );
    if (unitesRetirees.length > 0) {
      await tx.conversionArticle.deleteMany({
        where: { articleId, uniteId: { in: unitesRetirees } },
      });
    }
    for (const { uniteId, facteur } of apres.conversions) {
      const facteurAvant = conversionsAvant.get(uniteId);
      if (facteurAvant !== undefined && facteurAvant !== facteur) {
        await tx.conversionArticle.update({
          where: { articleId_uniteId: { articleId, uniteId } },
          data: { facteur },
        });
      }
    }
    const nouvelles = apres.conversions.filter(
      (c) => !conversionsAvant.has(c.uniteId),
    );
    if (nouvelles.length > 0) {
      await tx.conversionArticle.createMany({
        data: nouvelles.map((c) => ({ ...c, entrepriseId, articleId })),
      });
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
        action: `article.${operation}`,
        tableConcernee: 'articles',
        ligneId,
        ...valeurs,
      },
      provenance,
    );
  }
}

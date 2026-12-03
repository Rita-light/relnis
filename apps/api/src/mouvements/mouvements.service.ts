import { HttpStatus, Injectable } from '@nestjs/common';
import type { UtilisateurConnecte } from '../auth/session.js';
import { ErreurApi } from '../commun/erreur-api.js';
import { montantTexte } from '../commun/montants.js';
import { nombreTexte } from '../commun/quantites.js';
import { Prisma } from '../generated/prisma/client.js';
import { TypeMouvement } from '../generated/prisma/enums.js';
import { enregistrerAuJournal, type Provenance } from '../journal/journal.js';
import { type Action, peut } from '../permissions/grille.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { verrouiller } from '../prisma/verrou.js';
import { CreerMouvementDto } from './dto/creer-mouvement.dto.js';
import { cleDejaTraitee, empreinte } from './idempotence.js';
import { anneeDans, prochainNumero } from './numerotation.js';
import {
  arrondirCout,
  arrondirMontant,
  combler,
  consommer,
  entreeCoutMoyen,
  type Prise,
  valeurDesPrises,
} from './valorisation.js';

type Tx = Prisma.TransactionClient;
const Decimal = Prisma.Decimal;
type Decimal = Prisma.Decimal;

const OPERATION = 'mouvement.creer';

// Au-delà, les colonnes déborderaient (erreur 500) : refusé avec un code clair.
const QUANTITE_MAX = new Decimal('1e11'); // Decimal(14, 3)
const MONTANT_MAX = new Decimal('1e12'); // valeur Decimal(14, 2), coût Decimal(18, 6)
const quantiteTropGrande = () =>
  new ErreurApi(
    HttpStatus.BAD_REQUEST,
    'QUANTITE_TROP_GRANDE',
    'Quantité trop grande',
  );

/** Les montants d'un mouvement, refusés s'ils ne tiennent pas dans leurs colonnes. */
const borner = <
  T extends {
    coutUnitaire: Prisma.Decimal;
    valeur: Prisma.Decimal;
    ecartRegularisation?: Prisma.Decimal;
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
    throw new ErreurApi(
      HttpStatus.BAD_REQUEST,
      'MONTANT_TROP_GRAND',
      'Coût ou valeur trop grand',
    );
  }
  return donnees;
};

/** En plus de mouvements.creer (sur la route), l'action propre au type. */
const ACTION_DU_TYPE: Record<TypeMouvement, Action> = {
  ENTREE: 'mouvements.creer',
  SORTIE: 'mouvements.creer',
  AJUSTEMENT: 'mouvements.ajuster',
  STOCK_INITIAL: 'articles.gerer',
};

/** Le type de motif proposé pour chaque type de mouvement (le stock initial n'en prend pas). */
const MOTIF_DU_TYPE: Partial<Record<TypeMouvement, TypeMouvement>> = {
  ENTREE: 'ENTREE',
  SORTIE: 'SORTIE',
  AJUSTEMENT: 'AJUSTEMENT',
};

const refus = (
  statut: HttpStatus,
  code: string,
  message: string,
  details?: Record<string, unknown>,
) => new ErreurApi(statut, code, message, details);

/** Ce que renvoie un mouvement. */
const FICHE = {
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
} satisfies Prisma.MouvementSelect;

/** Nombres en texte ; coûts et valeurs seulement pour qui peut les voir (absents, pas masqués). */
const presenter = (
  {
    coutUnitaire,
    valeur,
    ecartRegularisation,
    ...m
  }: Prisma.MouvementGetPayload<{ select: typeof FICHE }>,
  voirCouts: boolean,
) => ({
  ...m,
  quantite: nombreTexte(m.quantite),
  quantiteSaisie: nombreTexte(m.quantiteSaisie),
  facteurSaisie: nombreTexte(m.facteurSaisie),
  ...(voirCouts && {
    coutUnitaire: nombreTexte(coutUnitaire),
    valeur: montantTexte(valeur),
    ecartRegularisation: montantTexte(ecartRegularisation),
  }),
});

/** Mouvements de stock : tout se fait dans la transaction de l'entreprise (RLS), journal compris. */
@Injectable()
export class MouvementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  /** Crée un mouvement validé ; la même clé avec le même contenu renvoie le même mouvement. */
  async creer(
    utilisateur: UtilisateurConnecte,
    cle: string,
    dto: CreerMouvementDto,
    provenance: Provenance,
  ) {
    const ecarts = await this.permissions.ecarts(utilisateur);
    const action = ACTION_DU_TYPE[dto.type];
    if (!peut(utilisateur.role, action, ecarts)) {
      throw refus(
        HttpStatus.FORBIDDEN,
        'PERMISSION_REFUSEE',
        'Votre rôle ne permet pas ce type de mouvement.',
        {
          action,
        },
      );
    }
    const voirCouts = peut(utilisateur.role, 'couts.voir', ecarts);

    return this.prisma.avecEntreprise(utilisateur.entrepriseId, async (tx) => {
      const contenu = empreinte({
        type: dto.type,
        articleId: dto.articleId,
        emplacementId: dto.emplacementId,
        quantite: dto.quantite,
        uniteId: dto.uniteId,
        sens: dto.sens,
        coutUnitaire: dto.coutUnitaire,
        motifId: dto.motifId,
        commentaire: dto.commentaire,
      });
      const id =
        (await cleDejaTraitee(
          tx,
          utilisateur.entrepriseId,
          cle,
          OPERATION,
          contenu,
        )) ?? (await this.ecrire(tx, utilisateur, dto, provenance));
      await tx.requeteTraitee.upsert({
        where: {
          entrepriseId_cle: { entrepriseId: utilisateur.entrepriseId, cle },
        },
        create: {
          entrepriseId: utilisateur.entrepriseId,
          cle,
          empreinte: contenu,
          operation: OPERATION,
          ressourceId: id,
          utilisateurId: utilisateur.id,
        },
        update: {},
      });
      return presenter(
        await tx.mouvement.findUniqueOrThrow({ where: { id }, select: FICHE }),
        voirCouts,
      );
    });
  }

  /**
   * Écrit le mouvement. Ordre des verrous, toujours le même : l'article (son coût), le solde,
   * puis le compteur du numéro. Renvoie l'id du mouvement.
   */
  private async ecrire(
    tx: Tx,
    utilisateur: UtilisateurConnecte,
    dto: CreerMouvementDto,
    provenance: Provenance,
  ) {
    const { entrepriseId } = utilisateur;
    // Verrou partagé : un changement des réglages attend la fin de ce mouvement (ou l'inverse).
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

    // 1. L'article : toute écriture de son stock ou de son coût passe après celle-ci.
    await verrouiller(tx, `stock:${dto.articleId}`);
    const article = await tx.article.findUnique({
      where: { id: dto.articleId },
      select: {
        archive: true,
        uniteBaseId: true,
        conversions: { select: { uniteId: true, facteur: true } },
      },
    });
    if (!article || article.archive) {
      throw refus(
        HttpStatus.BAD_REQUEST,
        'ARTICLE_INVALIDE',
        'Article introuvable ou archivé',
      );
    }
    const emplacement = await tx.emplacement.findUnique({
      where: { id: dto.emplacementId },
      select: { archive: true },
    });
    if (!emplacement || emplacement.archive) {
      throw refus(
        HttpStatus.BAD_REQUEST,
        'EMPLACEMENT_INVALIDE',
        'Emplacement introuvable ou archivé',
      );
    }

    // Quantité en unité de base, exacte à 3 décimales (sinon le stock dériverait).
    const uniteSaisieId = dto.uniteId ?? article.uniteBaseId;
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
    const saisie = new Decimal(dto.quantite);
    const enBase = saisie.times(facteur);
    if (enBase.decimalPlaces() > 3) {
      throw refus(
        HttpStatus.BAD_REQUEST,
        'CONVERSION_INEXACTE',
        'La quantité convertie dépasse 3 décimales',
        {
          quantite: enBase.toFixed(),
        },
      );
    }
    if (enBase.gte(QUANTITE_MAX)) throw quantiteTropGrande();
    const sortante =
      dto.type === 'SORTIE' ||
      (dto.type === 'AJUSTEMENT' && dto.sens === 'BAISSE');
    const quantite = sortante ? enBase.neg() : enBase;

    await this.verifierMotif(tx, dto);
    if (dto.type === 'STOCK_INITIAL') {
      const deja = await tx.mouvement.findFirst({
        where: { articleId: dto.articleId, emplacementId: dto.emplacementId },
        select: { id: true },
      });
      if (deja) {
        throw refus(
          HttpStatus.CONFLICT,
          'STOCK_INITIAL_IMPOSSIBLE',
          'Cet article a déjà des mouvements à cet emplacement',
        );
      }
    }

    // Coût : saisi pour ce qui entre (par unité de base), calculé pour ce qui sort.
    const cout = await tx.coutArticle.findUnique({
      where: {
        articleId_entrepriseId: { articleId: dto.articleId, entrepriseId },
      },
    });
    const coutSaisi = dto.coutUnitaire
      ? arrondirCout(new Decimal(dto.coutUnitaire).div(facteur))
      : null;
    const coutEntrant = this.coutEntrant(
      dto,
      quantite,
      coutSaisi,
      cout,
      entreprise.methodeValorisation,
    );

    // 2. Le solde de l'emplacement, verrouillé jusqu'à la fin.
    const soldeAvant = await this.verrouillerSolde(
      tx,
      entrepriseId,
      dto.articleId,
      dto.emplacementId,
    );
    if (
      quantite.lt(0) &&
      soldeAvant.plus(quantite).lt(0) &&
      !entreprise.stockNegatifAutorise
    ) {
      throw refus(
        HttpStatus.CONFLICT,
        'STOCK_INSUFFISANT',
        'Stock insuffisant à cet emplacement',
        { disponible: soldeAvant.toFixed() },
      );
    }
    if (soldeAvant.plus(quantite).abs().gte(QUANTITE_MAX)) {
      throw quantiteTropGrande();
    }

    // 3. Le numéro, en dernier.
    const numero = await prochainNumero(
      tx,
      entrepriseId,
      'MVT',
      anneeDans(entreprise.fuseauHoraire, new Date()),
    );

    const base = {
      entrepriseId,
      numero,
      type: dto.type,
      articleId: dto.articleId,
      emplacementId: dto.emplacementId,
      quantite,
      quantiteSaisie: saisie,
      uniteSaisieId,
      facteurSaisie: facteur,
      motifId: dto.motifId ?? null,
      commentaire: dto.commentaire ?? null,
      auteurId: utilisateur.id,
    };
    const peps = entreprise.methodeValorisation === 'PEPS';
    const mouvement = coutEntrant
      ? await this.entrer(tx, base, coutEntrant, cout, peps)
      : await this.sortir(tx, base, cout, peps);

    await tx.solde.update({
      where: {
        articleId_emplacementId: {
          articleId: dto.articleId,
          emplacementId: dto.emplacementId,
        },
      },
      data: { quantite: { increment: quantite } },
    });
    await enregistrerAuJournal(
      tx,
      {
        entrepriseId,
        utilisateurId: utilisateur.id,
        role: utilisateur.role,
        action: 'mouvement.cree',
        tableConcernee: 'mouvements',
        ligneId: mouvement.id,
        valeurApres: {
          numero,
          type: dto.type,
          articleId: dto.articleId,
          emplacementId: dto.emplacementId,
          quantite: quantite.toFixed(),
          quantiteSaisie: saisie.toFixed(),
          uniteSaisieId,
          coutUnitaire: mouvement.coutUnitaire.toFixed(),
          valeur: mouvement.valeur.toFixed(2),
          ecartRegularisation: mouvement.ecartRegularisation.toFixed(2),
          motifId: dto.motifId ?? null,
        },
      },
      provenance,
    );
    return mouvement.id;
  }

  /** Motif : obligatoire pour une sortie et un ajustement, actif, et du même type que le mouvement. */
  private async verifierMotif(tx: Tx, dto: CreerMouvementDto) {
    const attendu = MOTIF_DU_TYPE[dto.type];
    if (!dto.motifId) {
      if (dto.type === 'SORTIE' || dto.type === 'AJUSTEMENT') {
        throw refus(
          HttpStatus.BAD_REQUEST,
          'MOTIF_REQUIS',
          'Choisissez un motif',
        );
      }
      return;
    }
    const motif = await tx.motif.findUnique({
      where: { id: dto.motifId },
      select: { type: true, archive: true },
    });
    if (!attendu || !motif || motif.archive || motif.type !== attendu) {
      throw refus(
        HttpStatus.BAD_REQUEST,
        'MOTIF_INVALIDE',
        'Motif introuvable, archivé ou d’un autre type',
      );
    }
  }

  /** Crée le solde s'il n'existe pas, puis le verrouille ; renvoie sa quantité. */
  private async verrouillerSolde(
    tx: Tx,
    entrepriseId: string,
    articleId: string,
    emplacementId: string,
  ) {
    await tx.solde.upsert({
      where: { articleId_emplacementId: { articleId, emplacementId } },
      create: { entrepriseId, articleId, emplacementId },
      update: {},
    });
    const [{ quantite }] = await tx.$queryRaw<{ quantite: string }[]>`
      SELECT quantite::text AS quantite FROM soldes
      WHERE article_id = ${articleId}::uuid AND emplacement_id = ${emplacementId}::uuid FOR UPDATE`;
    return new Decimal(quantite);
  }

  /** Coût de ce qui entre (par unité de base) ; null pour ce qui sort. Refuse un coût manquant ou en trop. */
  private coutEntrant(
    dto: CreerMouvementDto,
    quantite: Decimal,
    coutSaisi: Decimal | null,
    cout: { coutMoyen: Decimal; dernierCout: Decimal } | null,
    methode: string,
  ) {
    const coutRequis = () =>
      refus(HttpStatus.BAD_REQUEST, 'COUT_REQUIS', 'Indiquez le coût unitaire');
    const coutEnTrop = () =>
      refus(
        HttpStatus.BAD_REQUEST,
        'COUT_NON_PERMIS',
        'Le coût est calculé pour ce mouvement : ne le saisissez pas',
      );
    if (quantite.lt(0)) {
      if (coutSaisi) throw coutEnTrop();
      return null;
    }
    // Ajustement à la hausse : au coût actuel ; demandé seulement si l'article n'en a pas encore.
    if (dto.type === 'AJUSTEMENT' && cout) {
      if (coutSaisi) throw coutEnTrop();
      return methode === 'PEPS' ? cout.dernierCout : cout.coutMoyen;
    }
    if (!coutSaisi) throw coutRequis();
    return coutSaisi;
  }

  /** Ce qui entre : coût moyen recalculé, ou couches PEPS (les unités manquantes d'abord). */
  private async entrer(
    tx: Tx,
    base: MouvementACreer,
    coutUnitaire: Decimal,
    cout: { coutMoyen: Decimal; dernierCout: Decimal } | null,
    peps: boolean,
  ) {
    const { entrepriseId, articleId } = base;
    let ecart: Decimal;
    let coutMoyen = coutUnitaire;
    let prises: Prise[] = [];
    let reste = base.quantite;
    if (peps) {
      const negatives = await this.couches(tx, articleId, 'negatives');
      ({ prises, reste, ecart } = combler(
        negatives,
        base.quantite,
        coutUnitaire,
      ));
    } else {
      const totalAvant = await this.stockTotal(tx, articleId);
      ({ coutMoyen, ecart } = entreeCoutMoyen({
        totalAvant,
        coutMoyen: cout?.coutMoyen ?? new Decimal(0),
        quantite: base.quantite,
        cout: coutUnitaire,
      }));
    }
    const mouvement = await tx.mouvement.create({
      data: borner({
        ...base,
        coutUnitaire,
        valeur: arrondirMontant(base.quantite.times(coutUnitaire)),
        ecartRegularisation: ecart,
      }),
      select: {
        id: true,
        coutUnitaire: true,
        valeur: true,
        ecartRegularisation: true,
      },
    });
    if (peps) {
      await this.appliquerPrises(tx, entrepriseId, mouvement.id, prises, +1);
      await tx.coucheCout.create({
        data: {
          entrepriseId,
          articleId,
          mouvementId: mouvement.id,
          quantiteInitiale: base.quantite,
          quantiteRestante: reste,
          coutUnitaire,
        },
      });
    }
    await tx.coutArticle.upsert({
      where: { articleId_entrepriseId: { articleId, entrepriseId } },
      create: { entrepriseId, articleId, coutMoyen, dernierCout: coutUnitaire },
      update: { coutMoyen, dernierCout: coutUnitaire },
    });
    return mouvement;
  }

  /** Ce qui sort : au coût moyen, ou pris dans les couches PEPS (le manque au dernier coût connu). */
  private async sortir(
    tx: Tx,
    base: MouvementACreer,
    cout: { coutMoyen: Decimal; dernierCout: Decimal } | null,
    peps: boolean,
  ) {
    const { entrepriseId, articleId } = base;
    const sortie = base.quantite.neg();
    if (!peps) {
      const coutUnitaire = cout?.coutMoyen ?? new Decimal(0);
      return tx.mouvement.create({
        data: borner({
          ...base,
          coutUnitaire,
          valeur: arrondirMontant(base.quantite.times(coutUnitaire)),
        }),
        select: {
          id: true,
          coutUnitaire: true,
          valeur: true,
          ecartRegularisation: true,
        },
      });
    }
    const positives = await this.couches(tx, articleId, 'positives');
    const { prises, manque } = consommer(positives, sortie);
    const dernierCout = cout?.dernierCout ?? new Decimal(0);
    const valeurExacte = valeurDesPrises(prises).plus(
      manque.times(dernierCout),
    );
    const mouvement = await tx.mouvement.create({
      data: borner({
        ...base,
        coutUnitaire: arrondirCout(valeurExacte.div(sortie)),
        valeur: arrondirMontant(valeurExacte).neg(),
      }),
      select: {
        id: true,
        coutUnitaire: true,
        valeur: true,
        ecartRegularisation: true,
      },
    });
    await this.appliquerPrises(tx, entrepriseId, mouvement.id, prises, -1);
    if (manque.gt(0)) {
      // Sortie sans stock (permise par l'entreprise) : une couche négative, à combler par la prochaine entrée.
      await tx.coucheCout.create({
        data: {
          entrepriseId,
          articleId,
          mouvementId: mouvement.id,
          quantiteInitiale: manque.neg(),
          quantiteRestante: manque.neg(),
          coutUnitaire: dernierCout,
        },
      });
    }
    return mouvement;
  }

  /** Garde chaque prise (pour l'annulation) et met à jour la couche : -1 la vide, +1 la comble. */
  private async appliquerPrises(
    tx: Tx,
    entrepriseId: string,
    mouvementId: string,
    prises: Prise[],
    sens: 1 | -1,
  ) {
    for (const prise of prises) {
      await tx.consommationCouche.create({
        data: {
          entrepriseId,
          mouvementId,
          coucheId: prise.coucheId,
          quantite: prise.quantite,
          coutUnitaire: prise.cout,
        },
      });
      await tx.coucheCout.update({
        where: { id: prise.coucheId },
        data: { quantiteRestante: { increment: prise.quantite.times(sens) } },
      });
    }
  }

  /** Couches PEPS de l'article, la plus ancienne d'abord. */
  private async couches(
    tx: Tx,
    articleId: string,
    lesquelles: 'positives' | 'negatives',
  ) {
    const couches = await tx.coucheCout.findMany({
      where: {
        articleId,
        quantiteRestante: lesquelles === 'positives' ? { gt: 0 } : { lt: 0 },
      },
      orderBy: [{ creeLe: 'asc' }, { id: 'asc' }],
      select: { id: true, quantiteRestante: true, coutUnitaire: true },
    });
    return couches.map((c) => ({
      id: c.id,
      restante: c.quantiteRestante,
      cout: c.coutUnitaire,
    }));
  }

  /** Stock de l'article, tous emplacements (le coût est le même pour toute l'entreprise). */
  private async stockTotal(tx: Tx, articleId: string) {
    const { _sum } = await tx.solde.aggregate({
      where: { articleId },
      _sum: { quantite: true },
    });
    return _sum.quantite ?? new Decimal(0);
  }
}

/** Les colonnes communes d'un mouvement, avant son coût. */
interface MouvementACreer {
  entrepriseId: string;
  numero: string;
  type: TypeMouvement;
  articleId: string;
  emplacementId: string;
  quantite: Decimal;
  quantiteSaisie: Decimal;
  uniteSaisieId: string;
  facteurSaisie: Decimal;
  motifId: string | null;
  commentaire: string | null;
  auteurId: string;
}

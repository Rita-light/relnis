import { HttpStatus, Injectable } from '@nestjs/common';
import type { UtilisateurConnecte } from '../auth/session.js';
import { Prisma } from '../generated/prisma/client.js';
import { enregistrerAuJournal, type Provenance } from '../journal/journal.js';
import { peut } from '../permissions/grille.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { AnnulerMouvementDto } from './dto/annuler-mouvement.dto.js';
import {
  borner,
  QUANTITE_MAX,
  quantiteTropGrande,
  refus,
  stockTotal,
  verrouillerArticle,
  verrouillerEntreprise,
  verrouillerSoldes,
} from './ecriture.js';
import { FICHE, presenter } from './fiche.js';
import { cleDejaTraitee, empreinte } from './idempotence.js';
import { anneeDans, prochainNumero } from './numerotation.js';
import {
  entreeCoutMoyen,
  type Remise,
  remisePeps,
  retraitCoutMoyen,
} from './valorisation.js';

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
const Decimal = Prisma.Decimal;

const OPERATION = 'mouvement.annuler';

/** Ce qui rend une annulation impossible : la raison, pour un message clair à l'écran. */
const MESSAGES = {
  EST_UNE_ANNULATION:
    'Une annulation ne s’annule pas : saisissez plutôt un nouveau mouvement',
  DEJA_ANNULE: 'Ce mouvement est déjà annulé',
  STOCK_NEGATIF_COMBLE:
    'Cette entrée a comblé un stock négatif : faites plutôt un ajustement',
  UNITES_SORTIES:
    'Des unités de cette entrée sont déjà sorties : faites plutôt un ajustement',
  MANQUE_COMBLE:
    'Le manque de cette sortie a déjà été comblé par une entrée : faites plutôt un ajustement',
} as const;
const impossible = (raison: keyof typeof MESSAGES) =>
  refus(HttpStatus.CONFLICT, 'ANNULATION_IMPOSSIBLE', MESSAGES[raison], {
    raison,
  });

/** Ce qu'il faut savoir du mouvement à annuler. */
const ORIGINAL = {
  id: true,
  numero: true,
  type: true,
  numeroTransfert: true,
  articleId: true,
  emplacementId: true,
  quantite: true,
  quantiteSaisie: true,
  uniteSaisieId: true,
  facteurSaisie: true,
  coutUnitaire: true,
  valeur: true,
  ecartRegularisation: true,
  annulation: { select: { id: true } },
} satisfies Prisma.MouvementSelect;
type Original = Prisma.MouvementGetPayload<{ select: typeof ORIGINAL }>;

interface Contexte {
  tx: Tx;
  utilisateur: UtilisateurConnecte;
  motif: string;
  annee: number;
  provenance: Provenance;
}

/**
 * Annulations : un mouvement inverse, au coût de l'original, relié à lui par la table annulations.
 * L'original ne change jamais ; « annulé » se déduit de ce lien. Un transfert s'annule en entier.
 */
@Injectable()
export class AnnulationsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  /** Annule le mouvement ; la même clé avec le même contenu renvoie la même annulation. */
  async annuler(
    utilisateur: UtilisateurConnecte,
    cle: string,
    mouvementId: string,
    dto: AnnulerMouvementDto,
    provenance: Provenance,
  ) {
    const voirCouts = peut(
      utilisateur.role,
      'couts.voir',
      await this.permissions.ecarts(utilisateur),
    );
    return this.prisma.avecEntreprise(utilisateur.entrepriseId, async (tx) => {
      const contenu = empreinte({ mouvementId, motif: dto.motif });
      const inverseId =
        (await cleDejaTraitee(
          tx,
          utilisateur.entrepriseId,
          cle,
          OPERATION,
          contenu,
        )) ??
        (await this.ecrire(tx, utilisateur, mouvementId, dto, provenance));
      await tx.requeteTraitee.upsert({
        where: {
          entrepriseId_cle: { entrepriseId: utilisateur.entrepriseId, cle },
        },
        create: {
          entrepriseId: utilisateur.entrepriseId,
          cle,
          empreinte: contenu,
          operation: OPERATION,
          ressourceId: inverseId,
          utilisateurId: utilisateur.id,
        },
        update: {},
      });
      const inverse = await tx.mouvement.findUniqueOrThrow({
        where: { id: inverseId },
        select: FICHE,
      });
      const original = await tx.mouvement.findUniqueOrThrow({
        where: { id: inverse.annule!.original.id },
        select: FICHE,
      });
      // Un transfert : l'autre ligne, annulée avec celle-ci.
      const autre = original.numeroTransfert
        ? await tx.mouvement.findFirstOrThrow({
            where: {
              numeroTransfert: original.numeroTransfert,
              NOT: { id: original.id },
            },
            select: FICHE,
          })
        : null;
      const autreInverse = autre?.annulation
        ? await tx.mouvement.findUniqueOrThrow({
            where: { id: autre.annulation.inverse.id },
            select: FICHE,
          })
        : null;
      return {
        original: presenter(original, voirCouts),
        inverse: presenter(inverse, voirCouts),
        autreLigne:
          autre && autreInverse
            ? {
                original: presenter(autre, voirCouts),
                inverse: presenter(autreInverse, voirCouts),
              }
            : null,
      };
    });
  }

  /**
   * Écrit l'annulation (séparée de la route : une approbation, à l'étape 7, pourra l'appeler).
   * Ordre des verrous, toujours le même : l'entreprise, l'article, le ou les soldes (triés par
   * emplacement), puis le compteur MVT. Renvoie l'id du mouvement inverse.
   */
  async ecrire(
    tx: Tx,
    utilisateur: UtilisateurConnecte,
    mouvementId: string,
    dto: AnnulerMouvementDto,
    provenance: Provenance,
  ) {
    const entreprise = await verrouillerEntreprise(
      tx,
      utilisateur.entrepriseId,
    );
    const apercu = await tx.mouvement.findUnique({
      where: { id: mouvementId },
      select: { articleId: true },
    });
    if (!apercu) {
      throw refus(HttpStatus.NOT_FOUND, 'INTROUVABLE', 'Mouvement introuvable');
    }
    // L'article verrouillé, deux annulations du même mouvement passent l'une après l'autre.
    // Archivé (article ou emplacement) : l'annulation reste permise, elle corrige l'historique.
    await verrouillerArticle(tx, apercu.articleId, { archiveAccepte: true });
    const original = await tx.mouvement.findUniqueOrThrow({
      where: { id: mouvementId },
      select: ORIGINAL,
    });
    if (original.type === 'ANNULATION') throw impossible('EST_UNE_ANNULATION');
    if (original.annulation) throw impossible('DEJA_ANNULE');

    const ctx: Contexte = {
      tx,
      utilisateur,
      motif: dto.motif,
      annee: anneeDans(entreprise.fuseauHoraire, new Date()),
      provenance,
    };
    if (original.type === 'TRANSFERT') {
      return this.annulerTransfert(ctx, original);
    }
    return entreprise.methodeValorisation === 'PEPS'
      ? this.annulerPeps(ctx, original, entreprise.stockNegatifAutorise)
      : this.annulerCoutMoyen(ctx, original, entreprise.stockNegatifAutorise);
  }

  /** Coût moyen : l'entrée repart à son coût d'origine ; la sortie revient à son coût. */
  private async annulerCoutMoyen(
    ctx: Contexte,
    original: Original,
    stockNegatifAutorise: boolean,
  ) {
    const { tx } = ctx;
    const { entrepriseId } = ctx.utilisateur;
    const entree = original.quantite.gt(0);
    // Une entrée qui a comblé un stock négatif a fixé un écart : le défaire fausserait les sorties d'avant.
    if (entree && !original.ecartRegularisation.isZero()) {
      throw impossible('STOCK_NEGATIF_COMBLE');
    }
    await this.verifierSolde(tx, entrepriseId, original, stockNegatifAutorise);

    const cout = await tx.coutArticle.findUnique({
      where: {
        articleId_entrepriseId: { articleId: original.articleId, entrepriseId },
      },
    });
    const calcul = {
      totalAvant: await stockTotal(tx, original.articleId),
      coutMoyen: cout?.coutMoyen ?? new Decimal(0),
      quantite: original.quantite.abs(),
      cout: original.coutUnitaire,
    };
    const { coutMoyen, ecart } = entree
      ? retraitCoutMoyen(calcul)
      : entreeCoutMoyen(calcul);

    const inverse = await this.creerInverse(ctx, original, ecart);
    await tx.coutArticle.upsert({
      where: {
        articleId_entrepriseId: { articleId: original.articleId, entrepriseId },
      },
      create: {
        entrepriseId,
        articleId: original.articleId,
        coutMoyen,
        dernierCout: coutMoyen,
      },
      update: { coutMoyen },
    });
    await this.journaliser(ctx, original, inverse, {
      ecartRegularisation: ecart.toFixed(2),
      coutMoyen: coutMoyen.toFixed(),
    });
    return inverse.id;
  }

  /** PEPS : les couches retrouvent ce que l'original leur avait pris (ou perdent ce qu'il avait apporté). */
  private async annulerPeps(
    ctx: Contexte,
    original: Original,
    stockNegatifAutorise: boolean,
  ) {
    const { tx } = ctx;
    const { entrepriseId } = ctx.utilisateur;
    const prises = await tx.consommationCouche.findMany({
      where: { mouvementId: original.id },
      orderBy: { creeLe: 'asc' },
      select: { coucheId: true, quantite: true, coutUnitaire: true },
    });
    const couche = await tx.coucheCout.findUnique({
      where: {
        mouvementId_entrepriseId: { mouvementId: original.id, entrepriseId },
      },
      select: {
        id: true,
        quantiteInitiale: true,
        quantiteRestante: true,
        coutUnitaire: true,
      },
    });
    const plan = remisePeps({
      entree: original.quantite.gt(0),
      prises: prises.map((p) => ({
        coucheId: p.coucheId,
        quantite: p.quantite,
        cout: p.coutUnitaire,
      })),
      couche: couche && {
        id: couche.id,
        initiale: couche.quantiteInitiale,
        restante: couche.quantiteRestante,
        cout: couche.coutUnitaire,
      },
    });
    if ('refus' in plan) throw impossible(plan.refus);
    await this.verifierSolde(tx, entrepriseId, original, stockNegatifAutorise);

    const inverse = await this.creerInverse(ctx, original, new Decimal(0));
    await this.appliquerRemises(tx, entrepriseId, inverse.id, plan.remises);
    await this.journaliser(ctx, original, inverse, {
      couches: plan.remises.map((r) => ({
        coucheId: r.coucheId,
        variation: r.variation.toFixed(),
      })),
    });
    return inverse.id;
  }

  /**
   * Un transfert, les deux lignes ensemble. Le coût et les couches ne bougent pas (comme le transfert
   * lui-même). Le stock doit être encore à l'arrivée : toujours exigé, même si le négatif est permis.
   */
  private async annulerTransfert(ctx: Contexte, ligne: Original) {
    const { tx } = ctx;
    const { entrepriseId } = ctx.utilisateur;
    const lignes = await tx.mouvement.findMany({
      where: { numeroTransfert: ligne.numeroTransfert },
      select: ORIGINAL,
    });
    if (lignes.some((l) => l.annulation)) throw impossible('DEJA_ANNULE');
    const sortie = lignes.find((l) => l.quantite.lt(0))!;
    const entree = lignes.find((l) => l.quantite.gt(0))!;

    const soldes = await verrouillerSoldes(tx, entrepriseId, ligne.articleId, [
      sortie.emplacementId,
      entree.emplacementId,
    ]);
    const disponible = soldes.get(entree.emplacementId)!;
    if (disponible.lt(entree.quantite)) {
      throw refus(
        HttpStatus.CONFLICT,
        'STOCK_INSUFFISANT',
        'Le stock transféré n’est plus à l’arrivée : il ne peut pas repartir',
        { disponible: disponible.toFixed() },
      );
    }
    if (
      soldes.get(sortie.emplacementId)!.minus(sortie.quantite).gte(QUANTITE_MAX)
    ) {
      throw quantiteTropGrande();
    }

    // Même ordre que le transfert : d'abord la ligne de sortie, puis celle d'entrée.
    const inverses = new Map<string, { id: string; numero: string }>();
    for (const l of [sortie, entree]) {
      const inverse = await this.creerInverse(ctx, l, new Decimal(0));
      inverses.set(l.id, inverse);
      await this.journaliser(ctx, l, inverse, {
        numeroTransfert: l.numeroTransfert,
      });
    }
    return inverses.get(ligne.id)!.id;
  }

  /** Le solde de l'emplacement : annuler une entrée retire du stock, comme une sortie. */
  private async verifierSolde(
    tx: Tx,
    entrepriseId: string,
    original: Original,
    stockNegatifAutorise: boolean,
  ) {
    const quantite = original.quantite.neg();
    const soldeAvant = (
      await verrouillerSoldes(tx, entrepriseId, original.articleId, [
        original.emplacementId,
      ])
    ).get(original.emplacementId)!;
    if (
      quantite.lt(0) &&
      soldeAvant.plus(quantite).lt(0) &&
      !stockNegatifAutorise
    ) {
      throw refus(
        HttpStatus.CONFLICT,
        'STOCK_INSUFFISANT',
        'Stock insuffisant à cet emplacement pour annuler cette entrée',
        { disponible: soldeAvant.toFixed() },
      );
    }
    if (soldeAvant.plus(quantite).abs().gte(QUANTITE_MAX)) {
      throw quantiteTropGrande();
    }
  }

  /**
   * L'inverse : quantité opposée, au coût de l'original, valeur exactement opposée (la base le
   * vérifie) ; son lien dans annulations ; le solde mis à jour. Numéro MVT pris en dernier.
   */
  private async creerInverse(
    ctx: Contexte,
    original: Original,
    ecart: Decimal,
  ) {
    const { tx, utilisateur } = ctx;
    const { entrepriseId } = utilisateur;
    const quantite = original.quantite.neg();
    const numero = await prochainNumero(tx, entrepriseId, 'MVT', ctx.annee);
    const inverse = await tx.mouvement.create({
      data: borner({
        entrepriseId,
        numero,
        type: 'ANNULATION' as const,
        articleId: original.articleId,
        emplacementId: original.emplacementId,
        quantite,
        quantiteSaisie: original.quantiteSaisie,
        uniteSaisieId: original.uniteSaisieId,
        facteurSaisie: original.facteurSaisie,
        coutUnitaire: original.coutUnitaire,
        valeur: original.valeur.neg(),
        ecartRegularisation: ecart,
        auteurId: utilisateur.id,
      }),
      select: { id: true },
    });
    await tx.annulation.create({
      data: {
        entrepriseId,
        mouvementOriginalId: original.id,
        mouvementInverseId: inverse.id,
        motif: ctx.motif,
        auteurId: utilisateur.id,
      },
    });
    await tx.solde.update({
      where: {
        articleId_emplacementId: {
          articleId: original.articleId,
          emplacementId: original.emplacementId,
        },
      },
      data: { quantite: { increment: quantite } },
    });
    return { id: inverse.id, numero };
  }

  /** PEPS : chaque couche varie, et l'inverse garde ce qu'il a remis (ou retiré) comme consommation. */
  private async appliquerRemises(
    tx: Tx,
    entrepriseId: string,
    inverseId: string,
    remises: Remise[],
  ) {
    for (const remise of remises) {
      await tx.coucheCout.update({
        where: { id: remise.coucheId },
        data: { quantiteRestante: { increment: remise.variation } },
      });
      await tx.consommationCouche.create({
        data: {
          entrepriseId,
          mouvementId: inverseId,
          coucheId: remise.coucheId,
          quantite: remise.quantite,
          coutUnitaire: remise.cout,
        },
      });
    }
  }

  private async journaliser(
    ctx: Contexte,
    original: Original,
    inverse: { id: string; numero: string },
    details: Record<string, unknown>,
  ) {
    await enregistrerAuJournal(
      ctx.tx,
      {
        entrepriseId: ctx.utilisateur.entrepriseId,
        utilisateurId: ctx.utilisateur.id,
        role: ctx.utilisateur.role,
        action: 'mouvement.annule',
        tableConcernee: 'mouvements',
        ligneId: original.id,
        valeurApres: {
          numero: original.numero,
          inverse,
          motif: ctx.motif,
          quantite: original.quantite.neg().toFixed(),
          valeur: original.valeur.neg().toFixed(2),
          ...details,
        },
      },
      ctx.provenance,
    );
  }
}

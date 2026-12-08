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
import { entreeCoutMoyen, retraitCoutMoyen } from './valorisation.js';

type Tx = Prisma.TransactionClient;
const Decimal = Prisma.Decimal;

const OPERATION = 'mouvement.annuler';

/** Ce qui rend une annulation impossible : la raison, pour un message clair à l'écran. */
type Raison =
  'EST_UNE_ANNULATION' | 'DEJA_ANNULE' | 'STOCK_NEGATIF_COMBLE' | 'A_VENIR';
const impossible = (raison: Raison, message: string) =>
  refus(HttpStatus.CONFLICT, 'ANNULATION_IMPOSSIBLE', message, { raison });

/**
 * Annulations : un mouvement inverse, au coût de l'original, relié à lui par la table annulations.
 * L'original ne change jamais ; « annulé » se déduit de ce lien.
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
      return {
        original: presenter(original, voirCouts),
        inverse: presenter(inverse, voirCouts),
      };
    });
  }

  /**
   * Écrit l'annulation (séparée de la route : une approbation, à l'étape 7, pourra l'appeler).
   * Ordre des verrous, toujours le même : l'entreprise, l'article, le solde, puis le compteur MVT.
   * Renvoie l'id du mouvement inverse.
   */
  async ecrire(
    tx: Tx,
    utilisateur: UtilisateurConnecte,
    mouvementId: string,
    dto: AnnulerMouvementDto,
    provenance: Provenance,
  ) {
    const { entrepriseId } = utilisateur;
    const entreprise = await verrouillerEntreprise(tx, entrepriseId);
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
      select: {
        id: true,
        numero: true,
        type: true,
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
      },
    });

    if (original.type === 'ANNULATION') {
      throw impossible(
        'EST_UNE_ANNULATION',
        'Une annulation ne s’annule pas : saisissez plutôt un nouveau mouvement',
      );
    }
    if (original.annulation) {
      throw impossible('DEJA_ANNULE', 'Ce mouvement est déjà annulé');
    }
    // Viennent à la 6c-2 : couches PEPS remises, transfert annulé en entier.
    if (
      entreprise.methodeValorisation === 'PEPS' ||
      original.type === 'TRANSFERT'
    ) {
      throw impossible('A_VENIR', 'Cette annulation n’est pas encore possible');
    }
    const entree = original.quantite.gt(0);
    // Une entrée qui a comblé un stock négatif a fixé un écart : le défaire fausserait les sorties d'avant.
    if (entree && !original.ecartRegularisation.isZero()) {
      throw impossible(
        'STOCK_NEGATIF_COMBLE',
        'Cette entrée a comblé un stock négatif : faites plutôt un ajustement',
      );
    }

    // Le solde de l'emplacement : annuler une entrée retire du stock, comme une sortie.
    const quantite = original.quantite.neg();
    const soldeAvant = (
      await verrouillerSoldes(tx, entrepriseId, original.articleId, [
        original.emplacementId,
      ])
    ).get(original.emplacementId)!;
    if (
      quantite.lt(0) &&
      soldeAvant.plus(quantite).lt(0) &&
      !entreprise.stockNegatifAutorise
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

    // Coût moyen : l'entrée repart à son coût d'origine ; la sortie revient à son coût.
    const cout = await tx.coutArticle.findUnique({
      where: {
        articleId_entrepriseId: { articleId: original.articleId, entrepriseId },
      },
    });
    const moyenne = cout?.coutMoyen ?? new Decimal(0);
    const totalAvant = await stockTotal(tx, original.articleId);
    const unites = original.quantite.abs();
    const { coutMoyen, ecart } = entree
      ? retraitCoutMoyen({
          totalAvant,
          coutMoyen: moyenne,
          quantite: unites,
          cout: original.coutUnitaire,
        })
      : entreeCoutMoyen({
          totalAvant,
          coutMoyen: moyenne,
          quantite: unites,
          cout: original.coutUnitaire,
        });

    const numero = await prochainNumero(
      tx,
      entrepriseId,
      'MVT',
      anneeDans(entreprise.fuseauHoraire, new Date()),
    );
    // Au coût de l'original : sa valeur est l'opposé exact (la base le vérifie).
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
        motif: dto.motif,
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

    await enregistrerAuJournal(
      tx,
      {
        entrepriseId,
        utilisateurId: utilisateur.id,
        role: utilisateur.role,
        action: 'mouvement.annule',
        tableConcernee: 'mouvements',
        ligneId: original.id,
        valeurApres: {
          numero: original.numero,
          inverse: { id: inverse.id, numero },
          motif: dto.motif,
          quantite: quantite.toFixed(),
          valeur: original.valeur.neg().toFixed(2),
          ecartRegularisation: ecart.toFixed(2),
          coutMoyen: coutMoyen.toFixed(),
        },
      },
      provenance,
    );
    return inverse.id;
  }
}

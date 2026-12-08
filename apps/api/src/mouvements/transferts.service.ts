import { HttpStatus, Injectable } from '@nestjs/common';
import type { UtilisateurConnecte } from '../auth/session.js';
import { Prisma } from '../generated/prisma/client.js';
import { enregistrerAuJournal, type Provenance } from '../journal/journal.js';
import { peut } from '../permissions/grille.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { CreerTransfertDto } from './dto/creer-transfert.dto.js';
import {
  borner,
  coutActuel,
  enUniteDeBase,
  exigerEmplacementActif,
  QUANTITE_MAX,
  quantiteTropGrande,
  refus,
  verrouillerArticle,
  verrouillerEntreprise,
  verrouillerSoldes,
} from './ecriture.js';
import { FICHE, presenter } from './fiche.js';
import { cleDejaTraitee, empreinte } from './idempotence.js';
import { anneeDans, prochainNumero } from './numerotation.js';
import { arrondirMontant } from './valorisation.js';

type Tx = Prisma.TransactionClient;

const OPERATION = 'transfert.creer';

/**
 * Transferts : deux mouvements liés (sortie du départ, entrée à l'arrivée) sous un même numéro TR.
 * Le coût est le même pour toute l'entreprise : un transfert ne change ni le coût ni les couches PEPS.
 */
@Injectable()
export class TransfertsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  /** Crée le transfert ; la même clé avec le même contenu renvoie le même transfert. */
  async creer(
    utilisateur: UtilisateurConnecte,
    cle: string,
    dto: CreerTransfertDto,
    provenance: Provenance,
  ) {
    if (dto.emplacementDepartId === dto.emplacementArriveeId) {
      throw refus(
        HttpStatus.BAD_REQUEST,
        'TRANSFERT_MEME_EMPLACEMENT',
        'Le départ et l’arrivée doivent être deux emplacements différents',
      );
    }
    const voirCouts = peut(
      utilisateur.role,
      'couts.voir',
      await this.permissions.ecarts(utilisateur),
    );

    return this.prisma.avecEntreprise(utilisateur.entrepriseId, async (tx) => {
      const contenu = empreinte({
        articleId: dto.articleId,
        emplacementDepartId: dto.emplacementDepartId,
        emplacementArriveeId: dto.emplacementArriveeId,
        quantite: dto.quantite,
        uniteId: dto.uniteId,
        commentaire: dto.commentaire,
      });
      // La clé garde la ligne de sortie ; l'autre se retrouve par le numéro TR.
      const sortieId =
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
          ressourceId: sortieId,
          utilisateurId: utilisateur.id,
        },
        update: {},
      });
      return this.lireTransfert(tx, sortieId, voirCouts);
    });
  }

  /** Les deux lignes, la sortie d'abord. */
  private async lireTransfert(tx: Tx, sortieId: string, voirCouts: boolean) {
    const { numeroTransfert } = await tx.mouvement.findUniqueOrThrow({
      where: { id: sortieId },
      select: { numeroTransfert: true },
    });
    const [sortie, entree] = await tx.mouvement.findMany({
      where: { numeroTransfert },
      orderBy: { quantite: 'asc' }, // la sortie (négative) d'abord
      select: FICHE,
    });
    return {
      numeroTransfert,
      sortie: presenter(sortie, voirCouts),
      entree: presenter(entree, voirCouts),
    };
  }

  /**
   * Écrit le transfert (séparé de la route : une approbation, à l'étape 7, l'appellera aussi).
   * Ordre des verrous, toujours le même : l'entreprise, l'article, les deux soldes (triés par
   * emplacement), puis les compteurs MVT et TR. Renvoie l'id de la ligne de sortie.
   */
  async ecrire(
    tx: Tx,
    utilisateur: UtilisateurConnecte,
    dto: CreerTransfertDto,
    provenance: Provenance,
  ) {
    const { entrepriseId } = utilisateur;
    const depart = dto.emplacementDepartId;
    const arrivee = dto.emplacementArriveeId;
    const entreprise = await verrouillerEntreprise(tx, entrepriseId);
    const article = await verrouillerArticle(tx, dto.articleId);
    await exigerEmplacementActif(tx, depart, 'emplacementDepartId');
    await exigerEmplacementActif(tx, arrivee, 'emplacementArriveeId');
    const { uniteSaisieId, facteur, saisie, enBase } = enUniteDeBase(
      article,
      dto.quantite,
      dto.uniteId,
    );

    const soldes = await verrouillerSoldes(tx, entrepriseId, dto.articleId, [
      depart,
      arrivee,
    ]);
    const disponible = soldes.get(depart)!;
    // Toujours refusé, même si l'entreprise permet le stock négatif : un transfert ne crée pas de stock.
    if (disponible.lt(enBase)) {
      throw refus(
        HttpStatus.CONFLICT,
        'STOCK_INSUFFISANT',
        'Stock insuffisant au départ',
        { disponible: disponible.toFixed() },
      );
    }
    if (soldes.get(arrivee)!.plus(enBase).gte(QUANTITE_MAX)) {
      throw quantiteTropGrande();
    }

    // Même coût sur les deux lignes : la valeur sortie est l'opposé exact de la valeur entrée.
    const coutUnitaire = await coutActuel(
      tx,
      dto.articleId,
      entreprise.methodeValorisation,
    );
    const valeur = arrondirMontant(enBase.times(coutUnitaire));
    borner({ coutUnitaire, valeur });

    const annee = anneeDans(entreprise.fuseauHoraire, new Date());
    const numeroSortie = await prochainNumero(tx, entrepriseId, 'MVT', annee);
    const numeroEntree = await prochainNumero(tx, entrepriseId, 'MVT', annee);
    const numeroTransfert = await prochainNumero(tx, entrepriseId, 'TR', annee);

    const commun = {
      entrepriseId,
      type: 'TRANSFERT' as const,
      numeroTransfert,
      articleId: dto.articleId,
      quantiteSaisie: saisie,
      uniteSaisieId,
      facteurSaisie: facteur,
      coutUnitaire,
      commentaire: dto.commentaire ?? null,
      auteurId: utilisateur.id,
    };
    const sortie = await tx.mouvement.create({
      data: {
        ...commun,
        numero: numeroSortie,
        emplacementId: depart,
        quantite: enBase.neg(),
        valeur: valeur.neg(),
      },
      select: { id: true },
    });
    const entree = await tx.mouvement.create({
      data: {
        ...commun,
        numero: numeroEntree,
        emplacementId: arrivee,
        quantite: enBase,
        valeur,
      },
      select: { id: true },
    });
    for (const [emplacementId, variation] of [
      [depart, enBase.neg()],
      [arrivee, enBase],
    ] as const) {
      await tx.solde.update({
        where: {
          articleId_emplacementId: { articleId: dto.articleId, emplacementId },
        },
        data: { quantite: { increment: variation } },
      });
    }

    await enregistrerAuJournal(
      tx,
      {
        entrepriseId,
        utilisateurId: utilisateur.id,
        role: utilisateur.role,
        action: 'transfert.cree',
        tableConcernee: 'mouvements',
        ligneId: sortie.id,
        valeurApres: {
          numeroTransfert,
          articleId: dto.articleId,
          emplacementDepartId: depart,
          emplacementArriveeId: arrivee,
          sortie: { id: sortie.id, numero: numeroSortie },
          entree: { id: entree.id, numero: numeroEntree },
          quantite: enBase.toFixed(),
          quantiteSaisie: saisie.toFixed(),
          uniteSaisieId,
          coutUnitaire: coutUnitaire.toFixed(),
          valeur: valeur.toFixed(2),
        },
      },
      provenance,
    );
    return sortie.id;
  }
}

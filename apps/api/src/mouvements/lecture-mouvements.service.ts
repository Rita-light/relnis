import { HttpStatus, Injectable } from '@nestjs/common';
import type { UtilisateurConnecte } from '../auth/session.js';
import { ErreurApi } from '../commun/erreur-api.js';
import { debutDuJour } from '../commun/fuseau.js';
import { montantTexte } from '../commun/montants.js';
import { comparerNoms } from '../commun/noms.js';
import { nombreTexte } from '../commun/quantites.js';
import { Prisma } from '../generated/prisma/client.js';
import { peut } from '../permissions/grille.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { ListerMouvementsDto } from './dto/lister-mouvements.dto.js';
import { FICHE, presenter } from './fiche.js';
import { coutActuel } from './ecriture.js';
import { arrondirMontant } from './valorisation.js';

const Decimal = Prisma.Decimal;

/** Le jour suivant (« 2026-12-31 » → « 2027-01-01 »). */
const lendemain = (jour: string) => {
  const [a, m, j] = jour.split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, j + 1)).toISOString().slice(0, 10);
};

const introuvable = (quoi: string) =>
  new ErreurApi(HttpStatus.NOT_FOUND, 'INTROUVABLE', `${quoi} introuvable`);

/** Lectures : mouvements et stock. Coûts et valeurs seulement pour qui a couts.voir. */
@Injectable()
export class LectureMouvementsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  private async voitLesCouts(utilisateur: UtilisateurConnecte) {
    return peut(
      utilisateur.role,
      'couts.voir',
      await this.permissions.ecarts(utilisateur),
    );
  }

  /**
   * Pour chaque ligne de transfert, l'autre ligne (numéro, emplacement) : en une seule lecture pour
   * toute la page. null pour un mouvement qui n'est pas un transfert.
   */
  private async lignesLiees(
    tx: Prisma.TransactionClient,
    mouvements: { id: string; numeroTransfert: string | null }[],
  ) {
    const numeros = [
      ...new Set(
        mouvements.map((m) => m.numeroTransfert).filter((n) => n !== null),
      ),
    ];
    const lignes = numeros.length
      ? await tx.mouvement.findMany({
          where: { numeroTransfert: { in: numeros } },
          select: {
            id: true,
            numero: true,
            numeroTransfert: true,
            emplacement: { select: { id: true, nom: true } },
          },
        })
      : [];
    return (m: { id: string; numeroTransfert: string | null }) => {
      const autre = lignes.find(
        (l) => l.numeroTransfert === m.numeroTransfert && l.id !== m.id,
      );
      return autre
        ? { id: autre.id, numero: autre.numero, emplacement: autre.emplacement }
        : null;
    };
  }

  /** Une page de mouvements, du plus récent au plus ancien ; les jours comptent dans le fuseau de l'entreprise. */
  async lister(utilisateur: UtilisateurConnecte, filtres: ListerMouvementsDto) {
    const voirCouts = await this.voitLesCouts(utilisateur);
    return this.prisma.avecEntreprise(utilisateur.entrepriseId, async (tx) => {
      const { fuseauHoraire } = await tx.entreprise.findUniqueOrThrow({
        where: { id: utilisateur.entrepriseId },
        select: { fuseauHoraire: true },
      });
      const where: Prisma.MouvementWhereInput = {
        articleId: filtres.articleId,
        emplacementId: filtres.emplacementId,
        type: filtres.type,
        creeLe: {
          gte: filtres.du ? debutDuJour(filtres.du, fuseauHoraire) : undefined,
          lt: filtres.au
            ? debutDuJour(lendemain(filtres.au), fuseauHoraire)
            : undefined,
        },
      };
      const total = await tx.mouvement.count({ where });
      const mouvements = await tx.mouvement.findMany({
        where,
        orderBy: [{ creeLe: 'desc' }, { id: 'desc' }], // UUID v7 : suit l'ordre de création
        skip: (filtres.page - 1) * filtres.parPage,
        take: filtres.parPage,
        select: FICHE,
      });
      const liees = await this.lignesLiees(tx, mouvements);
      return {
        mouvements: mouvements.map((m) => ({
          ...presenter(m, voirCouts),
          ligneLiee: liees(m),
        })),
        total,
        page: filtres.page,
        parPage: filtres.parPage,
      };
    });
  }

  async lire(utilisateur: UtilisateurConnecte, id: string) {
    const voirCouts = await this.voitLesCouts(utilisateur);
    return this.prisma.avecEntreprise(utilisateur.entrepriseId, async (tx) => {
      const mouvement = await tx.mouvement.findUnique({
        where: { id },
        select: FICHE,
      });
      if (!mouvement) throw introuvable('Mouvement');
      const liees = await this.lignesLiees(tx, [mouvement]);
      return {
        ...presenter(mouvement, voirCouts),
        ligneLiee: liees(mouvement),
      };
    });
  }

  /** Stock d'un article par emplacement et au total ; avec couts.voir, son coût et sa valeur. */
  async stock(utilisateur: UtilisateurConnecte, articleId: string) {
    const voirCouts = await this.voitLesCouts(utilisateur);
    return this.prisma.avecEntreprise(utilisateur.entrepriseId, async (tx) => {
      const article = await tx.article.findUnique({
        where: { id: articleId },
        select: { seuilAlerte: true },
      });
      if (!article) throw introuvable('Article');
      const soldes = (
        await tx.solde.findMany({
          where: { articleId },
          select: {
            quantite: true,
            emplacement: { select: { id: true, nom: true, archive: true } },
          },
        })
      ).toSorted((a, b) => comparerNoms(a.emplacement.nom, b.emplacement.nom));
      const total = soldes.reduce(
        (somme, s) => somme.plus(s.quantite),
        new Decimal(0),
      );

      // Coût unitaire : le même qu'un transfert (coût moyen ; en PEPS, valeur des couches ÷ stock).
      let coutUnitaire = new Decimal(0);
      if (voirCouts) {
        const { methodeValorisation } = await tx.entreprise.findUniqueOrThrow({
          where: { id: utilisateur.entrepriseId },
          select: { methodeValorisation: true },
        });
        coutUnitaire = await coutActuel(tx, articleId, methodeValorisation);
      }
      const valeurDe = (quantite: Prisma.Decimal) =>
        montantTexte(arrondirMontant(quantite.times(coutUnitaire)));

      return {
        total: nombreTexte(total),
        seuilAlerte:
          article.seuilAlerte === null
            ? null
            : nombreTexte(article.seuilAlerte),
        stockBas: article.seuilAlerte !== null && total.lt(article.seuilAlerte),
        emplacements: soldes.map((s) => ({
          emplacement: s.emplacement,
          quantite: nombreTexte(s.quantite),
          ...(voirCouts && { valeur: valeurDe(s.quantite) }),
        })),
        ...(voirCouts && {
          coutUnitaire: nombreTexte(coutUnitaire),
          valeur: valeurDe(total),
        }),
      };
    });
  }
}

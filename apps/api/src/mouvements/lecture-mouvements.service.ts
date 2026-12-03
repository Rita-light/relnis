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
import { arrondirCout, arrondirMontant } from './valorisation.js';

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
      return {
        mouvements: mouvements.map((m) => presenter(m, voirCouts)),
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
      return presenter(mouvement, voirCouts);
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

      // Coût unitaire : le coût moyen ; en PEPS, la valeur des couches restantes ÷ la quantité.
      let coutUnitaire = new Decimal(0);
      if (voirCouts) {
        const { methodeValorisation } = await tx.entreprise.findUniqueOrThrow({
          where: { id: utilisateur.entrepriseId },
          select: { methodeValorisation: true },
        });
        const cout = await tx.coutArticle.findFirst({ where: { articleId } });
        coutUnitaire = cout?.coutMoyen ?? new Decimal(0);
        if (methodeValorisation === 'PEPS') {
          const couches = await tx.coucheCout.findMany({
            where: { articleId, NOT: { quantiteRestante: 0 } },
            select: { quantiteRestante: true, coutUnitaire: true },
          });
          const valeur = couches.reduce(
            (v, c) => v.plus(c.quantiteRestante.times(c.coutUnitaire)),
            new Decimal(0),
          );
          coutUnitaire = total.isZero()
            ? (cout?.dernierCout ?? new Decimal(0))
            : arrondirCout(valeur.div(total));
        }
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

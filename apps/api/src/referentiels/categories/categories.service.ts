import { HttpStatus, Injectable } from '@nestjs/common';
import { ErreurApi } from '../../commun/erreur-api.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { ServiceListe, type Tx, type Valeurs } from '../service-liste.js';
import { CreerCategorieDto } from './categorie.dto.js';

const CHAMPS = {
  id: true,
  nom: true,
  parentId: true,
  archive: true,
} satisfies Prisma.CategorieSelect;

type Categorie = Prisma.CategorieGetPayload<{ select: typeof CHAMPS }>;

/** Catégories sur 2 niveaux : catégorie principale, puis sous-catégorie (ex. Plomberie → Raccords). */
@Injectable()
export class CategoriesService extends ServiceListe<
  Categorie,
  CreerCategorieDto
> {
  protected readonly element = 'categorie';
  protected readonly table = 'categories';

  protected tous(tx: Tx) {
    return tx.categorie.findMany({ select: CHAMPS });
  }

  protected une(tx: Tx, id: string) {
    return tx.categorie.findUnique({ where: { id }, select: CHAMPS });
  }

  // Nom unique sous un même parent (deux « Divers » sous deux parents différents : permis).
  protected voisines(tx: Tx, { parentId }: Valeurs<Categorie>) {
    return tx.categorie.findMany({ where: { parentId }, select: CHAMPS });
  }

  protected nouvelle(dto: CreerCategorieDto): Valeurs<Categorie> {
    return { nom: dto.nom, parentId: dto.parentId ?? null, archive: false };
  }

  protected inserer(tx: Tx, entrepriseId: string, valeurs: Valeurs<Categorie>) {
    return tx.categorie.create({
      data: { ...valeurs, entrepriseId },
      select: CHAMPS,
    });
  }

  protected changer(tx: Tx, id: string, valeurs: Partial<Valeurs<Categorie>>) {
    return tx.categorie.update({
      where: { id },
      data: valeurs,
      select: CHAMPS,
    });
  }

  protected effacer(tx: Tx, id: string) {
    return tx.categorie.delete({ where: { id } });
  }

  protected async verifier(
    tx: Tx,
    apres: Valeurs<Categorie>,
    avant?: Categorie,
  ) {
    const sousCategories = (archive?: boolean) =>
      avant
        ? tx.categorie.count({ where: { parentId: avant.id, archive } })
        : Promise.resolve(0);

    // Archiver une parente : ses sous-catégories actives d'abord.
    if (apres.archive && !avant?.archive && (await sousCategories(false)) > 0) {
      throw new ErreurApi(
        HttpStatus.CONFLICT,
        'SOUS_CATEGORIES_ACTIVES',
        'Archivez d’abord ses sous-catégories',
      );
    }
    if (apres.parentId === null) return; // catégorie principale : rien d'autre à vérifier

    if (apres.parentId === avant?.id) {
      throw new ErreurApi(
        HttpStatus.BAD_REQUEST,
        'PARENTE_INVALIDE',
        'Une catégorie ne peut pas être sa propre parente',
      );
    }
    // Le RLS cache les catégories des autres entreprises : introuvable pour nous.
    const parente = await tx.categorie.findUnique({
      where: { id: apres.parentId },
      select: { parentId: true, archive: true },
    });
    if (!parente) {
      throw new ErreurApi(
        HttpStatus.BAD_REQUEST,
        'PARENTE_INVALIDE',
        'Catégorie parente introuvable',
      );
    }
    // 2 niveaux au plus : la parente est principale, et la catégorie n'a pas de sous-catégorie.
    if (parente.parentId !== null || (await sousCategories()) > 0) {
      throw new ErreurApi(
        HttpStatus.BAD_REQUEST,
        'NIVEAUX_DEPASSES',
        'Deux niveaux au plus : catégorie, puis sous-catégorie',
      );
    }
    if (parente.archive && !apres.archive) {
      throw new ErreurApi(
        HttpStatus.BAD_REQUEST,
        'PARENTE_ARCHIVEE',
        'La catégorie parente est archivée : restaurez-la d’abord',
      );
    }
  }
}

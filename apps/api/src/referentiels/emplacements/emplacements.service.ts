import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { ServiceListe, type Tx, type Valeurs } from '../service-liste.js';
import { CreerEmplacementDto } from './emplacement.dto.js';

const CHAMPS = {
  id: true,
  nom: true,
  type: true,
  adresse: true,
  archive: true,
} satisfies Prisma.EmplacementSelect;

type Emplacement = Prisma.EmplacementGetPayload<{ select: typeof CHAMPS }>;

@Injectable()
export class EmplacementsService extends ServiceListe<
  Emplacement,
  CreerEmplacementDto
> {
  protected readonly element = 'emplacement';
  protected readonly table = 'emplacements';

  protected tous(tx: Tx) {
    return tx.emplacement.findMany({ select: CHAMPS });
  }

  protected une(tx: Tx, id: string) {
    return tx.emplacement.findUnique({ where: { id }, select: CHAMPS });
  }

  // Nom unique dans toute l'entreprise.
  protected voisines(tx: Tx) {
    return tx.emplacement.findMany({ select: CHAMPS });
  }

  protected nouvelle(dto: CreerEmplacementDto): Valeurs<Emplacement> {
    return {
      nom: dto.nom,
      type: dto.type,
      adresse: dto.adresse ?? null,
      archive: false,
    };
  }

  protected inserer(
    tx: Tx,
    entrepriseId: string,
    valeurs: Valeurs<Emplacement>,
  ) {
    return tx.emplacement.create({
      data: { ...valeurs, entrepriseId },
      select: CHAMPS,
    });
  }

  protected changer(
    tx: Tx,
    id: string,
    valeurs: Partial<Valeurs<Emplacement>>,
  ) {
    return tx.emplacement.update({
      where: { id },
      data: valeurs,
      select: CHAMPS,
    });
  }

  protected effacer(tx: Tx, id: string) {
    return tx.emplacement.delete({ where: { id } });
  }
}

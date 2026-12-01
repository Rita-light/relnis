import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { ServiceListe, type Tx, type Valeurs } from '../service-liste.js';
import { CreerUniteDto } from './unite.dto.js';

const CHAMPS = {
  id: true,
  nom: true,
  symbole: true,
  archive: true,
} satisfies Prisma.UniteSelect;

type Unite = Prisma.UniteGetPayload<{ select: typeof CHAMPS }>;

@Injectable()
export class UnitesService extends ServiceListe<Unite, CreerUniteDto> {
  protected readonly element = 'unite';
  protected readonly table = 'unites';

  protected tous(tx: Tx) {
    return tx.unite.findMany({ select: CHAMPS });
  }

  protected une(tx: Tx, id: string) {
    return tx.unite.findUnique({ where: { id }, select: CHAMPS });
  }

  // Nom unique dans toute l'entreprise (le symbole peut se répéter).
  protected voisines(tx: Tx) {
    return tx.unite.findMany({ select: CHAMPS });
  }

  protected nouvelle(dto: CreerUniteDto): Valeurs<Unite> {
    return { nom: dto.nom, symbole: dto.symbole, archive: false };
  }

  protected inserer(tx: Tx, entrepriseId: string, valeurs: Valeurs<Unite>) {
    return tx.unite.create({
      data: { ...valeurs, entrepriseId },
      select: CHAMPS,
    });
  }

  protected changer(tx: Tx, id: string, valeurs: Partial<Valeurs<Unite>>) {
    return tx.unite.update({ where: { id }, data: valeurs, select: CHAMPS });
  }

  protected effacer(tx: Tx, id: string) {
    return tx.unite.delete({ where: { id } });
  }
}

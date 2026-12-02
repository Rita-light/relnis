import { Injectable } from '@nestjs/common';
import type { Prisma } from '../../generated/prisma/client.js';
import { ServiceListe, type Tx, type Valeurs } from '../service-liste.js';
import { CreerMotifDto } from './motif.dto.js';

const CHAMPS = {
  id: true,
  nom: true,
  type: true,
  archive: true,
} satisfies Prisma.MotifSelect;

type Motif = Prisma.MotifGetPayload<{ select: typeof CHAMPS }>;

@Injectable()
export class MotifsService extends ServiceListe<Motif, CreerMotifDto> {
  protected readonly element = 'motif';
  protected readonly table = 'motifs';

  protected tous(tx: Tx) {
    return tx.motif.findMany({ select: CHAMPS });
  }

  protected une(tx: Tx, id: string) {
    return tx.motif.findUnique({ where: { id }, select: CHAMPS });
  }

  // Nom unique par type : « Perte » peut exister en sortie et en ajustement.
  protected voisines(tx: Tx, { type }: Valeurs<Motif>) {
    return tx.motif.findMany({ where: { type }, select: CHAMPS });
  }

  protected nouvelle(dto: CreerMotifDto): Valeurs<Motif> {
    return { nom: dto.nom, type: dto.type, archive: false };
  }

  protected inserer(tx: Tx, entrepriseId: string, valeurs: Valeurs<Motif>) {
    return tx.motif.create({
      data: { ...valeurs, entrepriseId },
      select: CHAMPS,
    });
  }

  protected changer(tx: Tx, id: string, valeurs: Partial<Valeurs<Motif>>) {
    return tx.motif.update({ where: { id }, data: valeurs, select: CHAMPS });
  }

  protected effacer(tx: Tx, id: string) {
    return tx.motif.delete({ where: { id } });
  }
}

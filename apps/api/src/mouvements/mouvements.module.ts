import { Module } from '@nestjs/common';
import { AnnulationsService } from './annulations.service.js';
import { LectureMouvementsService } from './lecture-mouvements.service.js';
import { MouvementsController } from './mouvements.controller.js';
import { MouvementsService } from './mouvements.service.js';
import { StockController } from './stock.controller.js';
import { TransfertsController } from './transferts.controller.js';
import { TransfertsService } from './transferts.service.js';

/** Mouvements de stock : soldes, coûts (moyen ou PEPS), numéros, idempotence, transferts. */
@Module({
  controllers: [MouvementsController, StockController, TransfertsController],
  providers: [
    MouvementsService,
    LectureMouvementsService,
    TransfertsService,
    AnnulationsService,
  ],
})
export class MouvementsModule {}

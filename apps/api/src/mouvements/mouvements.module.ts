import { Module } from '@nestjs/common';
import { LectureMouvementsService } from './lecture-mouvements.service.js';
import { MouvementsController } from './mouvements.controller.js';
import { MouvementsService } from './mouvements.service.js';
import { StockController } from './stock.controller.js';

/** Mouvements de stock : soldes, coûts (moyen ou PEPS), numéros, idempotence. */
@Module({
  controllers: [MouvementsController, StockController],
  providers: [MouvementsService, LectureMouvementsService],
})
export class MouvementsModule {}

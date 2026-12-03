import { Module } from '@nestjs/common';
import { MouvementsController } from './mouvements.controller.js';
import { MouvementsService } from './mouvements.service.js';

/** Mouvements de stock : soldes, coûts (moyen ou PEPS), numéros, idempotence. */
@Module({
  controllers: [MouvementsController],
  providers: [MouvementsService],
})
export class MouvementsModule {}

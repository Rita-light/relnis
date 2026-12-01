import { Module } from '@nestjs/common';
import { EntrepriseController } from './entreprise.controller.js';
import { EntrepriseService } from './entreprise.service.js';

/** Paramètres de l'entreprise : lecture pour tous, modification par l'administrateur. */
@Module({
  controllers: [EntrepriseController],
  providers: [EntrepriseService],
})
export class EntrepriseModule {}

import { Module } from '@nestjs/common';
import { UtilisateursController } from './utilisateurs.controller.js';
import { UtilisateursService } from './utilisateurs.service.js';

/** L'équipe de l'entreprise : rôles, désactivation, dernier administrateur protégé. */
@Module({
  controllers: [UtilisateursController],
  providers: [UtilisateursService],
})
export class UtilisateursModule {}

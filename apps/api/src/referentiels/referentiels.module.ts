import { Module } from '@nestjs/common';
import { CategoriesController } from './categories/categories.controller.js';
import { CategoriesService } from './categories/categories.service.js';
import { EmplacementsController } from './emplacements/emplacements.controller.js';
import { EmplacementsService } from './emplacements/emplacements.service.js';
import { MotifsController } from './motifs/motifs.controller.js';
import { MotifsService } from './motifs/motifs.service.js';
import { UnitesController } from './unites/unites.controller.js';
import { UnitesService } from './unites/unites.service.js';

/** Listes de base : emplacements, catégories, unités, motifs (lecture pour tous). */
@Module({
  controllers: [
    EmplacementsController,
    CategoriesController,
    UnitesController,
    MotifsController,
  ],
  providers: [
    EmplacementsService,
    CategoriesService,
    UnitesService,
    MotifsService,
  ],
})
export class ReferentielsModule {}

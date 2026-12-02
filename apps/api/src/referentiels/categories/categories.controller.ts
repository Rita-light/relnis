import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiConflictResponse,
  ApiCookieAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { UtilisateurCourant } from '../../auth/garde-connexion.js';
import { COOKIE_ACCES, type UtilisateurConnecte } from '../../auth/session.js';
import { type Provenance, ProvenanceRequete } from '../../journal/journal.js';
import { Permission } from '../../permissions/garde-permission.js';
import { CreerCategorieDto, ModifierCategorieDto } from './categorie.dto.js';
import { CategoriesService } from './categories.service.js';

/** Routes /api/v1/categories : catégories et sous-catégories (2 niveaux), gérées par le gestionnaire et l’administrateur. */
@ApiTags('Listes de base')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('categories')
export class CategoriesController {
  constructor(private readonly categories: CategoriesService) {}

  // Lecture ouverte à toute personne connectée : les formulaires (sortie, transfert…) en ont besoin.
  @Get()
  @ApiOkResponse({
    description: 'Tous, archivés compris, par ordre alphabétique',
  })
  lister(@UtilisateurCourant() utilisateur: UtilisateurConnecte) {
    return this.categories.lister(utilisateur);
  }

  @Post()
  @Permission('articles.gerer')
  @ApiCreatedResponse({ description: 'Catégorie créée' })
  @ApiBadRequestResponse({
    description:
      'DONNEES_INVALIDES, PARENTE_INVALIDE, NIVEAUX_DEPASSES ou PARENTE_ARCHIVEE',
  })
  @ApiConflictResponse({ description: 'NOM_DEJA_UTILISE' })
  creer(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Body() dto: CreerCategorieDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.categories.creer(utilisateur, dto, provenance);
  }

  @Patch(':id')
  @Permission('articles.gerer')
  @ApiOkResponse({ description: 'Catégorie modifiée, archivée ou restaurée' })
  @ApiBadRequestResponse({
    description:
      'DONNEES_INVALIDES, PARENTE_INVALIDE, NIVEAUX_DEPASSES ou PARENTE_ARCHIVEE',
  })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({
    description: 'NOM_DEJA_UTILISE ou SOUS_CATEGORIES_ACTIVES',
  })
  modifier(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierCategorieDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.categories.modifier(utilisateur, id, dto, provenance);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('articles.gerer')
  @ApiNoContentResponse({
    description: 'Supprimée (elle n’avait jamais servi)',
  })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({ description: 'ELEMENT_UTILISE : archivez-la plutôt' })
  async supprimer(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    await this.categories.supprimer(utilisateur, id, provenance);
  }
}

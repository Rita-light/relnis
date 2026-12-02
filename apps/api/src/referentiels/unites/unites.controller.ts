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
import { CreerUniteDto, ModifierUniteDto } from './unite.dto.js';
import { UnitesService } from './unites.service.js';

/** Routes /api/v1/unites : unités de mesure (pièce, boîte, mètre…), gérées par le gestionnaire et l’administrateur. */
@ApiTags('Listes de base')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('unites')
export class UnitesController {
  constructor(private readonly unites: UnitesService) {}

  // Lecture ouverte à toute personne connectée : les formulaires (sortie, transfert…) en ont besoin.
  @Get()
  @ApiOkResponse({
    description: 'Tous, archivés compris, par ordre alphabétique',
  })
  lister(@UtilisateurCourant() utilisateur: UtilisateurConnecte) {
    return this.unites.lister(utilisateur);
  }

  @Post()
  @Permission('articles.gerer')
  @ApiCreatedResponse({ description: 'Unité créée' })
  @ApiBadRequestResponse({ description: 'DONNEES_INVALIDES' })
  @ApiConflictResponse({ description: 'NOM_DEJA_UTILISE' })
  creer(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Body() dto: CreerUniteDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.unites.creer(utilisateur, dto, provenance);
  }

  @Patch(':id')
  @Permission('articles.gerer')
  @ApiOkResponse({ description: 'Unité modifiée, archivée ou restaurée' })
  @ApiBadRequestResponse({ description: 'DONNEES_INVALIDES' })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({ description: 'NOM_DEJA_UTILISE' })
  modifier(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierUniteDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.unites.modifier(utilisateur, id, dto, provenance);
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
    await this.unites.supprimer(utilisateur, id, provenance);
  }
}

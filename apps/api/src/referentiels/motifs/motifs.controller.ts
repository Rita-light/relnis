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
import { CreerMotifDto, ModifierMotifDto } from './motif.dto.js';
import { MotifsService } from './motifs.service.js';

/** Routes /api/v1/motifs : motifs des mouvements (entrée, sortie, ajustement), gérés par l’administrateur. */
@ApiTags('Listes de base')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('motifs')
export class MotifsController {
  constructor(private readonly motifs: MotifsService) {}

  // Lecture ouverte à toute personne connectée : les formulaires (sortie, transfert…) en ont besoin.
  @Get()
  @ApiOkResponse({
    description: 'Tous, archivés compris, par ordre alphabétique',
  })
  lister(@UtilisateurCourant() utilisateur: UtilisateurConnecte) {
    return this.motifs.lister(utilisateur);
  }

  @Post()
  @Permission('entreprise.parametrer')
  @ApiCreatedResponse({ description: 'Motif créé' })
  @ApiBadRequestResponse({ description: 'DONNEES_INVALIDES' })
  @ApiConflictResponse({ description: 'NOM_DEJA_UTILISE' })
  creer(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Body() dto: CreerMotifDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.motifs.creer(utilisateur, dto, provenance);
  }

  @Patch(':id')
  @Permission('entreprise.parametrer')
  @ApiOkResponse({ description: 'Motif modifié, archivé ou restauré' })
  @ApiBadRequestResponse({ description: 'DONNEES_INVALIDES' })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({ description: 'NOM_DEJA_UTILISE' })
  modifier(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierMotifDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.motifs.modifier(utilisateur, id, dto, provenance);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('entreprise.parametrer')
  @ApiNoContentResponse({ description: 'Supprimé (il n’avait jamais servi)' })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({ description: 'ELEMENT_UTILISE : archivez-le plutôt' })
  async supprimer(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    await this.motifs.supprimer(utilisateur, id, provenance);
  }
}

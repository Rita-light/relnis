import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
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
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { minutes, Throttle } from '@nestjs/throttler';
import { type Provenance, ProvenanceRequete } from '../journal/journal.js';
import { Permission } from '../permissions/garde-permission.js';
import { InviterDto } from './dto/inviter.dto.js';
import { UtilisateurCourant } from './garde-connexion.js';
import { InvitationsService } from './invitations.service.js';
import { COOKIE_ACCES, type UtilisateurConnecte } from './session.js';

/** Routes /api/v1/invitations : l'administrateur invite, réinvite et annule. Accepter : /auth/…. */
@ApiTags('Utilisateurs')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('invitations')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Get()
  @Permission('utilisateurs.gerer')
  @ApiOkResponse({
    description: 'En attente ou expirées (statut), les plus récentes d’abord',
  })
  lister(@UtilisateurCourant() utilisateur: UtilisateurConnecte) {
    return this.invitations.lister(utilisateur);
  }

  // La même adresse une deuxième fois : nouveau lien (l'ancien cesse de fonctionner), 3 jours de plus.
  @Post()
  @Permission('utilisateurs.gerer')
  @Throttle({ default: { limit: 20, ttl: minutes(15) } }) // chaque invitation envoie un courriel
  @ApiCreatedResponse({
    description: 'Courriel envoyé, invitation enregistrée',
  })
  @ApiBadRequestResponse({ description: 'DONNEES_INVALIDES' })
  @ApiConflictResponse({
    description: 'COURRIEL_DEJA_UTILISE ou ENVOI_EN_COURS',
  })
  @ApiServiceUnavailableResponse({
    description: 'COURRIEL_NON_ENVOYE : rien n’a changé',
  })
  inviter(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Body() dto: InviterDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.invitations.inviter(utilisateur, dto, provenance);
  }

  @Post(':id/annuler')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('utilisateurs.gerer')
  @ApiNoContentResponse({
    description: 'Annulée : son lien ne fonctionne plus',
  })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({ description: 'INVITATION_ACCEPTEE' })
  async annuler(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    await this.invitations.annuler(utilisateur, id, provenance);
  }
}

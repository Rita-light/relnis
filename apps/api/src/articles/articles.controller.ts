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
  Query,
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
import { UtilisateurCourant } from '../auth/garde-connexion.js';
import { COOKIE_ACCES, type UtilisateurConnecte } from '../auth/session.js';
import { type Provenance, ProvenanceRequete } from '../journal/journal.js';
import { Permission } from '../permissions/garde-permission.js';
import { ArticlesService } from './articles.service.js';
import { CreerArticleDto, ModifierArticleDto } from './dto/article.dto.js';
import { ListerArticlesDto } from './dto/lister-articles.dto.js';

const REFUS_VERIFICATION =
  'DONNEES_INVALIDES, UNITE_INVALIDE, CATEGORIE_INVALIDE ou CONVERSION_INVALIDE';
const REFUS_DOUBLON = 'SKU_DEJA_UTILISE ou CODE_BARRES_DEJA_UTILISE';

/** Routes /api/v1/articles : lues par qui voit le stock, gérées par le gestionnaire et l’administrateur. */
@ApiTags('Articles')
@ApiCookieAuth(COOKIE_ACCES)
@ApiUnauthorizedResponse({ description: 'NON_AUTHENTIFIE' })
@Controller('articles')
export class ArticlesController {
  constructor(private readonly articles: ArticlesService) {}

  @Get()
  @Permission('stock.voir')
  @ApiOkResponse({
    description:
      '{ articles, total, page, parPage } : une page, triée dans l’ordre français (nombres compris)',
  })
  @ApiBadRequestResponse({ description: 'DONNEES_INVALIDES' })
  lister(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Query() filtres: ListerArticlesDto,
  ) {
    return this.articles.lister(utilisateur, filtres);
  }

  // Le prix de vente est visible de tous ceux qui voient les articles ; les coûts viendront à part.
  @Get(':id')
  @Permission('stock.voir')
  @ApiOkResponse({
    description: 'Fiche : codes-barres, unités secondaires, prix de vente',
  })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  lire(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.articles.lire(utilisateur, id);
  }

  @Post()
  @Permission('articles.gerer')
  @ApiCreatedResponse({ description: 'Article créé (sa fiche)' })
  @ApiBadRequestResponse({ description: REFUS_VERIFICATION })
  @ApiConflictResponse({ description: REFUS_DOUBLON })
  creer(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Body() dto: CreerArticleDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.articles.creer(utilisateur, dto, provenance);
  }

  @Patch(':id')
  @Permission('articles.gerer')
  @ApiOkResponse({ description: 'Article modifié, archivé ou restauré' })
  @ApiBadRequestResponse({ description: REFUS_VERIFICATION })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({ description: REFUS_DOUBLON })
  modifier(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModifierArticleDto,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    return this.articles.modifier(utilisateur, id, dto, provenance);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @Permission('articles.gerer')
  @ApiNoContentResponse({ description: 'Supprimé (il n’avait jamais servi)' })
  @ApiNotFoundResponse({ description: 'INTROUVABLE' })
  @ApiConflictResponse({ description: 'ELEMENT_UTILISE : archivez-le plutôt' })
  async supprimer(
    @UtilisateurCourant() utilisateur: UtilisateurConnecte,
    @Param('id', ParseUUIDPipe) id: string,
    @ProvenanceRequete() provenance: Provenance,
  ) {
    await this.articles.supprimer(utilisateur, id, provenance);
  }
}

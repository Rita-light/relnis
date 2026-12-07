import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { FileTemplateEngine, MailModule, SmtpTransport } from '@nestjs/mail';
import { minutes, ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import type { Request } from 'express';
import { ArticlesModule } from './articles/articles.module.js';
import { AuthModule } from './auth/auth.module.js';
import { MouvementsModule } from './mouvements/mouvements.module.js';
import { DOSSIER_MODELES } from './courriels/dossier-modeles.js';
import { EntrepriseModule } from './entreprise/entreprise.module.js';
import { PermissionsModule } from './permissions/permissions.module.js';
import { PrismaModule } from './prisma/prisma.module.js';
import { RedisModule } from './redis/redis.module.js';
import { ReferentielsModule } from './referentiels/referentiels.module.js';
import { UtilisateursModule } from './utilisateurs/utilisateurs.module.js';
import { RedisService } from './redis/redis.service.js';
import { StockageLimitesRedis } from './redis/stockage-limites-redis.js';
import { SanteModule } from './sante/sante.module.js';

/** Module racine : rassemble tous les modules de l'API. */
@Module({
  imports: [
    // Lit apps/api/.env et rend les variables disponibles partout.
    ConfigModule.forRoot({ isGlobal: true }),
    // Envoi des courriels par SMTP : Mailpit en local, Brevo en changeant SMTP_URL.
    MailModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        transport: new SmtpTransport({
          url: config.getOrThrow<string>('SMTP_URL'),
          // Écrits ici pour ne jamais changer en silence. Plus courts que ceux par défaut (jusqu'à 5 min) :
          // l'administrateur qui invite attend la réponse ; un serveur bloqué doit échouer vite.
          timeouts: {
            connect: '10s',
            greeting: '10s',
            command: '20s',
            data: '30s',
          },
        }),
        // Une erreur passagère (réseau, serveur occupé) est réessayée : 3 essais, pause de 1 s puis 2 s.
        // Une erreur définitive (adresse refusée) échoue tout de suite.
        retry: { attempts: 3 },
        from: config.getOrThrow<string>('COURRIEL_EXPEDITEUR'),
        // Modèles de ./courriels/modeles, enveloppés dans layout.html. Relus à chaque envoi hors production.
        templates: new FileTemplateEngine({
          dir: DOSSIER_MODELES,
          layout: 'layout',
          cache: process.env.NODE_ENV === 'production',
        }),
      }),
    }),
    PrismaModule, // accès à la base (global)
    RedisModule, // client Redis (global)
    PermissionsModule, // grille des permissions et @Permission(…) (global)
    // Limite de débit par adresse IP, compteurs dans Redis. Plus strict sur certaines routes (@Throttle).
    ThrottlerModule.forRootAsync({
      inject: [RedisService],
      useFactory: (redis: RedisService) => ({
        throttlers: [{ ttl: minutes(1), limit: 100 }], // par défaut : 100 requêtes / minute
        storage: new StockageLimitesRedis(redis),
        errorMessage: 'Trop de demandes, réessayez dans quelques minutes',
        // Tests seulement : l'en-tête x-test-sans-limite permet d'enchaîner les requêtes.
        skipIf: (contexte) =>
          process.env.NODE_ENV === 'test' &&
          contexte.switchToHttp().getRequest<Request>().headers[
            'x-test-sans-limite'
          ] === '1',
      }),
    }),
    SanteModule, // GET /api/v1/sante
    AuthModule, // inscription, vérification du courriel, connexion
    EntrepriseModule, // GET et PATCH /api/v1/entreprise
    ReferentielsModule, // /api/v1/emplacements, categories, unites, motifs
    UtilisateursModule, // GET /api/v1/utilisateurs, PATCH /api/v1/utilisateurs/:id
    ArticlesModule, // /api/v1/articles
    MouvementsModule, // /api/v1/mouvements
  ],
  providers: [
    // Limite de débit appliquée à toutes les routes.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}

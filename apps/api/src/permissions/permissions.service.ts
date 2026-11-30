import { Injectable } from '@nestjs/common';
import type { UtilisateurConnecte } from '../auth/session.js';
import { PrismaService } from '../prisma/prisma.service.js';
import { type Ecart } from './grille.js';

@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Les écarts choisis par l'entreprise pour le rôle de la personne connectée.
   * Entreprise et rôle viennent du jeton (jamais de la requête) ; le RLS ne laisse voir que cette entreprise.
   */
  ecarts({ entrepriseId, role }: UtilisateurConnecte): Promise<Ecart[]> {
    return this.prisma.avecEntreprise(entrepriseId, (tx) =>
      tx.permission.findMany({
        where: { role },
        select: { role: true, action: true, autorise: true },
      }),
    );
  }
}

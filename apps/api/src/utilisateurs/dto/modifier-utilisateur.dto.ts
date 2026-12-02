import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum } from 'class-validator';
import { Facultatif } from '../../commun/validations.js';
import { Role } from '../../generated/prisma/enums.js';

/** Changer le rôle ou le statut d'une personne ; un champ absent reste tel quel, null est refusé. */
export class ModifierUtilisateurDto {
  @ApiPropertyOptional({ enum: Role, example: Role.GESTIONNAIRE })
  @Facultatif()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({ description: 'false : désactiver ; true : réactiver' })
  @Facultatif()
  @IsBoolean()
  actif?: boolean;
}

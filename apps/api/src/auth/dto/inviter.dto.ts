import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsEnum, MaxLength } from 'class-validator';
import { courrielNormalise } from '../../commun/transformations.js';
import { Role } from '../../generated/prisma/enums.js';

/** Inviter une personne, ou la réinviter (nouveau lien : l'ancien cesse de fonctionner). */
export class InviterDto {
  @ApiProperty({ example: 'luc@plomberie-tremblay.ca', maxLength: 254 })
  @Transform(courrielNormalise)
  @IsEmail()
  @MaxLength(254)
  courriel: string;

  @ApiProperty({ enum: Role, example: Role.EMPLOYE })
  @IsEnum(Role)
  role: Role;
}

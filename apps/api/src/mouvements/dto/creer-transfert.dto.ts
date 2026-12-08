import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';
import { nombreNormalise } from '../../commun/quantites.js';
import { texteOuNull } from '../../commun/transformations.js';
import { FORMAT_QUANTITE_SAISIE } from './creer-mouvement.dto.js';

/** Un transfert : une quantité d'un article, d'un emplacement vers un autre. */
export class CreerTransfertDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  articleId: string;

  @ApiProperty({ format: 'uuid', description: 'D’où part le stock' })
  @IsUUID()
  emplacementDepartId: string;

  @ApiProperty({ format: 'uuid', description: 'Où il arrive' })
  @IsUUID()
  emplacementArriveeId: string;

  @ApiProperty({
    example: '3',
    description: 'Dans l’unité choisie, plus grande que 0',
  })
  @Transform(nombreNormalise(FORMAT_QUANTITE_SAISIE))
  @IsString()
  @Matches(FORMAT_QUANTITE_SAISIE)
  quantite: string;

  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Absente : l’unité de base',
  })
  @IsOptional()
  @IsUUID()
  uniteId?: string;

  @ApiPropertyOptional({ maxLength: 500, nullable: true })
  @IsOptional()
  @Transform(texteOuNull)
  @IsString()
  @MaxLength(500)
  commentaire?: string | null;
}

import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import {
  sansEspacesAutour,
  texteOuNull,
} from '../../commun/transformations.js';
import { Facultatif } from '../../commun/validations.js';
import { TypeEmplacement } from '../../generated/prisma/enums.js';

export class CreerEmplacementDto {
  @ApiProperty({ example: 'Camion 1', maxLength: 100 })
  @Transform(sansEspacesAutour)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nom: string;

  @ApiProperty({ enum: TypeEmplacement, example: TypeEmplacement.VEHICULE })
  @IsEnum(TypeEmplacement)
  type: TypeEmplacement;

  // null ou texte vide : pas d'adresse.
  @ApiPropertyOptional({
    example: '12, rue du Port, Québec',
    maxLength: 300,
    nullable: true,
  })
  @IsOptional()
  @Transform(texteOuNull)
  @IsString()
  @MaxLength(300)
  adresse?: string | null;
}

/** Un champ absent reste tel quel ; null n'est accepté que pour l'adresse (effacée). */
export class ModifierEmplacementDto extends PartialType(CreerEmplacementDto, {
  skipNullProperties: false,
}) {
  @ApiPropertyOptional({ description: 'true : archiver ; false : restaurer' })
  @Facultatif()
  @IsBoolean()
  archive?: boolean;
}

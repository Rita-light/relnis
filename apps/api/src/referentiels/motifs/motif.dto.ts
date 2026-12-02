import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import { sansEspacesAutour } from '../../commun/transformations.js';
import { Facultatif } from '../../commun/validations.js';
import { TypeMotif } from '../../generated/prisma/enums.js';

export class CreerMotifDto {
  @ApiProperty({ example: 'Don', maxLength: 100 })
  @Transform(sansEspacesAutour)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nom: string;

  @ApiProperty({ enum: TypeMotif, example: TypeMotif.SORTIE })
  @IsEnum(TypeMotif)
  type: TypeMotif;
}

/** Un champ absent reste tel quel ; null est refusé. */
export class ModifierMotifDto extends PartialType(CreerMotifDto, {
  skipNullProperties: false,
}) {
  @ApiPropertyOptional({ description: 'true : archiver ; false : restaurer' })
  @Facultatif()
  @IsBoolean()
  archive?: boolean;
}

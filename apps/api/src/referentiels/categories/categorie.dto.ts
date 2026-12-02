import { ApiProperty, ApiPropertyOptional, PartialType } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { sansEspacesAutour } from '../../commun/transformations.js';
import { Facultatif } from '../../commun/validations.js';

export class CreerCategorieDto {
  @ApiProperty({ example: 'Raccords', maxLength: 100 })
  @Transform(sansEspacesAutour)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nom: string;

  // Absente ou null : catégorie principale. Sinon, une catégorie principale (2 niveaux au plus).
  @ApiPropertyOptional({ format: 'uuid', nullable: true })
  @IsOptional()
  @IsUUID()
  parentId?: string | null;
}

/** Un champ absent reste tel quel ; parentId à null : devient une catégorie principale. */
export class ModifierCategorieDto extends PartialType(CreerCategorieDto, {
  skipNullProperties: false,
}) {
  @ApiPropertyOptional({ description: 'true : archiver ; false : restaurer' })
  @Facultatif()
  @IsBoolean()
  archive?: boolean;
}

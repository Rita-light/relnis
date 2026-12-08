import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsString, MaxLength, MinLength } from 'class-validator';

/** Annuler un mouvement : un motif est obligatoire (il reste dans l'historique). */
export class AnnulerMouvementDto {
  @ApiProperty({ example: 'Quantité saisie en double', maxLength: 500 })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  motif: string;
}

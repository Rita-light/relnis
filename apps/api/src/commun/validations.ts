import { ValidateIf } from 'class-validator';

/**
 * Champ facultatif d'une modification : absent, il reste tel quel.
 * Contrairement à @IsOptional(), null n'est pas ignoré : il est vérifié, donc refusé par @IsString()…
 */
export const Facultatif = () =>
  ValidateIf((_dto: object, valeur: unknown) => valeur !== undefined);

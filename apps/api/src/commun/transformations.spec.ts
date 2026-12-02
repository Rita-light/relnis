import {
  booleenDeRequete,
  chacunSansEspacesAutour,
  courrielNormalise,
  majusculesSansEspacesAutour,
  sansEspacesAutour,
  texteOuNull,
} from './transformations.js';

// @Transform appelle ces fonctions avec { value } : on fait pareil.
describe('transformations des DTO', () => {
  it('retire les espaces au début et à la fin', () => {
    expect(sansEspacesAutour({ value: '  Marie  ' })).toBe('Marie');
  });

  it('met le courriel en minuscules, sans espaces autour', () => {
    expect(courrielNormalise({ value: ' Marie@Exemple.CA ' })).toBe(
      'marie@exemple.ca',
    );
  });

  it('un texte vide ou fait d’espaces devient null (champ effacé)', () => {
    expect(texteOuNull({ value: ' 12, rue du Port ' })).toBe('12, rue du Port');
    expect(texteOuNull({ value: '   ' })).toBeNull();
  });

  it('met un SKU en majuscules, sans espaces autour', () => {
    expect(majusculesSansEspacesAutour({ value: ' pvc-12 ' })).toBe('PVC-12');
  });

  it('« true » et « false » d’une adresse deviennent des booléens ; le reste ne change pas', () => {
    expect(booleenDeRequete({ value: 'true' })).toBe(true);
    expect(booleenDeRequete({ value: 'false' })).toBe(false);
    expect(booleenDeRequete({ value: 'oui' })).toBe('oui');
  });

  it('retire les espaces autour de chaque texte d’une liste', () => {
    expect(chacunSansEspacesAutour({ value: [' 123 ', 456] })).toEqual([
      '123',
      456,
    ]);
  });

  it('laisse intacte une valeur qui n’est pas du texte (la validation la refusera ensuite)', () => {
    expect(sansEspacesAutour({ value: 42 })).toBe(42);
    expect(courrielNormalise({ value: null })).toBeNull();
    expect(texteOuNull({ value: 42 })).toBe(42);
    expect(majusculesSansEspacesAutour({ value: 42 })).toBe(42);
    expect(chacunSansEspacesAutour({ value: '123' })).toBe('123');
  });
});

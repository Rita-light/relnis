import { formaterQuantite } from '@/shared/lib/montants'

/** « +75 pc (3 bte) » : quantité signée en unité de base, et la saisie si elle était dans une autre unité. */
export function texteQuantite(
  m: { quantite: string; quantiteSaisie: string; uniteSaisie: { symbole: string } },
  symboleBase: string,
  langue: string,
): string {
  const signe = Number(m.quantite) > 0 ? '+' : '−'
  const enBase = `${signe}${formaterQuantite(m.quantite.replace('-', ''), langue)} ${symboleBase}`
  return m.uniteSaisie.symbole === symboleBase
    ? enBase
    : `${enBase} (${formaterQuantite(m.quantiteSaisie, langue)} ${m.uniteSaisie.symbole})`
}

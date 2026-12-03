-- La quantité en unité de base est exactement la saisie × le facteur du jour (l'API refuse l'inexact).
-- Garde contre une future erreur de conversion.
ALTER TABLE mouvements ADD CONSTRAINT mouvements_quantite_saisie
  CHECK (abs(quantite) = quantite_saisie * facteur_saisie);

-- Écrit à la main (revue de la 6a) : les valeurs aussi doivent se compenser.
-- Les déclencheurs de la migration précédente appellent ces fonctions par leur nom : il suffit de les remplacer.

-- Un transfert ne change pas la valeur totale : ses deux lignes s'annulent en quantité et en valeur.
CREATE OR REPLACE FUNCTION verifier_mouvements_lies() RETURNS trigger
  LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.type = 'TRANSFERT' AND (
    SELECT count(*) <> 2 OR sum(quantite) <> 0 OR sum(valeur) <> 0
      OR count(DISTINCT article_id) <> 1 OR count(DISTINCT emplacement_id) <> 2
    FROM mouvements WHERE entreprise_id = NEW.entreprise_id AND numero_transfert = NEW.numero_transfert
  ) THEN
    RAISE EXCEPTION 'transfert % : deux lignes opposées (quantité et valeur) du même article, entre deux emplacements',
      NEW.numero_transfert USING ERRCODE = 'check_violation';
  END IF;
  IF NEW.type = 'ANNULATION' AND NOT EXISTS (
    SELECT 1 FROM annulations WHERE entreprise_id = NEW.entreprise_id AND mouvement_inverse_id = NEW.id
  ) THEN
    RAISE EXCEPTION 'annulation % : pas de lien vers le mouvement annulé', NEW.numero USING ERRCODE = 'check_violation';
  END IF;
  RETURN NULL;
END $$;

-- L'inverse est au coût d'origine : sa valeur est l'opposé exact de celle du mouvement annulé
-- (un reste éventuel du coût moyen va dans son écart de régularisation, jamais dans sa valeur).
CREATE OR REPLACE FUNCTION verifier_annulation() RETURNS trigger
  LANGUAGE plpgsql AS $$
DECLARE
  original mouvements%ROWTYPE;
  inverse mouvements%ROWTYPE;
BEGIN
  SELECT * INTO original FROM mouvements WHERE id = NEW.mouvement_original_id AND entreprise_id = NEW.entreprise_id;
  SELECT * INTO inverse FROM mouvements WHERE id = NEW.mouvement_inverse_id AND entreprise_id = NEW.entreprise_id;
  IF original.type = 'ANNULATION' OR inverse.type <> 'ANNULATION'
     OR inverse.article_id <> original.article_id OR inverse.emplacement_id <> original.emplacement_id
     OR inverse.quantite <> -original.quantite OR inverse.valeur <> -original.valeur THEN
    RAISE EXCEPTION 'annulation : l''inverse doit compenser exactement le mouvement annulé (quantité et valeur)'
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END $$;

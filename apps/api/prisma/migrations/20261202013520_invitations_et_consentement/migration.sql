-- AlterEnum
ALTER TYPE "motif_fermeture" ADD VALUE 'ROLE_MODIFIE';
ALTER TYPE "motif_fermeture" ADD VALUE 'COMPTE_DESACTIVE';

-- AlterTable
ALTER TABLE "utilisateurs" ADD COLUMN     "conditions_acceptees_le" TIMESTAMPTZ(3),
ADD COLUMN     "version_conditions" VARCHAR(20);

-- CreateTable
CREATE TABLE "invitations" (
    "id" UUID NOT NULL,
    "entreprise_id" UUID NOT NULL,
    "courriel" VARCHAR(254) NOT NULL,
    "role" "role" NOT NULL,
    "invite_par_id" UUID NOT NULL,
    "jeton_hache" CHAR(64) NOT NULL,
    "expire_le" TIMESTAMPTZ(3) NOT NULL,
    "acceptee_le" TIMESTAMPTZ(3),
    "annulee_le" TIMESTAMPTZ(3),
    "cree_le" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "modifie_le" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invitations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "invitations_jeton_hache_key" ON "invitations"("jeton_hache");

-- CreateIndex
CREATE INDEX "invitations_invite_par_id_idx" ON "invitations"("invite_par_id");

-- CreateIndex
CREATE UNIQUE INDEX "invitations_entreprise_id_courriel_key" ON "invitations"("entreprise_id", "courriel");

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_entreprise_id_fkey" FOREIGN KEY ("entreprise_id") REFERENCES "entreprises"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_invite_par_id_entreprise_id_fkey" FOREIGN KEY ("invite_par_id", "entreprise_id") REFERENCES "utilisateurs"("id", "entreprise_id") ON DELETE RESTRICT ON UPDATE RESTRICT;

-- ── Ajouté à la main ─────────────────────────────────────────────────────────

-- Contrôles dans la base (l'API les vérifie aussi, avec des messages clairs).
ALTER TABLE invitations ADD CONSTRAINT invitations_courriel_minuscules
  CHECK (courriel = lower(courriel));
ALTER TABLE invitations ADD CONSTRAINT invitations_acceptee_ou_annulee
  CHECK (acceptee_le IS NULL OR annulee_le IS NULL);
-- Le consentement se prouve par sa date ET la version acceptée : l'une ne va pas sans l'autre.
ALTER TABLE utilisateurs ADD CONSTRAINT utilisateurs_consentement_complet
  CHECK ((conditions_acceptees_le IS NULL) = (version_conditions IS NULL));

-- Isolation entre entreprises, comme les autres tables (migration 20261126210000_isolation).
ALTER TABLE invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE invitations FORCE ROW LEVEL SECURITY;
CREATE POLICY isolation_entreprise ON invitations
  USING (entreprise_id = entreprise_courante()) WITH CHECK (entreprise_id = entreprise_courante());

-- Droits. relnis_app : l'administrateur invite, renvoie, annule (jamais DELETE : l'historique reste).
-- relnis_systeme : la personne invitée, pas encore connectée, voit puis accepte son invitation.
GRANT SELECT, INSERT, UPDATE ON invitations TO relnis_app;
GRANT SELECT, UPDATE ON invitations TO relnis_systeme;

-- Fermer les sessions d'une personne (rôle changé, compte désactivé) : relnis_app ne lit ni ne modifie
-- les sessions (réservées à l'authentification). Il passe par ce guichet, dans SA transaction : le
-- changement et la fermeture réussissent ou échouent ensemble. Le guichet ne ferme que les sessions
-- d'une personne de l'entreprise courante, et renvoie leurs identifiants (pour la révocation Redis).
CREATE FUNCTION fermer_sessions_utilisateur(p_utilisateur_id uuid, p_motif motif_fermeture)
  RETURNS SETOF uuid
  LANGUAGE sql
  SECURITY DEFINER
  -- Fonction exécutée avec les droits de son propriétaire : chemin de recherche figé (pas de piège).
  SET search_path = pg_catalog, public, pg_temp
  AS $$
    UPDATE sessions s
       SET fermee_le = now(), motif_fermeture = p_motif
     WHERE s.utilisateur_id = p_utilisateur_id
       AND s.fermee_le IS NULL
       AND EXISTS (SELECT 1 FROM utilisateurs u
                    WHERE u.id = p_utilisateur_id AND u.entreprise_id = entreprise_courante())
    RETURNING s.id
  $$;
REVOKE ALL ON FUNCTION fermer_sessions_utilisateur(uuid, motif_fermeture) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION fermer_sessions_utilisateur(uuid, motif_fermeture) TO relnis_app;

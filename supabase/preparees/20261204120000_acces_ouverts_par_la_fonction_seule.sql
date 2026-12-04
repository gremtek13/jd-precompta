-- UN ACCÈS CLIENT NE S'OUVRE QUE PAR LA FONCTION QUI L'OUVRE (relecture adverse des migrations 285 à 291, 04/12/2026)
-- — PRÉPARÉE, PAS APPLIQUÉE. Le récit : HISTORIQUE.md, « 04/12/2026 — RELECTURE ADVERSE DE 285 À 291 » ; l'essai :
-- supabase/essais/accesOuvertsParLaFonctionSeule.sql (sans cette migration, il CONSTATE le trou ; avec elle, il le dit
-- fermé).
--
-- POURQUOI. La policy `memberships_write` laisse INSÉRER un accès client à tout compte qui suit le dossier
-- (`admin_du_dossier`) : le chef, et aussi un simple membre de l'équipe affecté au dossier. Aucun écran ne l'emploie (l'onglet
-- Accès passe par `create-client-access`, qui écrit sous la clé du service puis atteste sous la session du cabinet ; la
-- restauration écrit sous la session du super-administrateur) — HISTORIQUE.md, « LES CHEMINS QUI POSENT OU CHANGENT
-- `droit_ventes` », la disait « tolérée ». Mais elle contourne tout ce que la fonction vérifie (23-Q2 : jamais un membre d'un
-- cabinet ni un super-administrateur comme client ; l'adresse de l'accès, celle du compte) : prouvé sur une copie de
-- réplique à 291, un membre affecté s'insère un accès client À LUI-MÊME, sous l'adresse du vrai client (la colonne `email` est
-- libre), puis agit comme le client — `marquer_document_lu` (la preuve de mise à disposition, que l'écran montre « lu par »
-- l'adresse de l'accès), `repondre_a_la_demande`, `declarer_paiement_piece`, et, sur un dossier basculé, une facture validée
-- dans la série du client plutôt que dans celle du mandataire (sans la mention du mandat). La trace des droits en garde
-- l'auteur : un initié, retrouvé après coup. Gravité faible ; le trou se ferme sans rien retirer à l'application.
--
-- CE QU'ELLE POSE : la même policy, resserrée — l'insertion directe d'un accès au seul super-administrateur (la
-- restauration), sous une session (`to authenticated` : elle visait `public`, sans effet pour l'anonyme, la règle des portes
-- d'aujourd'hui). `create-client-access` n'en voit rien (le rôle du service passe la RLS) ; la restauration non plus.
--
-- CE QU'ELLE NE CHANGE PAS : la lecture des accès (`memberships_select`), leur retrait par le cabinet
-- (`memberships_delete`), leurs droits (`changer_droits_acces`, `security definer`, qui ne passe pas par cette policy) ;
-- aucune table, colonne, fonction ni déclencheur ; aucune ligne écrite ni réécrite — les accès d'hier restent tels qu'ils
-- sont, même ouverts par l'insertion directe (l'essai ne les cherche pas : il ne rend rien qui dépende d'une ligne hors de
-- ses dossiers).
--
-- CE QU'ELLE SUPPOSE, que sa garde de tête vérifie : la policy d'hier telle qu'elle est (l'insertion, au prédicat
-- `admin_du_dossier(dossier_id)`) ; `is_super_admin()` en base ; aucun objet de cette migration.
--
-- CE QUE LE TEXTE RETIRE : rien (un `alter policy`, ni suppression ni barre oblique inverse ni retour chariot) : l'outil
-- l'applique. Son retour (supabase/preparees/retour/20261204120100) rend la policy d'hier, au mot près.
--
-- RISQUES : un essai qui insère un accès sous la session d'un compte qui n'est pas super-administrateur voit désormais
-- 42501. Les essais de supabase/essais/ rejoués sur la copie avant et après elle (la liste dans le récit) ; ceux que joue la
-- production y posent leurs accès sans session ou sous celle du chef, super-administrateur.
--
-- L'ORDRE DE MISE EN PRODUCTION : n'importe quand (aucun écran ni aucune Edge Function à basculer d'abord : rien n'emploie
-- ce chemin), puis l'essai et `supabase/essais/rls.sql` rejoués, puis les trois contrôles de l'export. VERSION PROVISOIRE :
-- le fichier prendra la version que portera sa ligne d'historique.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_controle text;
begin
  if to_regprocedure('public.is_super_admin()') is null then
    raise exception 'La fonction is_super_admin() n''est pas en base : cette migration la nomme.';
  end if;
  select pg_get_expr(p.polwithcheck, p.polrelid) into v_controle
    from pg_policy p
   where p.polrelid = 'public.memberships'::regclass and p.polname = 'memberships_write' and p.polcmd = 'a';
  if v_controle is null then
    raise exception 'La policy memberships_write (l''insertion d''un accès) n''est pas en base sous la forme attendue : rien n''est changé.';
  end if;
  if v_controle = 'is_super_admin()' then
    raise exception 'La migration acces_ouverts_par_la_fonction_seule est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if v_controle <> 'admin_du_dossier(dossier_id)' then
    raise exception 'La policy memberships_write n''est plus celle que cette migration remplace (%) : la relire avant de l''appliquer.', v_controle;
  end if;
end
$garde$;

-- ══ 1. L'insertion directe d'un accès, au super-administrateur seul ══════════
alter policy memberships_write on public.memberships to authenticated with check (public.is_super_admin());

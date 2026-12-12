-- LE COMPTE D'UNE ÉQUIPE NE REÇOIT PAS D'ACCÈS CLIENT, EN BASE (ACCEQ, la suite du 12/12/2026 de la relecture de
-- `create-client-access`). Migration PRÉPARÉE n° 46, pas appliquée : elle ne dépend d'aucune autre préparée. Le récit :
-- HISTORIQUE.md, « 12/12/2026 — ACCEQ : LE COMPTE D'UNE ÉQUIPE NE REÇOIT PAS D'ACCÈS CLIENT, EN BASE (PRÉPARÉE 46) » ; son essai :
-- supabase/essais/accesClientHorsDeLEquipe.sql (joué sans elle, ses lignes CONSTAT disent le trou ouvert ; avec elle, fermé) ;
-- son retour : supabase/preparees/retour/20261212143100_retour_acces_client_hors_de_l_equipe.sql. Le module qui redit son
-- refus, et le drapeau qui l'attend : src/lib/accesClientHorsDeLEquipe.ts (`ACCES_CLIENT_HORS_DE_L_EQUIPE_PREVU`, baissé).
--
-- POURQUOI. Un accès client (`memberships`) ouvert au compte d'un membre de l'équipe d'un cabinet (`cabinet_admins`) lui ouvre,
-- par la branche client de la RLS (`client_du_dossier`, `dossiers_select`, les policies du stockage), un dossier que le chef ne
-- lui a pas assigné : la fiche, et sous ses cases les pièces, le relevé et les fichiers, `admin_du_dossier` restant faux pour
-- lui. Établi sur une copie de réplique le 12/12/2026 (commit `981ca1ca`) : un membre assigné au dossier X ouvrait d'un seul
-- appel de `create-client-access` un accès client à un collègue non assigné, puis lui cochait les cases. La fonction le refuse
-- désormais (409) ; la base ne refusait rien elle-même : le rôle du service, le propriétaire ou une fonction `security definer`
-- écriraient encore cet accès. Un super-administrateur voit déjà tous les dossiers : un accès ne lui donnerait rien, et la
-- fonction le refuse de même (23-Q2). En production le 12/12/2026 : aucune ligne de ce genre.
--
-- CE QU'ELLE POSE, pour tout auteur :
--   1. `garder_acces_hors_de_l_equipe()`, une garde `security definer` (elle lit `cabinet_admins` et `super_admins`, que la RLS
--      cache en partie à l'appelant), `search_path` fixé, qu'aucun rôle de l'API n'exécute ;
--   2. `memberships_hors_de_l_equipe`, un déclencheur AFTER ROW INSERT OR UPDATE OF user_id, dossier_id, comme les
--      quatre gardes de la table (`garder_droit_ventes`…) : il tire après la RLS, donc après la porte `_acces_avant_les_gardes`
--      et la policy d'insertion (le super-administrateur seul, ACCES1) — un appelant que la RLS refuse voit 42501, jamais ce
--      refus, qui dirait qu'un compte est celui d'une équipe. Son nom le fait tirer APRÈS les quatre gardes AFTER de la table
--      (`memberships_dossier_du_cabinet`, `memberships_droit_*`) et avant les traces : un accès qu'une d'elles refuse garde son
--      refus d'hier, que leurs essais attendent (dossierDuCabinet, le bloc VS de rls.sql).
--   Un accès INSÉRÉ, ou qui CHANGE de compte ou de dossier, se refuse (23514) si son compte a une ligne dans `cabinet_admins`
--   (une équipe, quel que soit le cabinet) ou dans `super_admins` — sauf l'insertion du super-administrateur, sous sa session :
--   la restauration, qui réinsère les accès d'un dossier tels qu'ils étaient, l'accès « dormant » compris (voir plus bas), comme
--   ACCES1 et `garder_droit_ventes` l'exceptent. Sa mise à jour, non.
--
-- CE QU'ELLE NE CHANGE PAS, ET POURQUOI :
--   - les accès d'hier, aucune ligne lue ni réécrite : la règle juge une écriture, pas un état ;
--   - l'entrée dans l'équipe d'un client qui a des accès (23Q2Q2-Q1, tranchée le 26/10/2026 : il entre après une confirmation,
--     « ses accès restent en base », et « Retirer » de l'équipe lui rend son espace client ; le retrait de ses accès à l'entrée
--     a été écarté, 23Q2Q2Q1-Q1 (C)) : rien sur `cabinet_admins`. Ces accès « dormants » ouvrent toujours la branche client de la
--     RLS (établi sur la réplique le 12/12/2026 : la fiche, et sous « Dossier » les pièces et les fichiers), et leurs cases se
--     cochent encore : c'est la même porte, par l'autre côté, que la fiche ACCEQ-migration pose au cabinet (ACCEQ-Q1), sans rien
--     en écrire ici ;
--   - les cases d'un accès (`changer_droits_acces` et ses gardes) : une mise à jour qui ne touche ni au compte ni au dossier
--     passe ; ni policy, ni droit, ni table, ni colonne ; `create-client-access` (qui refuse déjà ce compte en 409, avant toute
--     écriture) et la restauration (sous la session du super-administrateur) n'en voient rien.
--
-- LES COURSES. Un accès inséré pendant que son compte entre dans l'équipe (deux transactions) : la garde ne voit pas la ligne
-- d'équipe qui n'est pas encore validée, et l'accès passe. Ni un verrou ni une contrainte n'y changent rien : l'ordre « l'accès,
-- puis l'entrée dans l'équipe », que 23Q2Q2-Q1 permet, mène au même état — un membre de l'équipe et son accès dormant —, et
-- seule une garde sur `cabinet_admins` qui refuserait cette entrée (contraire à 23Q2Q2-Q1) le rendrait inaccessible. La fermeture
-- de cet état est la question ACCEQ-Q1, pas un verrou.
--
-- CE QU'ELLE SUPPOSE, que sa garde de tête vérifie : `is_super_admin()`, `cabinet_admins.user_id` et `super_admins.user_id` en
-- base ; la policy d'insertion d'un accès telle qu'ACCES1 l'a posée (`is_super_admin()`, `to authenticated`) ; aucun objet de
-- cette migration.
--
-- PAR L'OUTIL : ni mot qui retire, ni barre oblique inverse, ni retour chariot. Son retour, lui, retire la garde : il se colle.
--
-- RISQUES. Un essai qui pose sans session, ou sous le rôle du service, un accès au compte d'un membre d'une équipe se voit
-- refusé. Rejoués sur une copie de la réplique à 314, avant et après elle, les 165 essais qui nomment `memberships`,
-- `cabinet_admins` ou `super_admins` : dix, qui font du compte client d'essai le chef ou le membre d'un cabinet PUIS lui ouvrent
-- un accès, ou ouvrent un accès au compte du chef, tombent. Deux sont adaptés avec elle, valables avant comme après (rls.sql,
-- bloc VS2 ; accesOuvertsParLaFonctionSeule) ; les huit autres — adresseDesAccesRetires, auteurDesOuvertures, caisse,
-- droitsAcces, factures, signeEtChronologieALaValidation, traceDesDroits, ventesFacturees — le sont AVANT le collage
-- (ACCEQ-Q2), valables avant comme après : l'accès s'ouvre au compte avant qu'il entre dans l'équipe, ou à un compte hors
-- de toute équipe, ou au compte du chef par la porte de la restauration (sa session de super-administrateur), comme rls.sql.
-- Une Edge Function qui écrirait cet accès reçoit 23514 et ses mots :
-- `create-client-access` le refuse avant (409) ; sur une course, elle redirait le refus de la base (500).
--
-- L'ORDRE DE MISE EN PRODUCTION : n'importe quand (aucun écran ni aucune Edge Function à basculer d'abord), puis son essai et
-- `supabase/essais/rls.sql` rejoués, puis les trois contrôles de l'export, puis le drapeau levé. VERSION PROVISOIRE : le
-- fichier prendra la version que portera sa ligne d'historique.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_controle text;
  v_roles text;
begin
  if to_regprocedure('public.garder_acces_hors_de_l_equipe()') is not null
     or exists (select 1 from pg_trigger t where t.tgrelid = 'public.memberships'::regclass
                  and t.tgname = 'memberships_hors_de_l_equipe') then
    raise exception 'La migration acces_client_hors_de_l_equipe est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regprocedure('public.is_super_admin()') is null then
    raise exception 'acces_client_hors_de_l_equipe : la fonction is_super_admin() n''est pas en base, et cette migration la nomme.';
  end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.cabinet_admins'::regclass
                   and a.attname = 'user_id' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.super_admins'::regclass
                      and a.attname = 'user_id' and not a.attisdropped) then
    raise exception 'acces_client_hors_de_l_equipe : cabinet_admins.user_id ou super_admins.user_id n''est pas en base : relire la migration.';
  end if;
  select pg_get_expr(p.polwithcheck, p.polrelid), p.polroles::regrole[]::text into v_controle, v_roles
    from pg_policy p
   where p.polrelid = 'public.memberships'::regclass and p.polname = 'memberships_write' and p.polcmd = 'a';
  if v_controle is distinct from 'is_super_admin()' or v_roles is distinct from '{authenticated}' then
    raise exception 'acces_client_hors_de_l_equipe : la policy d''insertion d''un accès n''est plus celle qu''ACCES1 a posée (%, %) : relire la migration.',
      coalesce(v_controle, 'absente'), coalesce(v_roles, '-');
  end if;
end
$garde$;

-- ══ 1. La garde ══════════
create function public.garder_acces_hors_de_l_equipe()
 returns trigger
 language plpgsql
 security definer
 set search_path to 'public'
as $function$
begin
  -- Un accès qui ne change ni de compte ni de dossier passe : ses cases se jugent ailleurs (changer_droits_acces, ses gardes).
  if tg_op = 'UPDATE' and new.user_id = old.user_id and new.dossier_id = old.dossier_id then
    return null;
  end if;
  -- La restauration : le super-administrateur réinsère les accès d'un dossier tels qu'ils étaient, l'accès dormant d'un membre
  -- de l'équipe compris (23Q2Q2-Q1 : ses accès restent en base). Sa mise à jour, non.
  if tg_op = 'INSERT' and public.is_super_admin() then
    return null;
  end if;
  if exists (select 1 from public.cabinet_admins c where c.user_id = new.user_id)
     or exists (select 1 from public.super_admins s where s.user_id = new.user_id) then
    raise exception 'Ce compte ne peut pas recevoir d''accès client : il sert déjà à l''équipe d''un cabinet ou à l''administration de l''application.'
      using errcode = '23514';
  end if;
  return null;
end
$function$;

revoke execute on function public.garder_acces_hors_de_l_equipe() from public, anon, authenticated;

comment on function public.garder_acces_hors_de_l_equipe() is
  'ACCEQ (préparée 46) : un accès client ne s''ouvre pas au compte d''une équipe (cabinet_admins) ni d''un super-administrateur (super_admins) — à l''insertion, ni en changeant de compte ou de dossier —, pour tout auteur, sauf l''insertion du super-administrateur sous sa session (la restauration, l''accès dormant de 23Q2Q2-Q1 compris). 23514.';

create trigger memberships_hors_de_l_equipe
  after insert or update of user_id, dossier_id on public.memberships
  for each row execute function public.garder_acces_hors_de_l_equipe();

-- ══ 2. La garde de fin : ni anon ni authenticated n'exécutent la garde ══════════
do $fin$
begin
  if has_function_privilege('anon', 'public.garder_acces_hors_de_l_equipe()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_acces_hors_de_l_equipe()', 'execute') then
    raise exception 'acces_client_hors_de_l_equipe : un rôle de l''API exécute encore la garde : rien n''est appliqué.';
  end if;
end
$fin$;

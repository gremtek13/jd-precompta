-- LES POLICIES D'AVANT AUX SEULS COMPTES CONNECTÉS (préparée n° 58 ; décision du cabinet POLPUB-Q1 (A), le 19/12/2026 : « Oui, une
-- migration préparée, appliquée sur mon accord »). PRÉPARÉE le 19/12/2026, PAS APPLIQUÉE. Le retour :
-- supabase/preparees/retour/20261219120100_retour_policies_anciennes_aux_seuls_connectes.sql ; l'essai : le bloc PU de
-- supabase/essais/rls.sql (avant elle, une ligne « EN ATTENTE ») ; le test : src/lib/policiesAnciennesAuxSeulsConnectes.test.ts.
--
-- POURQUOI. Une policy sans clause `to` vise le rôle `public`, c'est-à-dire aussi `anon` : la règle du dépôt (CLAUDE.md, « Un
-- prédicat de policy ne doit JAMAIS pouvoir être vrai sans session ») veut toute porte `to authenticated`, sa ceinture. La
-- relecture du 19/12/2026 en a relevé trois (`controles_releves_bancaires_all`, `pieces_update`, `pieces_delete`) ; le
-- catalogue en compte CINQUANTE-TROIS, en production comme sur une copie de réplique à 327 (même empreinte, ci-dessous) :
-- toutes permissives, sur trente-cinq tables du schéma public et sur storage.objects, créées du 07/09/2026
-- (`multi_cabinet_rls`) au 18/09/2026 (`controles_releves_bancaires`), avant la règle. Aucune autre policy de public ni de
-- storage ne vise le rôle public. Leurs prédicats sont tous faux sans session (`admin_du_dossier`, `admin_du_cabinet`,
-- `est_chef_du_cabinet`, `is_super_admin`, ou une égalité à `auth.uid()`, nul pour l'anonyme) : l'anonyme n'obtenait rien
-- par elles. La migration ferme la porte au rôle, sans changer ce qu'elle juge.
--
-- CE QU'ELLE POSE : cinquante-trois `alter policy … to authenticated`. Un `alter policy` sans `using` ni `with check` garde les
-- deux expressions telles quelles (la documentation de PostgreSQL, ALTER POLICY) : la commande, la nature permissive et le
-- prédicat de chacune ne changent pas, la garde de fin le vérifie. Sa garde de tête pose d'abord, le temps de la transaction,
-- un délai d'attente de trois secondes par verrou (`lock_timeout`, elle dit pourquoi) : sous un verrou que l'on ne lui cède
-- pas, la migration échoue entière plutôt que de faire attendre l'application.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, colonne, fonction, déclencheur ni ligne ; aucun droit sur une table. Un compte
-- connecté (le cabinet, l'équipe, le client, le super-administrateur) lit et écrit exactement ce qu'il lisait et écrivait :
-- son rôle est `authenticated`, qu'une policy `to public` couvrait aussi. Le rôle du service, `postgres` et les fonctions
-- `security definer` (au propriétaire `postgres`) passent la RLS, comme hier ; les trois fonctions `security definer` du
-- stockage appartiennent au propriétaire de storage.objects, qui la passe aussi (aucune table de public ni de storage n'est en
-- FORCE ROW LEVEL SECURITY). La restrictive `deux_facteurs` de C7 (préparée n° 20), `to authenticated`, se combine avec elles
-- comme hier : elle restreint ce qu'une permissive ouvre à authenticated, et rien n'est ouvert à un autre rôle.
--
-- CE QU'ELLE SUPPOSE, que sa garde de tête vérifie : les policies de public et de storage qui visent le rôle public sont les
-- cinquante-trois de la liste, une à une (la table, le nom, la commande et l'empreinte de leurs deux expressions), chacune au
-- seul rôle public et permissive ; sinon rien n'est changé et le refus nomme l'écart. Déjà appliquée, elle se refuse.
--
-- CE QUE LE TEXTE RETIRE : rien. Des `alter policy` seulement : aucune instruction qui retire un objet, une ligne ou un
-- droit, ni barre oblique inverse ni retour chariot ; le mot anglais de la suppression n'y paraît que dans le nom de neuf
-- policies, comme `memberships_delete` dans le texte de `acces_ouverts_par_la_fonction_seule` (293), passé par l'outil.
-- L'outil l'applique ; s'il la retenait, le texte se colle tel quel, avec sa ligne d'historique. Les trois policies de
-- storage.objects se changent sous `postgres` par `supautils.policy_grants`, qui nomme storage.objects (relu en production
-- le 19/12/2026), comme `lectures_du_client_resserrees` (297) l'a fait de `pieces_storage_select`. Son retour rend
-- `to public` aux mêmes cinquante-trois, au mot près.
--
-- RISQUES : un chemin qui écrirait ou lirait ces tables sous le rôle `anon` ne verrait plus ces policies ; il n'en existe pas
-- (aucun écran sans session, les Edge Functions sous la clé du service ou la session de l'appelant), et leurs prédicats ne
-- lui rendaient rien. Les essais qui relisent les rôles de ces policies au catalogue acceptent les deux états : `rls.sql`
-- (blocs PU et SM) et les huit que nomme sa ligne de outils/preparees/tableau.json. Les retours des migrations d'avant qui
-- posent ou relisent au rôle public une policy de storage.objects (`stockage_sans_mise_a_jour`,
-- `logos_des_cabinets_sans_listage`, `piece_figee_dans_le_stockage`) ne se jouent qu'après le retour de celle-ci, à
-- rebours : joué avant, celui de `logos_des_cabinets_sans_listage` rendrait au rôle public une lecture hors de la liste, et
-- la garde de tête du retour de celle-ci refuserait alors de rien rendre.
--
-- L'ORDRE DE MISE EN PRODUCTION : n'importe quand, seule à 327 ou avant comme après les autres préparées (elle ne crée rien,
-- C7 comprise), puis `supabase/essais/rls.sql` et les essais nommés rejoués, puis les trois contrôles de l'export — le
-- socle se régénère (ses dix-sept policies de cette liste, que `multi_cabinet_rls` crée, s'y rendent `to authenticated`).
-- VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_attendues constant text[] := array[
    'public.agent_conversations|agent_conversations_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.cabinet_admins|cabinet_admins_delete|d|b82ebe247f2e349e63063d8812a031a1',
    'public.cabinet_admins|cabinet_admins_select|r|5788870c49e5902578ee7a271c2bdc5d',
    'public.cabinet_admins|cabinet_admins_update|w|9acdca00a24f58be5c38b44f950e3978',
    'public.cabinets|cabinets_select|r|480330b6c93e72c70d1b64c738e70184',
    'public.cabinets|cabinets_update|w|c05cfc2f6d762294c16eb87de0c9cde5',
    'public.categories|categories_delete|d|0ffb0b5a712696c19553e5a605bbfbed',
    'public.categories|categories_update|w|aab3a964fe9705881998cab8b6547c01',
    'public.categories|categories_write|a|73a4e4dd48a75bf1f04728a7dd835d60',
    'public.comptes_courants_associes|cca_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.controles_releves_bancaires|controles_releves_bancaires_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.cotisations_declarees|cotisations_declarees_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.declarations_tva|declarations_tva_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.documents_divers|documents_divers_admins_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.dossier_assignations|dossier_assignations_all|*|1f1d1ddcdda35674f2952b1b9a478934',
    'public.dossiers|dossiers_delete|d|b82ebe247f2e349e63063d8812a031a1',
    'public.dossiers|dossiers_select|r|56300d073877492dadad53dc8bb10f15',
    'public.dossiers|dossiers_update|w|ca50fbf223edd468c2fc033a5a872291',
    'public.dossiers|dossiers_write|a|1227cfb44ad600077c873b1b60b5149d',
    'public.ecritures_brouillon|ecritures_brouillon_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.emails_envoyes|emails_envoyes_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.emprunts|emprunts_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.facture_lignes|facture_lignes_all|*|3b9673f8c4a90072a7110425d82862a6',
    'public.facture_superpdp_events|facture_superpdp_events_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.immobilisations|immobilisations_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.informations_dossier|informations_dossier_admins_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.lignes_bancaires|lignes_bancaires_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.memberships|memberships_delete|d|94d5e731df0bbf7636d000787724cb1c',
    'public.memberships|memberships_select|r|3473862c56a46e5ba22fd5e53d62e606',
    'public.mouvements_cca|mouvements_cca_all|*|6c41b3fbf145b412646a8ccacc358a4b',
    'public.natures_immobilisation|natures_immobilisation_delete|d|0ffb0b5a712696c19553e5a605bbfbed',
    'public.natures_immobilisation|natures_immobilisation_update|w|aab3a964fe9705881998cab8b6547c01',
    'public.natures_immobilisation|natures_immobilisation_write|a|73a4e4dd48a75bf1f04728a7dd835d60',
    'public.packs|packs_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.piece_commentaires|piece_commentaires_delete|d|94d5e731df0bbf7636d000787724cb1c',
    'public.piece_textes_ocr|piece_textes_ocr_delete|d|94d5e731df0bbf7636d000787724cb1c',
    'public.pieces|pieces_delete|d|94d5e731df0bbf7636d000787724cb1c',
    'public.pieces|pieces_update|w|dab4527be7f26f1bc09e03a3d6182f09',
    'public.previsionnels_bancaires|previsionnels_bancaires_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.references_annuelles|references_annuelles_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.references_postes_annuels|references_postes_annuels_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.regles_bancaires_ignorees|regles_bancaires_ignorees_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.sous_dossiers|sous_dossiers_delete|d|94d5e731df0bbf7636d000787724cb1c',
    'public.sous_dossiers|sous_dossiers_insert|a|993267dc4ac6bab00454133bfa2c7247',
    'public.sous_dossiers|sous_dossiers_update|w|dab4527be7f26f1bc09e03a3d6182f09',
    'public.supplements|supplements_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'public.tiers_categories_cabinet|tiers_categories_cabinet_all|*|cd76a3d76d259c2a43dd5bb80a37bc71',
    'public.tiers_categories|tiers_categories_update|w|dab4527be7f26f1bc09e03a3d6182f09',
    'public.tiers_categories|tiers_categories_write|a|993267dc4ac6bab00454133bfa2c7247',
    'public.vehicules|vehicules_all|*|dab4527be7f26f1bc09e03a3d6182f09',
    'storage.objects|cabinet_logos_ecriture_chef|a|86f2d39fcba934554928a3f7d28675bb',
    'storage.objects|cabinet_logos_suppression_chef|d|f459c6d43208896dff3444593ae4b9a0',
    'storage.objects|pieces_storage_insert|a|98b9850c7bf61b49907cadd17e3e9b34'
  ];
  v_publiques text[];
  v_connectees integer;
  v_en_plus text;
  v_absentes text;
begin
  -- LE DÉLAI D'ATTENTE D'UN VERROU, POSÉ EN PREMIER (19/12/2026). Chaque `alter policy` prend un verrou exclusif (ACCESS
  -- EXCLUSIVE) sur sa table et le garde jusqu'à la fin de la transaction : trente-six relations, les trente-cinq tables de
  -- public et storage.objects, dans l'ordre de la liste. Mesuré sur une copie de réplique : 45 ms en tout. Mais si une
  -- transaction tient l'une de ces tables (un essai, une lecture longue), la migration attend en gardant les verrous déjà
  -- pris, et chaque requête de l'application sur ces tables attend derrière elle jusqu'à son propre délai : PostgREST
  -- l'abandonne à 8 s (« canceling statement due to lock timeout » ; joué sur la copie, une transaction tenant `vehicules`).
  -- Trois secondes au plus par verrou attendu, le temps de la transaction (`true`) : au-delà, la migration échoue entière,
  -- rien n'est changé, les requêtes qui attendaient passent, et elle se rejoue à un moment calme.
  perform set_config('lock_timeout', '3s', true);
  -- La forme d'une ligne : « schéma.table|policy|commande|md5(using|with check) », l'expression absente écrite « - ».
  select coalesce(array_agg(l.forme order by l.forme collate "C"), '{}') into v_publiques
    from (select n.nspname || '.' || c.relname || '|' || p.polname || '|' || p.polcmd::text || '|'
                 || md5(coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || '|' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-')) as forme
            from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
           where n.nspname in ('public', 'storage') and 0::oid = any (p.polroles)) l;
  select count(*) into v_connectees
    from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'storage') and p.polpermissive and p.polroles = array[to_regrole('authenticated')]::oid[]
     and n.nspname || '.' || c.relname || '|' || p.polname || '|' || p.polcmd::text || '|'
         || md5(coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || '|' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-'))
         = any (v_attendues);
  if cardinality(v_publiques) = 0 and v_connectees = cardinality(v_attendues) then
    raise exception 'La migration policies_anciennes_aux_seuls_connectes est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  select string_agg(x, ', ' order by x collate "C") into v_en_plus from unnest(v_publiques) x where x <> all (v_attendues);
  select string_agg(x, ', ' order by x collate "C") into v_absentes from unnest(v_attendues) x where x <> all (v_publiques);
  if v_en_plus is not null or v_absentes is not null then
    raise exception 'Les policies qui visent le rôle public ne sont plus celles que cette migration passe aux comptes connectés (en plus : % ; absentes ou changées : %) : rien n''est changé, la relire avant de l''appliquer.',
      coalesce(v_en_plus, 'aucune'), coalesce(v_absentes, 'aucune');
  end if;
  if exists (select 1 from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
              where n.nspname in ('public', 'storage') and 0::oid = any (p.polroles)
                and (p.polroles <> array[0]::oid[] or not p.polpermissive)) then
    raise exception 'Une policy de la liste vise un autre rôle que public, ou n''est pas permissive : rien n''est changé, la relire avant d''appliquer cette migration.';
  end if;
  -- Les identifiants des cinquante-trois, que la garde de fin relit (un `alter policy` garde l'identifiant de la policy), le
  -- temps de la transaction.
  perform set_config('jd.policies_anciennes',
    (select string_agg(p.oid::text, ',' order by p.oid)
       from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'storage') and 0::oid = any (p.polroles)), true);
end
$garde$;

-- ══ 1. Les cinquante-trois, aux seuls comptes connectés (le prédicat de chacune inchangé) ══════════
alter policy agent_conversations_all on public.agent_conversations to authenticated;
alter policy cabinet_admins_delete on public.cabinet_admins to authenticated;
alter policy cabinet_admins_select on public.cabinet_admins to authenticated;
alter policy cabinet_admins_update on public.cabinet_admins to authenticated;
alter policy cabinets_select on public.cabinets to authenticated;
alter policy cabinets_update on public.cabinets to authenticated;
alter policy categories_delete on public.categories to authenticated;
alter policy categories_update on public.categories to authenticated;
alter policy categories_write on public.categories to authenticated;
alter policy cca_all on public.comptes_courants_associes to authenticated;
alter policy controles_releves_bancaires_all on public.controles_releves_bancaires to authenticated;
alter policy cotisations_declarees_all on public.cotisations_declarees to authenticated;
alter policy declarations_tva_all on public.declarations_tva to authenticated;
alter policy documents_divers_admins_all on public.documents_divers to authenticated;
alter policy dossier_assignations_all on public.dossier_assignations to authenticated;
alter policy dossiers_delete on public.dossiers to authenticated;
alter policy dossiers_select on public.dossiers to authenticated;
alter policy dossiers_update on public.dossiers to authenticated;
alter policy dossiers_write on public.dossiers to authenticated;
alter policy ecritures_brouillon_all on public.ecritures_brouillon to authenticated;
alter policy emails_envoyes_all on public.emails_envoyes to authenticated;
alter policy emprunts_all on public.emprunts to authenticated;
alter policy facture_lignes_all on public.facture_lignes to authenticated;
alter policy facture_superpdp_events_all on public.facture_superpdp_events to authenticated;
alter policy immobilisations_all on public.immobilisations to authenticated;
alter policy informations_dossier_admins_all on public.informations_dossier to authenticated;
alter policy lignes_bancaires_all on public.lignes_bancaires to authenticated;
alter policy memberships_delete on public.memberships to authenticated;
alter policy memberships_select on public.memberships to authenticated;
alter policy mouvements_cca_all on public.mouvements_cca to authenticated;
alter policy natures_immobilisation_delete on public.natures_immobilisation to authenticated;
alter policy natures_immobilisation_update on public.natures_immobilisation to authenticated;
alter policy natures_immobilisation_write on public.natures_immobilisation to authenticated;
alter policy packs_all on public.packs to authenticated;
alter policy piece_commentaires_delete on public.piece_commentaires to authenticated;
alter policy piece_textes_ocr_delete on public.piece_textes_ocr to authenticated;
alter policy pieces_delete on public.pieces to authenticated;
alter policy pieces_update on public.pieces to authenticated;
alter policy previsionnels_bancaires_all on public.previsionnels_bancaires to authenticated;
alter policy references_annuelles_all on public.references_annuelles to authenticated;
alter policy references_postes_annuels_all on public.references_postes_annuels to authenticated;
alter policy regles_bancaires_ignorees_all on public.regles_bancaires_ignorees to authenticated;
alter policy sous_dossiers_delete on public.sous_dossiers to authenticated;
alter policy sous_dossiers_insert on public.sous_dossiers to authenticated;
alter policy sous_dossiers_update on public.sous_dossiers to authenticated;
alter policy supplements_all on public.supplements to authenticated;
alter policy tiers_categories_cabinet_all on public.tiers_categories_cabinet to authenticated;
alter policy tiers_categories_update on public.tiers_categories to authenticated;
alter policy tiers_categories_write on public.tiers_categories to authenticated;
alter policy vehicules_all on public.vehicules to authenticated;
alter policy cabinet_logos_ecriture_chef on storage.objects to authenticated;
alter policy cabinet_logos_suppression_chef on storage.objects to authenticated;
alter policy pieces_storage_insert on storage.objects to authenticated;

-- ══ 2. La garde de fin ══════════
do $fin$
declare
  v_identifiants oid[] := string_to_array(nullif(current_setting('jd.policies_anciennes', true), ''), ',')::oid[];
  v_nombre integer;
  v_empreinte text;
begin
  if exists (select 1 from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
              where n.nspname in ('public', 'storage') and 0::oid = any (p.polroles)) then
    raise exception 'Garde de fin : une policy de public ou de storage vise encore le rôle public.';
  end if;
  -- Les mêmes cinquante-trois (leurs identifiants), à authenticated seul et permissives, sous la forme que la garde de tête a
  -- lue : l'empreinte de ses cinquante-trois lignes, dans l'ordre « C », jointes d'un saut de ligne.
  select count(*), md5(string_agg(l.forme, chr(10) order by l.forme collate "C")) into v_nombre, v_empreinte
    from (select n.nspname || '.' || c.relname || '|' || p.polname || '|' || p.polcmd::text || '|'
                 || md5(coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || '|' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-')) as forme
            from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
           where p.oid = any (coalesce(v_identifiants, '{}')) and p.polpermissive
             and p.polroles = array[to_regrole('authenticated')]::oid[]) l;
  if v_nombre <> 53 or v_empreinte is distinct from '46022df49c29495476c0621916c5bb4f' then
    raise exception 'Garde de fin : les cinquante-trois policies ne visent pas authenticated seul sous leur prédicat d''hier (% relues, empreinte %).',
      v_nombre, coalesce(v_empreinte, 'aucune');
  end if;
end
$fin$;

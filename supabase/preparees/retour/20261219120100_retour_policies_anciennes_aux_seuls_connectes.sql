-- RETOUR DE `policies_anciennes_aux_seuls_connectes` (la n° 58, en production depuis le 19/12/2026 par l'outil, 328 :
-- supabase/schema/20261219134926_policies_anciennes_aux_seuls_connectes.sql) : les mêmes
-- cinquante-trois policies rendues au rôle public, au mot près — le prédicat de chacune, que la migration n'a pas touché, reste
-- le sien. Un ÉLARGISSEMENT au rôle `anon` (sans effet pour lui tant que ces prédicats restent faux sans session) : À ACCORDER
-- PAR LE CABINET ; le texte ne retire rien (des `alter policy`, ni suppression ni barre oblique inverse ni retour chariot) :
-- l'outil l'applique, sur cet accord. Rien n'est effacé : aucune ligne, aucune colonne, aucune table. À jouer AVANT le retour de
-- toute migration d'avant qui pose ou relit au rôle public une policy de storage.objects (`stockage_sans_mise_a_jour`,
-- `logos_des_cabinets_sans_listage`, `piece_figee_dans_le_stockage`), à rebours.
-- Sa garde refuse de jouer si les cinquante-trois ne sont pas dans l'état que la migration a posé, ou si une policy de public
-- ou de storage vise le rôle public.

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
  v_publiques integer;
  v_connectees integer;
  v_hier integer;
begin
  -- Le délai d'attente d'un verrou, posé en premier, comme dans la migration (sa garde de tête dit pourquoi : trente-six
  -- relations sous verrou exclusif jusqu'à la fin de la transaction, des requêtes de l'application que PostgREST abandonne à
  -- 8 s derrière elles) : au-delà de trois secondes par verrou attendu, le retour échoue entier et rien n'est rendu.
  perform set_config('lock_timeout', '3s', true);
  select count(*) into v_publiques
    from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'storage') and 0::oid = any (p.polroles);
  select count(*) filter (where p.polroles = array[to_regrole('authenticated')]::oid[]),
         count(*) filter (where p.polroles = array[0]::oid[])
    into v_connectees, v_hier
    from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'storage') and p.polpermissive
     and n.nspname || '.' || c.relname || '|' || p.polname || '|' || p.polcmd::text || '|'
         || md5(coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || '|' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-'))
         = any (v_attendues);
  if v_hier = cardinality(v_attendues) and v_publiques = cardinality(v_attendues) then
    raise exception 'La migration policies_anciennes_aux_seuls_connectes n''est pas en base : rien n''est rendu.';
  end if;
  if v_connectees <> cardinality(v_attendues) or v_publiques <> 0 then
    raise exception 'Les cinquante-trois policies ne sont pas dans l''état que pose policies_anciennes_aux_seuls_connectes (% à authenticated seul sous leur prédicat, % policies de public ou de storage au rôle public) : rien n''est rendu.',
      v_connectees, v_publiques;
  end if;
  perform set_config('jd.policies_anciennes',
    (select string_agg(p.oid::text, ',' order by p.oid)
       from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
      where n.nspname in ('public', 'storage') and p.polpermissive and p.polroles = array[to_regrole('authenticated')]::oid[]
        and n.nspname || '.' || c.relname || '|' || p.polname || '|' || p.polcmd::text || '|'
            || md5(coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || '|' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-'))
            = any (v_attendues)), true);
end
$garde$;

alter policy agent_conversations_all on public.agent_conversations to public;
alter policy cabinet_admins_delete on public.cabinet_admins to public;
alter policy cabinet_admins_select on public.cabinet_admins to public;
alter policy cabinet_admins_update on public.cabinet_admins to public;
alter policy cabinets_select on public.cabinets to public;
alter policy cabinets_update on public.cabinets to public;
alter policy categories_delete on public.categories to public;
alter policy categories_update on public.categories to public;
alter policy categories_write on public.categories to public;
alter policy cca_all on public.comptes_courants_associes to public;
alter policy controles_releves_bancaires_all on public.controles_releves_bancaires to public;
alter policy cotisations_declarees_all on public.cotisations_declarees to public;
alter policy declarations_tva_all on public.declarations_tva to public;
alter policy documents_divers_admins_all on public.documents_divers to public;
alter policy dossier_assignations_all on public.dossier_assignations to public;
alter policy dossiers_delete on public.dossiers to public;
alter policy dossiers_select on public.dossiers to public;
alter policy dossiers_update on public.dossiers to public;
alter policy dossiers_write on public.dossiers to public;
alter policy ecritures_brouillon_all on public.ecritures_brouillon to public;
alter policy emails_envoyes_all on public.emails_envoyes to public;
alter policy emprunts_all on public.emprunts to public;
alter policy facture_lignes_all on public.facture_lignes to public;
alter policy facture_superpdp_events_all on public.facture_superpdp_events to public;
alter policy immobilisations_all on public.immobilisations to public;
alter policy informations_dossier_admins_all on public.informations_dossier to public;
alter policy lignes_bancaires_all on public.lignes_bancaires to public;
alter policy memberships_delete on public.memberships to public;
alter policy memberships_select on public.memberships to public;
alter policy mouvements_cca_all on public.mouvements_cca to public;
alter policy natures_immobilisation_delete on public.natures_immobilisation to public;
alter policy natures_immobilisation_update on public.natures_immobilisation to public;
alter policy natures_immobilisation_write on public.natures_immobilisation to public;
alter policy packs_all on public.packs to public;
alter policy piece_commentaires_delete on public.piece_commentaires to public;
alter policy piece_textes_ocr_delete on public.piece_textes_ocr to public;
alter policy pieces_delete on public.pieces to public;
alter policy pieces_update on public.pieces to public;
alter policy previsionnels_bancaires_all on public.previsionnels_bancaires to public;
alter policy references_annuelles_all on public.references_annuelles to public;
alter policy references_postes_annuels_all on public.references_postes_annuels to public;
alter policy regles_bancaires_ignorees_all on public.regles_bancaires_ignorees to public;
alter policy sous_dossiers_delete on public.sous_dossiers to public;
alter policy sous_dossiers_insert on public.sous_dossiers to public;
alter policy sous_dossiers_update on public.sous_dossiers to public;
alter policy supplements_all on public.supplements to public;
alter policy tiers_categories_cabinet_all on public.tiers_categories_cabinet to public;
alter policy tiers_categories_update on public.tiers_categories to public;
alter policy tiers_categories_write on public.tiers_categories to public;
alter policy vehicules_all on public.vehicules to public;
alter policy cabinet_logos_ecriture_chef on storage.objects to public;
alter policy cabinet_logos_suppression_chef on storage.objects to public;
alter policy pieces_storage_insert on storage.objects to public;

do $fin$
declare
  v_identifiants oid[] := string_to_array(nullif(current_setting('jd.policies_anciennes', true), ''), ',')::oid[];
  v_nombre integer;
  v_empreinte text;
  v_publiques integer;
begin
  select count(*) into v_publiques
    from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
   where n.nspname in ('public', 'storage') and 0::oid = any (p.polroles);
  select count(*), md5(string_agg(l.forme, chr(10) order by l.forme collate "C")) into v_nombre, v_empreinte
    from (select n.nspname || '.' || c.relname || '|' || p.polname || '|' || p.polcmd::text || '|'
                 || md5(coalesce(pg_get_expr(p.polqual, p.polrelid), '-') || '|' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-')) as forme
            from pg_policy p join pg_class c on c.oid = p.polrelid join pg_namespace n on n.oid = c.relnamespace
           where p.oid = any (coalesce(v_identifiants, '{}')) and p.polpermissive and p.polroles = array[0]::oid[]) l;
  if v_nombre <> 53 or v_publiques <> 53 or v_empreinte is distinct from '46022df49c29495476c0621916c5bb4f' then
    raise exception 'Garde de fin du retour : les cinquante-trois policies ne sont pas revenues au rôle public seul sous leur prédicat (% relues, % au rôle public, empreinte %).',
      v_nombre, v_publiques, coalesce(v_empreinte, 'aucune');
  end if;
end
$fin$;

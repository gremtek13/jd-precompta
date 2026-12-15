-- LE RETOUR DE LA MIGRATION n° 48, `acces_client_retires_a_l_entree_dans_l_equipe`
-- (supabase/schema/20261214160000_acces_client_retires_a_l_entree_dans_l_equipe.sql, collée par le cabinet le 15/12/2026, en
-- production depuis, 324 ; ACCEQ-Q1 (A)) : retire le déclencheur `cabinet_admins_acces_client_retires` et sa fonction
-- `retirer_les_acces_client_de_l_equipe()`. L'entrée dans l'équipe ne retire plus rien : le compte qui y entre garde ses accès
-- client (23Q2Q2-Q1), et la n° 46, intacte, refuse toujours d'en ouvrir de nouveaux. Aucune donnée n'est touchée : les accès
-- retirés par la migration ne reviennent pas (la trace et les adresses de l'onglet Accès les gardent ; le cabinet les rouvre de
-- l'onglet Accès, ou une restauration les remet). Elle retire des objets (`drop`) : À COLLER, sur l'accord du cabinet. AVANT de
-- la coller : rebaisser la constante de `create-team-member` (`ACCES_RETIRES_A_L_ENTREE_EN_BASE`) et redéployer la fonction, puis
-- rebaisser le drapeau de l'application (`ACCES_RETIRES_A_L_ENTREE_PREVU`, src/lib/accesRetiresALEntreeDansLEquipe.ts) et publier
-- l'écran — sinon l'une et l'autre diraient un retrait que la base ne fait plus ; le fichier de la migration quitte alors
-- supabase/schema/. Elle ne se joue pas sur un corps que la 48 n'a pas posé : la garde de tête le refuse.

-- ══ 0. La garde de tête : la migration est en base, au corps qu'elle a posé ══════════
do $garde$
declare
  v_empreinte text;
begin
  select md5(replace(p.prosrc, chr(13), '')) into v_empreinte
    from pg_proc p where p.oid = to_regprocedure('public.retirer_les_acces_client_de_l_equipe()');
  if v_empreinte is null
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.cabinet_admins'::regclass
                      and t.tgname = 'cabinet_admins_acces_client_retires') then
    raise exception 'Le retour d''acces_client_retires_a_l_entree_dans_l_equipe ne trouve pas ce qu''elle a posé : rien n''est retiré.';
  end if;
  if v_empreinte <> 'fb3d8a04dd53ec12370242ecfe6cae21' then
    raise exception 'Le retour d''acces_client_retires_a_l_entree_dans_l_equipe : la fonction du retrait a changé depuis la migration (md5 %) : relire le retour.',
      v_empreinte;
  end if;
end
$garde$;

drop trigger cabinet_admins_acces_client_retires on public.cabinet_admins;
drop function public.retirer_les_acces_client_de_l_equipe();

-- ══ 1. La garde de fin ══════════
do $fin$
begin
  if to_regprocedure('public.retirer_les_acces_client_de_l_equipe()') is not null
     or exists (select 1 from pg_trigger t where t.tgrelid = 'public.cabinet_admins'::regclass
                  and t.tgname = 'cabinet_admins_acces_client_retires') then
    raise exception 'Le retour d''acces_client_retires_a_l_entree_dans_l_equipe n''a pas tout retiré : rien n''est retiré.';
  end if;
end
$fin$;

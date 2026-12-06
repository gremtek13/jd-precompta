-- LE RETOUR DE `case_dossier_de_l_acces` (étape B6a ; supabase/schema/20261205180000, 296) : la base d'avant — celle que
-- `trois_cases_de_l_acces` (B1) laisse, la contrainte de la trace telle que P1T-Q2 l'a étendue —, au caractère près des corps
-- et des commentaires qu'elle avait.
-- DESTRUCTIF (la case « Dossier », le déposant d'un document, la forme à neuf, la garde, le prédicat et le doublon retirés) :
-- il se COLLE dans l'éditeur SQL, dans une transaction, sur l'accord explicite du cabinet, et seulement après B6c défait.
-- Il se refuse quand il détruirait ce que la base sait : un accès sans « Dossier » (un choix du cabinet, un salarié), une
-- ligne de la trace qui raconte la case (la contrainte d'avant la refuserait, et la trace ne se réécrit pas), un document
-- dont le déposant est connu ; ou quand une policy ou une fonction d'une étape d'après (B6c) lit ce qu'il retire. Il ne se
-- joue donc qu'avant tout usage de la case et du déposant : juste après le collage, si quelque chose ne va pas. Sa garde
-- vérifie aussi que les fonctions qu'il remplace sont celles que la migration a posées.
do $garde$
declare
  v_attendue record;
  v_empreinte text;
begin
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.memberships'::regclass and a.attname = 'droit_dossier' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.documents_divers'::regclass and a.attname = 'deposant' and not a.attisdropped)
     or to_regprocedure('public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean)') is null
     or to_regprocedure('public.lit_le_dossier(uuid)') is null
     or to_regprocedure('public.doublon_au_depot(uuid, text, text)') is null
     or to_regprocedure('public.garder_droit_dossier()') is null then
    raise exception 'La migration case_dossier_de_l_acces n''est pas en base (ou ce retour est déjà fait) : rien à défaire.';
  end if;
  if exists (select 1 from public.memberships m where not m.droit_dossier) then
    raise exception 'Un accès ne porte pas la case « Dossier » : c''est un choix du cabinet (un salarié), que le retour effacerait. Rien n''est défait.';
  end if;
  if exists (select 1 from public.trace_des_droits t where t.droit = 'dossier') then
    raise exception 'La trace des droits raconte la case « Dossier » : la contrainte d''avant la refuserait, et la trace ne se réécrit pas. Rien n''est défait.';
  end if;
  if exists (select 1 from public.documents_divers d where d.deposant is not null) then
    raise exception 'Un document porte son déposant : le retirer perdrait qui l''a déposé. Rien n''est défait.';
  end if;
  -- Une fonction lit ce que le retour retire si elle nomme la colonne, le prédicat, le doublon ou le déposant, ou si elle
  -- porte le mot « dossier » ET appelle client_du_dossier ou droits_sur_le_dossier ; les policies, de tous les schémas.
  -- Les noms se cherchent par `strpos`, jamais par `like` : son `_` vaut tout caractère, et « qui lit le dossier », dans un
  -- commentaire de missions_du_client, passait pour `lit_le_dossier`.
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname not in ('client_du_dossier', 'droits_sur_le_dossier', 'changer_droits_acces', 'tracer_les_droits',
                                    'garder_droit_dossier', 'lit_le_dossier', 'doublon_au_depot')
              and (strpos(p.prosrc, 'droit_dossier') > 0 or strpos(p.prosrc, 'lit_le_dossier') > 0
                   or strpos(p.prosrc, 'doublon_au_depot') > 0 or strpos(p.prosrc, 'deposant') > 0
                   or (p.prosrc ~ '''dossier''' and p.prosrc ~ '(client_du_dossier|droits_sur_le_dossier)')))
     or exists (select 1 from pg_policies p
                 where coalesce(p.qual, '') || ' ' || coalesce(p.with_check, '') ~ '(lit_le_dossier|droit_dossier|deposant|''dossier'')') then
    raise exception 'Une fonction ou une policy d''une étape d''après (B6c) lit ce que ce retour retire : défaire d''abord cette étape. Rien n''est défait.';
  end if;
  for v_attendue in select * from (values
      ('public.client_du_dossier(uuid,text)', '7f8ce87cbead9e001d58ff19a2466506'),
      ('public.droits_sur_le_dossier(uuid)', 'ab463dd49020847256a34ff6f2c484c1'),
      ('public.changer_droits_acces(uuid,boolean,boolean,boolean,boolean,boolean,boolean,boolean)', '2785d485cc39befe451de03381f31c46'),
      ('public.changer_droits_acces(uuid,boolean,boolean,boolean,boolean)', 'ccd3c999a50d0f477a984ca02b119fba'),
      ('public.changer_droits_acces(uuid,boolean,boolean,boolean)', 'ca42f80861fe3acb6758de16eac2bd77'),
      ('public.changer_droits_acces(uuid,boolean,boolean)', 'fe055308d89684d8907d926714ed34c6'),
      ('public.tracer_les_droits()', '4c575eefcc82628ed5f5bdd501fa4a10')
    ) as t(signature, empreinte) loop
    select md5(replace(p.prosrc, chr(13), '')) into v_empreinte from pg_proc p where p.oid = to_regprocedure(v_attendue.signature);
    if v_empreinte is distinct from v_attendue.empreinte then
      raise exception 'La fonction % n''est plus celle que case_dossier_de_l_acces a posée : relire la base avant de la défaire. Rien n''est défait.', v_attendue.signature;
    end if;
  end loop;
end
$garde$;

-- La garde de la case et son déclencheur, avant que la colonne ne parte (le déclencheur la nomme).
drop trigger memberships_droit_dossier on public.memberships;
drop function public.garder_droit_dossier();

-- La trace de B1, avant que la colonne ne parte : son déclencheur la nomme ; puis sa contrainte, telle que P1T-Q2 l'a laissée.
create or replace function public.tracer_les_droits() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_auteur uuid := auth.uid();
  v_droits constant text[] := array['ventes', 'banque', 'caisse', 'comptes', 'achats', 'frais', 'documents'];
  v_avant boolean[];
  v_apres boolean[];
  i integer;
begin
  -- La restauration : le super-administrateur réinsère un accès tel qu'il a été, puis sa trace. Sa mise à jour et son
  -- retrait d'un accès, si.
  if tg_op = 'INSERT' and public.is_super_admin() then
    return null;
  end if;
  -- Le retrait d'un accès par la suppression de son dossier : le dossier n'est déjà plus là, sa trace part avec lui.
  if tg_op = 'DELETE' and not exists (select 1 from public.dossiers d where d.id = old.dossier_id) then
    return null;
  end if;
  if tg_op <> 'INSERT' then
    v_avant := array[old.droit_ventes, old.droit_banque, old.droit_caisse, old.droit_comptes,
      old.droit_achats, old.droit_frais, old.droit_documents];
  end if;
  if tg_op <> 'DELETE' then
    v_apres := array[new.droit_ventes, new.droit_banque, new.droit_caisse, new.droit_comptes,
      new.droit_achats, new.droit_frais, new.droit_documents];
  end if;
  if tg_op = 'UPDATE' and new.id = old.id and new.dossier_id = old.dossier_id and new.user_id = old.user_id then
    -- Le même accès : une ligne par case qui change.
    perform set_config('jd.trace_des_droits', new.id::text, true);
    for i in 1 .. 7 loop
      if v_avant[i] is distinct from v_apres[i] then
        insert into public.trace_des_droits (dossier_id, acces_id, client_id, droit, coche, geste, auteur_id)
        values (new.dossier_id, new.id, new.user_id, v_droits[i], v_apres[i], 'changement', v_auteur);
      end if;
    end loop;
  else
    -- Un accès qui part (retiré, ou emporté vers un autre dossier ou un autre compte) : ses cases cochées, en « retrait ».
    if tg_op <> 'INSERT' then
      perform set_config('jd.trace_des_droits', old.id::text, true);
      for i in 1 .. 7 loop
        if v_avant[i] then
          insert into public.trace_des_droits (dossier_id, acces_id, client_id, droit, coche, geste, auteur_id)
          values (old.dossier_id, old.id, old.user_id, v_droits[i], false, 'retrait', v_auteur);
        end if;
      end loop;
    end if;
    -- Un accès qui arrive (inséré, ou emporté depuis un autre dossier ou un autre compte) : ses cases cochées, en « creation ».
    if tg_op <> 'DELETE' then
      perform set_config('jd.trace_des_droits', new.id::text, true);
      for i in 1 .. 7 loop
        if v_apres[i] then
          insert into public.trace_des_droits (dossier_id, acces_id, client_id, droit, coche, geste, auteur_id)
          values (new.dossier_id, new.id, new.user_id, v_droits[i], true, 'creation', v_auteur);
        end if;
      end loop;
    end if;
  end if;
  perform set_config('jd.trace_des_droits', '', true);
  return null;
end
$$;

create or replace trigger memberships_trace_des_droits
  after insert or update of droit_ventes, droit_banque, droit_caisse, droit_comptes,
    droit_achats, droit_frais, droit_documents,
    dossier_id, user_id, id or delete on public.memberships
  for each row execute function public.tracer_les_droits();

alter table public.trace_des_droits drop constraint trace_des_droits_droit;
alter table public.trace_des_droits add constraint trace_des_droits_droit
  check (droit = any (array['ventes', 'banque', 'caisse', 'comptes', 'achats', 'frais', 'documents', 'acces']));

comment on table public.trace_des_droits is
  'La trace des droits « Ventes », « Banque », « Caisse », « Comptes », « Achats », « Notes de frais » et « Documents » des accès client d''un dossier : qui a coché ou décoché quelle case, et quand (étape P1-trace). Écrite par le déclencheur tracer_les_droits seul, réinsérée par la restauration du super-administrateur ; ne se modifie ni ne se supprime hors de la cascade de son dossier. Lue par le cabinet du dossier ; le client n''en voit rien.';

-- Les droits de l'appelant, tels que B1 les laisse.
create or replace function public.client_du_dossier(p_dossier_id uuid, p_droit text) returns boolean
  language sql
  stable
  security definer
  set search_path = public
as $$
  select exists (
    select 1
    from public.memberships m
    where m.dossier_id = p_dossier_id
      and m.user_id = auth.uid()
      and case p_droit
            when 'membre' then true
            when 'ventes' then m.droit_ventes
            when 'banque' then m.droit_banque
            when 'caisse' then m.droit_caisse
            when 'comptes' then m.droit_comptes
            when 'achats' then m.droit_achats
            when 'frais' then m.droit_frais
            when 'documents' then m.droit_documents
            else false
          end
  )
$$;

comment on function public.client_du_dossier(uuid, text) is
  'Vrai si l''appelant a un accès à ce dossier qui porte ce droit (« ventes », « banque », « caisse », « comptes », « achats », « frais », « documents », ou « membre » pour un accès quelconque) ; tout autre mot rend faux. Ne lit que memberships.';

create or replace function public.droits_sur_le_dossier(p_dossier_id uuid) returns jsonb
  language sql
  stable
  security definer
  set search_path = public
as $$
  select jsonb_build_object(
    'cabinet', public.admin_du_dossier(p_dossier_id),
    'membre', public.client_du_dossier(p_dossier_id, 'membre'),
    'ventes', public.gere_les_ventes(p_dossier_id),
    'banque', public.gere_la_banque(p_dossier_id),
    'caisse', public.gere_la_caisse(p_dossier_id),
    'comptes', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'comptes'),
    'achats', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'achats'),
    'frais', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'frais'),
    'documents', public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'documents')
  )
$$;

comment on function public.droits_sur_le_dossier(uuid) is
  'Les droits de l''appelant sur ce dossier : {cabinet, membre, ventes, banque, caisse, comptes, achats, frais, documents}. N''écrit rien.';

-- La forme à huit retrouve son corps de B1 ; les formes à cinq, quatre et trois l'appellent de nouveau ; la forme à neuf part.
create or replace function public.changer_droits_acces(p_membership_id uuid, p_ventes boolean, p_banque boolean, p_caisse boolean,
  p_comptes boolean, p_achats boolean, p_frais boolean, p_documents boolean)
  returns public.memberships
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_dossier uuid;
  v_acces public.memberships;
begin
  select m.dossier_id into v_dossier from public.memberships m where m.id = p_membership_id;
  if v_dossier is null or not public.admin_du_dossier(v_dossier) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  if p_ventes is null and p_banque is null and p_caisse is null and p_comptes is null
     and p_achats is null and p_frais is null and p_documents is null then
    raise exception 'Aucun droit à changer : précise « Ventes », « Banque », « Caisse », « Comptes », « Achats », « Notes de frais » ou « Documents ».' using errcode = '22023';
  end if;
  update public.memberships m
     set droit_ventes = coalesce(p_ventes, m.droit_ventes),
         droit_banque = coalesce(p_banque, m.droit_banque),
         droit_caisse = coalesce(p_caisse, m.droit_caisse),
         droit_comptes = coalesce(p_comptes, m.droit_comptes),
         droit_achats = coalesce(p_achats, m.droit_achats),
         droit_frais = coalesce(p_frais, m.droit_frais),
         droit_documents = coalesce(p_documents, m.droit_documents)
   where m.id = p_membership_id and m.dossier_id = v_dossier
  returning m.* into v_acces;
  if not found then
    raise exception 'Cet accès vient d''être retiré : il n''a plus de droits à changer.' using errcode = 'P0002';
  end if;
  return v_acces;
end;
$$;

comment on function public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean) is
  'Change les droits « Ventes », « Banque », « Caisse », « Comptes », « Achats », « Notes de frais » et « Documents » d''un accès client — un droit nul reste tel quel. Réservée au cabinet du dossier de l''accès (42501, aussi pour un accès qui n''existe pas) ; n''écrit que ces sept colonnes ; rend l''accès tel que l''écriture l''a laissé (espace client, étape B1).';

create or replace function public.changer_droits_acces(p_membership_id uuid, p_ventes boolean, p_banque boolean, p_caisse boolean,
  p_comptes boolean)
  returns public.memberships
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  return public.changer_droits_acces(p_membership_id, p_ventes, p_banque, p_caisse, p_comptes, null::boolean, null::boolean, null::boolean);
end;
$$;

comment on function public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean) is
  'La forme à cinq paramètres de changer_droits_acces : « Achats », « Notes de frais » et « Documents » inchangés — un appel de la forme à huit, qui seule écrit memberships (espace client, étape B1).';

create or replace function public.changer_droits_acces(p_membership_id uuid, p_ventes boolean, p_banque boolean, p_caisse boolean)
  returns public.memberships
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  return public.changer_droits_acces(p_membership_id, p_ventes, p_banque, p_caisse, null::boolean,
    null::boolean, null::boolean, null::boolean);
end;
$$;

comment on function public.changer_droits_acces(uuid, boolean, boolean, boolean) is
  'La forme à quatre paramètres de changer_droits_acces : « Comptes », « Achats », « Notes de frais » et « Documents » inchangés — un appel de la forme à huit, qui seule écrit memberships (espace client, étape B1).';

create or replace function public.changer_droits_acces(p_membership_id uuid, p_ventes boolean, p_banque boolean)
  returns public.memberships
  language plpgsql
  security definer
  set search_path = public
as $$
begin
  return public.changer_droits_acces(p_membership_id, p_ventes, p_banque, null::boolean, null::boolean,
    null::boolean, null::boolean, null::boolean);
end;
$$;

comment on function public.changer_droits_acces(uuid, boolean, boolean) is
  'La forme à trois paramètres de changer_droits_acces : « Caisse », « Comptes », « Achats », « Notes de frais » et « Documents » inchangés — un appel de la forme à huit, qui seule écrit memberships (espace client, étape B1).';

drop function public.changer_droits_acces(uuid, boolean, boolean, boolean, boolean, boolean, boolean, boolean, boolean);
drop function public.lit_le_dossier(uuid);
drop function public.doublon_au_depot(uuid, text, text);

-- Les deux colonnes, en dernier : l'index du déposant part avec la sienne.
alter table public.documents_divers drop column deposant;
alter table public.memberships drop column droit_dossier;

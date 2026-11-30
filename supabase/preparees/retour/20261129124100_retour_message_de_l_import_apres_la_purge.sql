-- LE RETOUR de la migration `message_de_l_import_apres_la_purge` (supabase/schema/20261130090136_…, préparée le
-- 29/11/2026, en production depuis le 30/11/2026, 272 ; RGPD5Q1-Q1 (A)). Il remet la fonction d'import du facturé au corps de BOR3 (`factures_assurance_maladie`) et son
-- commentaire : le refus d'un lot sous un import sans registre reparle d'un import restauré. Rien ne se détruit : une fonction
-- se remplace. Par l'outil. Baisser d'abord `MESSAGE_DE_L_IMPORT_APRES_LA_PURGE_EN_BASE` (src/lib/importDuFactureAssuranceMaladie.ts)
-- s'il a été levé : le module redit alors les mots de BOR3, que l'écran montre de nouveau tels que la base les rend.
do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.importer_factures_assurance_maladie(uuid, jsonb)')) is distinct from '32882a0c7e7b34a069720f807e57de3d' then
    raise exception 'La migration message_de_l_import_apres_la_purge n''est pas en base, ou la fonction d''import a changé depuis : rien à défaire ici.';
  end if;
end
$garde$;

create or replace function public.importer_factures_assurance_maladie(p_dossier_id uuid, p_import jsonb)
  returns public.imports_factures_assurance_maladie
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_jour date := (now() at time zone 'Europe/Paris')::date;
  v_refus text;
  v_cle bytea;
  v_rang integer;
  v_le date;
  v_restaure date;
  v_import public.imports_factures_assurance_maladie;
begin
  if p_dossier_id is null
     or not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'banque')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('factures_assurance_maladie:' || p_dossier_id::text, 0));
  v_refus := public.refus_de_l_import_des_factures_assurance_maladie(p_import, v_jour);
  if v_refus is not null then
    raise exception '%', v_refus using errcode = '22023';
  end if;

  -- La clé du dossier : lue, ou tirée au premier import.
  select c.cle into v_cle from public.cles_des_lots_teletransmission c where c.dossier_id = p_dossier_id;
  if v_cle is null then
    perform set_config('jd.cle_des_lots_teletransmission', p_dossier_id::text, true);
    insert into public.cles_des_lots_teletransmission (dossier_id, cle)
    values (p_dossier_id, extensions.gen_random_bytes(32))
    returning cle into v_cle;
    perform set_config('jd.cle_des_lots_teletransmission', '', true);
  end if;

  -- Un lot déjà au registre : le premier dans l'ordre de l'envoi, nommé par son rang et le jour (à Paris) de l'import qui
  -- l'a apporté.
  select e.rang, (i.importe_le at time zone 'Europe/Paris')::date into v_rang, v_le
    from (select x.rang::integer as rang,
                 extensions.hmac(convert_to('lot:' || ((x.lot ->> 'numero')::numeric)::bigint::text || ':'
                                            || to_char((x.lot ->> 'cree_le')::date, 'YYYY-MM-DD') || ':'
                                            || ((x.lot ->> 'caisse')::numeric)::integer::text, 'UTF8'), v_cle, 'sha256') as empreinte
            from jsonb_array_elements(p_import -> 'lots') with ordinality as x(lot, rang)) e
    join public.lots_teletransmission_importes r on r.dossier_id = p_dossier_id and r.empreinte = e.empreinte
    join public.imports_factures_assurance_maladie i on i.id = r.import_id
   order by e.rang
   limit 1;
  if v_rang is not null then
    raise exception 'Le bordereau % de l''envoi a déjà été importé le % : un lot ne s''importe pas deux fois.',
      v_rang, to_char(v_le, 'DD/MM/YYYY') using errcode = '22023';
  end if;

  -- Un import restauré n'a plus le registre de ses lots : tout lot créé dans sa période se refuse tant qu'il est là.
  select min((x ->> 'cree_le')::date) into v_restaure
    from jsonb_array_elements(p_import -> 'lots') x
   where exists (select 1 from public.imports_factures_assurance_maladie i
                  where i.dossier_id = p_dossier_id
                    and (x ->> 'cree_le')::date between i.premier_lot_le and i.dernier_lot_le
                    and not exists (select 1 from public.lots_teletransmission_importes r where r.import_id = i.id));
  if v_restaure is not null then
    raise exception 'Un import restauré, dont la sauvegarde ne porte pas le registre des lots, couvre le % : le retirer d''abord, puis réimporter ses bordereaux.',
      to_char(v_restaure, 'DD/MM/YYYY') using errcode = '22023';
  end if;

  v_import.id := gen_random_uuid();
  perform set_config('jd.factures_assurance_maladie', v_import.id::text, true);
  insert into public.imports_factures_assurance_maladie (id, dossier_id, premier_lot_le, dernier_lot_le, nombre_de_lots,
                                                         nombre_de_factures, importe_par)
  select v_import.id, p_dossier_id, min((x ->> 'cree_le')::date), max((x ->> 'cree_le')::date), count(*),
         sum((x ->> 'nombre_de_factures')::numeric)::integer, auth.uid()
    from jsonb_array_elements(p_import -> 'lots') x
  returning * into v_import;

  insert into public.factures_assurance_maladie (dossier_id, import_id, date_creation_lot, part, regime, caisse,
                                                 organisme_complementaire, montant_centimes, nombre_de_lots, nombre_de_factures)
  select p_dossier_id, v_import.id, (t ->> 'date_creation_lot')::date, t ->> 'part', (t ->> 'regime')::numeric::smallint,
         (t ->> 'caisse')::numeric::smallint, (t ->> 'organisme_complementaire')::numeric::bigint,
         (t ->> 'montant_centimes')::numeric::bigint, (t ->> 'nombre_de_lots')::numeric::integer,
         (t ->> 'nombre_de_factures')::numeric::integer
    from jsonb_array_elements(p_import -> 'agregats') t;

  insert into public.lots_teletransmission_importes (dossier_id, import_id, empreinte)
  select p_dossier_id, v_import.id,
         extensions.hmac(convert_to('lot:' || ((x ->> 'numero')::numeric)::bigint::text || ':'
                                    || to_char((x ->> 'cree_le')::date, 'YYYY-MM-DD') || ':'
                                    || ((x ->> 'caisse')::numeric)::integer::text, 'UTF8'), v_cle, 'sha256')
    from jsonb_array_elements(p_import -> 'lots') x;
  perform set_config('jd.factures_assurance_maladie', '', true);
  return v_import;
end;
$$;

comment on function public.importer_factures_assurance_maladie(uuid, jsonb) is
  'Importe le facturé à l''assurance maladie d''un dossier (BOR3), tout ou rien : des totaux sans patient et les lots qui les portent (version 1), le jour de Paris ; chaque lot gardé par son empreinte HMAC sous la clé du dossier, jamais par son numéro ; un lot déjà importé, ou créé dans la période d''un import restauré, refuse l''import. Au cabinet du dossier ou à un accès « Banque » de ce dossier (42501) ; rend l''import écrit.';

do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.importer_factures_assurance_maladie(uuid, jsonb)'::regprocedure) is distinct from '7a4d62773ec7914e7cc9259b3de82db2' then
    raise exception 'La fonction d''import du facturé rendue n''est pas le corps de BOR3.';
  end if;
  if (select count(*) from pg_proc p
       where p.oid = 'public.importer_factures_assurance_maladie(uuid, jsonb)'::regprocedure
         and p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
         and not has_function_privilege('anon', p.oid, 'execute')
         and has_function_privilege('authenticated', p.oid, 'execute')
         and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)) <> 1 then
    raise exception 'La fonction d''import du facturé n''a plus la sécurité, le chemin ni les droits que BOR3 a posés.';
  end if;
end
$fin$;

-- LE RETOUR DE LA n° 140, `refus_sans_tiers` (PATIENT-SQL-Q1 ; en production depuis le 29/12/2026, 343, collée :
-- supabase/schema/20261226140000_refus_sans_tiers.sql). À COLLER, dans une transaction, sur l'accord du cabinet (le corps rendu retire des lignes, et le mot de la
-- suppression retient l'outil) : il rend à `regler_pieces_par_mouvement` son corps de production d'avant elle, celui de la n° 57
-- (321cc58c…, à l'octet) — ni table, ni colonne, ni donnée, ni policy, ni droit. C'est un RELÂCHEMENT : deux refus du virement
-- groupé nomment de nouveau la pièce fautive par son tiers, sinon par son fichier, à l'appelant et au journal de la base.
-- `REFUS_SANS_TIERS_EN_BASE` (src/lib/reglementGroupe.ts) se baisse d'abord, dans le commit qui sort le fichier de l'export.
-- Il se refuse si le corps n'est plus celui que la migration a posé : une migration d'après qui l'aurait repris verrait sa reprise
-- écrasée par le corps d'hier (src/lib/retoursQuiRemplacentUneFonction.test.ts) ; le retour de celle-ci se joue d'abord.

do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.regler_pieces_par_mouvement(uuid, jsonb)')) = '321cc58c4280cfd53e1e644185e1eb36' then
    raise exception 'retour_refus_sans_tiers : la migration n''est pas en base (ou ce retour est déjà fait) : rien à défaire.';
  end if;
  -- Le corps que la migration a posé pour la fonction que ce retour remplace, à son empreinte (les retours chariot écartés).
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.regler_pieces_par_mouvement(uuid, jsonb)')) is distinct from '0e7ee186f9f2dc3fa0d989d6bbaf28ea' then
    raise exception 'Retour de refus_sans_tiers : public.regler_pieces_par_mouvement(uuid, jsonb) n''a plus le corps que la migration a posé — une migration d''après l''a reprise, et ce retour l''écraserait. Rien n''est défait : jouer d''abord le retour de cette migration.';
  end if;
end
$garde$;

-- Le corps de production d'avant la migration (supabase/schema/20261220120000_verrou_de_la_piece_reglee.sql), à l'octet ; ses
-- droits et son commentaire sont restés.
create or replace function public.regler_pieces_par_mouvement(
  p_ligne_bancaire_id uuid,
  p_parts jsonb
) returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_ligne public.lignes_bancaires%rowtype;
  v_part record;
  v_somme numeric := 0;
  v_nb_parts integer;
  v_nb_pieces integer;
  v_nom text;
  v_nb integer;
begin
  select * into v_ligne from public.lignes_bancaires where id = p_ligne_bancaire_id for update;
  if not found or not admin_du_dossier(v_ligne.dossier_id) then
    raise exception 'Accès refusé à ce mouvement.' using errcode = '42501';
  end if;
  if v_ligne.piece_id is not null or v_ligne.cotisation_id is not null or v_ligne.categorie_id is not null
     or v_ligne.emprunt_id is not null or v_ligne.ventilee or v_ligne.prelevement_personnel then
    raise exception 'Ce mouvement est rapproché d''une pièce, d''une cotisation ou d''un emprunt, affecté à une catégorie, ventilé ou classé en virement personnel : annule d''abord ce classement.'
      using errcode = '22023';
  end if;
  if v_ligne.montant = 0 then
    raise exception 'Un mouvement de zéro euro ne règle rien.' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.ecritures_brouillon
    where ligne_bancaire_id = p_ligne_bancaire_id and facture_id is null and encaissement_id is null and statut <> 'proposee'
  ) then
    raise exception 'Une écriture de ce mouvement est validée : son règlement ne se remplace plus.' using errcode = '23514';
  end if;

  -- Les parts : au moins deux — une seule serait un rapprochement simple, qui a sa forme à lui —, chacune
  -- une pièce et un montant non nul au centime (la colonne arrondirait en silence), une part par pièce.
  if jsonb_typeof(p_parts) is distinct from 'array' or jsonb_array_length(p_parts) < 2 then
    raise exception 'Un règlement groupé porte au moins deux pièces.' using errcode = '22023';
  end if;
  for v_part in
    select (e->>'piece_id')::uuid as piece_id, (e->>'montant')::numeric as montant
    from jsonb_array_elements(p_parts) as e
  loop
    if v_part.piece_id is null then
      raise exception 'Chaque part désigne une pièce.' using errcode = '22023';
    end if;
    if v_part.montant is null or v_part.montant = 0 or v_part.montant <> round(v_part.montant, 2) then
      raise exception 'Chaque part porte un montant non nul, au centime.' using errcode = '22023';
    end if;
    v_somme := v_somme + v_part.montant;
  end loop;
  select count(*), count(distinct (e->>'piece_id')::uuid)
    into v_nb_parts, v_nb_pieces
  from jsonb_array_elements(p_parts) as e;
  if v_nb_pieces <> v_nb_parts then
    raise exception 'La même pièce figure deux fois : réunis ses parts en une.' using errcode = '22023';
  end if;
  -- Le verrou partagé de chaque pièce des parts, AVANT d'en lire le dossier, le montant et le type (`verrou_de_la_piece_reglee`) : un
  -- changement de type engagé avant ce règlement est attendu, puis lu tel qu'il a été validé ; engagé après, il attend la fin de ce
  -- règlement, et la garde de la n° 54 (`garder_type_d_une_piece_reglee`) le refuse alors.
  perform 1 from public.pieces p
   where p.id in (select (e->>'piece_id')::uuid from jsonb_array_elements(p_parts) as e)
   order by p.id
     for share of p;
  if exists (
    select 1 from jsonb_array_elements(p_parts) as e
     where not exists (
       select 1 from public.pieces p
        where p.id = (e->>'piece_id')::uuid and p.dossier_id = v_ligne.dossier_id
     )
  ) then
    raise exception 'Cette pièce n''existe pas pour ce dossier.' using errcode = '22023';
  end if;

  -- Une pièce sans montant lu ne se règle pas en partie : rien ne dirait ce qu'il en reste. Et chaque part
  -- va dans le sens qui RÈGLE sa pièce. La première pièce fautive dans l'ordre des parts, comme l'écran.
  select coalesce(nullif(regexp_replace(trim(p.tiers), '\s+', ' ', 'g'), ''), p.nom_fichier) into v_nom
    from jsonb_array_elements(p_parts) with ordinality as e(part, rang)
    join public.pieces p on p.id = (e.part->>'piece_id')::uuid
   where p.montant_ttc is null or p.montant_ttc = 0
   order by e.rang
   limit 1;
  if found then
    raise exception 'La pièce « % » n''a pas de montant lu : saisis-le avant de la régler avec d''autres.', v_nom
      using errcode = '22023';
  end if;
  select coalesce(nullif(regexp_replace(trim(p.tiers), '\s+', ' ', 'g'), ''), p.nom_fichier) into v_nom
    from jsonb_array_elements(p_parts) with ordinality as e(part, rang)
    join public.pieces p on p.id = (e.part->>'piece_id')::uuid
   where sign((e.part->>'montant')::numeric)
         <> case when p.type_piece = 'vente' then sign(p.montant_ttc) else -sign(p.montant_ttc) end
   order by e.rang
   limit 1;
  if found then
    raise exception 'La part de la pièce « % » va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l''inverse.', v_nom
      using errcode = '22023';
  end if;

  -- Les montants dits DANS LE SENS DU MOUVEMENT, comme l'écran les fait saisir : « 800,00 € au lieu des
  -- 900,00 € » d'un paiement, pas « -800,00 € au lieu des -900,00 € ».
  if v_somme <> v_ligne.montant then
    raise exception 'Les parts font % € au lieu des % € du mouvement.',
      replace(to_char(v_somme * sign(v_ligne.montant), 'FM999999999990.00'), '.', ','),
      replace(to_char(abs(v_ligne.montant), 'FM999999999990.00'), '.', ',')
      using errcode = '22023';
  end if;

  update public.lignes_bancaires
     set statut = 'rapprochee', reglement_groupe = true
   where id = p_ligne_bancaire_id;

  delete from public.reglements_groupes where ligne_bancaire_id = p_ligne_bancaire_id;
  insert into public.reglements_groupes (dossier_id, ligne_bancaire_id, piece_id, montant)
  select v_ligne.dossier_id, p_ligne_bancaire_id, (e->>'piece_id')::uuid, (e->>'montant')::numeric
  from jsonb_array_elements(p_parts) as e;
  get diagnostics v_nb = row_count;

  -- Les écritures d'un règlement précédent de ce mouvement : l'application écrit celles des nouvelles parts.
  delete from public.ecritures_brouillon where ligne_bancaire_id = p_ligne_bancaire_id and facture_id is null and encaissement_id is null;

  return v_nb;
end;
$$;

do $fin$
begin
  if not exists (select 1 from pg_proc p
                  where p.oid = 'public.regler_pieces_par_mouvement(uuid, jsonb)'::regprocedure
                    and not p.prosecdef and p.proconfig @> array['search_path=public']
                    and md5(replace(p.prosrc, chr(13), '')) = '321cc58c4280cfd53e1e644185e1eb36')
     or not has_function_privilege('authenticated', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute')
     or has_function_privilege('anon', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute') then
    raise exception 'Garde de fin : le retour de refus_sans_tiers n''a pas rendu regler_pieces_par_mouvement d''hier.';
  end if;
end
$fin$;

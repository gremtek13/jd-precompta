-- LE RETOUR DE LA MIGRATION n° 57, `verrou_de_la_piece_reglee` (préparée sous `20261218200000`, PAS APPLIQUÉE : le jour où elle
-- l'est, son fichier passe dans supabase/schema/ sous la version de sa ligne d'historique, et ce retour reste ici). À COLLER, dans une
-- transaction, sur l'accord du cabinet (le mot qui retire retient l'outil) : il retire la fonction du verrou et ses quatre déclencheurs,
-- et rend à `regler_pieces_par_mouvement` son corps de production d'avant elle (fd756733…, à l'octet) — ni table, ni colonne, ni
-- donnée, ni policy. C'est un RELÂCHEMENT : la course de la n° 54 se rouvre côté relevé (un règlement et un changement de type engagés
-- au même instant passent tous deux, la pièce réglée sous un type changé). Aucun drapeau à baisser.
-- Il se refuse si la fonction, ses déclencheurs ou le corps de `regler_pieces_par_mouvement` ne sont plus ceux que la migration a
-- posés : une migration d'après qui en aurait repris un verrait sa reprise écrasée par le corps d'hier
-- (src/lib/retoursQuiRemplacentUneFonction.test.ts) ; le retour de celle-ci se joue d'abord.

do $garde$
begin
  if to_regprocedure('public.verrouiller_la_piece_reglee()') is null then
    raise exception 'retour_verrou_de_la_piece_reglee : la migration n''est pas en base (ou ce retour est déjà fait) : rien à défaire.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = 'public.verrouiller_la_piece_reglee()'::regprocedure) is distinct from '993019af760e064b7637379bbd9d5bd5'
     or (select string_agg(t.tgrelid::regclass::text || ':' || t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
          where t.tgfoid = 'public.verrouiller_la_piece_reglee()'::regprocedure)
        is distinct from 'lignes_bancaires:lignes_bancaires_verrou_de_la_piece_reglee_insertion,lignes_bancaires:lignes_bancaires_verrou_de_la_piece_reglee_modification,'
          || 'reglements_groupes:reglements_groupes_verrou_de_la_piece_reglee_insertion,reglements_groupes:reglements_groupes_verrou_de_la_piece_reglee_modification' then
    raise exception 'retour_verrou_de_la_piece_reglee : la fonction du verrou ou ses déclencheurs ne sont plus ceux que la migration a posés : rien à défaire sans la relire.';
  end if;
  -- Le corps que la migration a posé pour la fonction que ce retour remplace, à son empreinte (les retours chariot écartés).
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.regler_pieces_par_mouvement(uuid, jsonb)')) is distinct from '321cc58c4280cfd53e1e644185e1eb36' then
    raise exception 'Retour de verrou_de_la_piece_reglee : public.regler_pieces_par_mouvement(uuid, jsonb) n''a plus le corps que la migration a posé — une migration d''après l''a reprise, et ce retour l''écraserait. Rien n''est défait : jouer d''abord le retour de cette migration.';
  end if;
end
$garde$;

drop trigger lignes_bancaires_verrou_de_la_piece_reglee_insertion on public.lignes_bancaires;
drop trigger lignes_bancaires_verrou_de_la_piece_reglee_modification on public.lignes_bancaires;
drop trigger reglements_groupes_verrou_de_la_piece_reglee_insertion on public.reglements_groupes;
drop trigger reglements_groupes_verrou_de_la_piece_reglee_modification on public.reglements_groupes;
drop function public.verrouiller_la_piece_reglee();

-- Le corps de production d'avant la migration (supabase/schema/20261021195226_lignes_propres_au_mouvement.sql), à l'octet ; ses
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
  if to_regprocedure('public.verrouiller_la_piece_reglee()') is not null
     or exists (select 1 from pg_trigger t where not t.tgisinternal and t.tgname in (
          'lignes_bancaires_verrou_de_la_piece_reglee_insertion', 'lignes_bancaires_verrou_de_la_piece_reglee_modification',
          'reglements_groupes_verrou_de_la_piece_reglee_insertion', 'reglements_groupes_verrou_de_la_piece_reglee_modification'))
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = 'public.regler_pieces_par_mouvement(uuid, jsonb)'::regprocedure) is distinct from 'fd756733e5a0a65ee90c8a68ede0ca49' then
    raise exception 'Garde de fin : le verrou de la pièce réglée est encore en base, ou regler_pieces_par_mouvement n''a pas retrouvé son corps d''avant.';
  end if;
end
$fin$;

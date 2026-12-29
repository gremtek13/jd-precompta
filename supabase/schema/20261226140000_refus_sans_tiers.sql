-- PATIENT-SQL-Q1 (A) — UN REFUS DU VIREMENT GROUPÉ NE NOMME PLUS LE TIERS D'UNE PIÈCE (la préparée n° 140, `refus_sans_tiers`).
-- PRÉPARÉE le 25/12/2026, PAS APPLIQUÉE. Le retour : supabase/preparees/retour/20261226140100_retour_refus_sans_tiers.sql ;
-- l'essai : supabase/essais/refusSansTiers.sql ; le module qui redit ses mots à l'écran : src/lib/reglementGroupe.ts
-- (`refusReglementGroupeSelon`, sous le drapeau `REFUS_SANS_TIERS_EN_BASE`, baissé jusqu'à l'application) ; le texte confronté
-- à l'export, à l'essai et à l'écran : src/lib/refusSansTiers.test.ts.
--
-- CE QU'ELLE CORRIGE. Deux refus de `regler_pieces_par_mouvement` (un mouvement qui règle plusieurs pièces) nomment la pièce
-- fautive par son tiers, les blancs réduits, sinon par le nom de son fichier : « La pièce « … » n'a pas de montant lu », « La part
-- de la pièce « … » va dans le mauvais sens ». Un refus part à l'appelant, et aussi au journal de la base : une ERROR, son message
-- entier, que Supabase garde et que l'outil des journaux relit (`query_logs`). Chez un praticien de santé, le tiers d'une pièce —
-- une vente, une pièce « autre » — et le nom du fichier déposé peuvent nommer un patient (code pénal, art. 226-13, le secret
-- professionnel ; RGPD, art. 5, 1, c, la minimisation ; le FEC les tait déjà, PATIENT-FEC-Q1 (A), et le libellé du relevé, JJ1).
-- Relevé par la relecture du 25/12/2026 sur les noms de patients ; l'inventaire de tous les refus de l'export qui citent un tiers,
-- un libellé du relevé, un client ou un fichier : HISTORIQUE.md, « 25/12/2026 — PATIENT-FEC-Q2 ET PATIENT-SQL-Q1, PRÉPARÉS ».
--
-- CE QU'ELLE POSE, rien d'autre : `regler_pieces_par_mouvement` remplacée, son corps celui de la n° 57 (`verrou_de_la_piece_reglee`,
-- 333 : supabase/schema/20261220120000_verrou_de_la_piece_reglee.sql, md5 321cc58c…) au caractère près, sauf ces deux refus : la
-- pièce s'y nomme par sa DATE (« du JJ/MM/AAAA », sinon « sans date »), et, dans le second, par son MONTANT TTC entre parenthèses
-- (« (1200,00 €) », précédé du signe moins typographique pour un avoir) — l'écriture des dates et des montants des autres refus de
-- la base (`texte_caisse_negative`, `to_char(…, 'FM999999999990.00')`), que l'écran remet à son format (`lib/montantsDesRefus.ts`).
-- La pièce sans montant lu n'en a pas : sa date seule. Mêmes codes (22023), même ordre, même première pièce fautive dans l'ordre
-- des parts, chaque phrase finie comme hier. Les droits d'exécution, `security invoker`, le chemin de recherche, le propriétaire et
-- le commentaire de la fonction restent (`create or replace`) ; la garde de fin les relit.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune colonne, aucune donnée, aucune policy, aucun droit ; aucun autre refus ; ce que la
-- fonction accepte et écrit est ce qu'elle acceptait et écrivait hier. Les autres refus de la base qui nomment un fichier ou un
-- client (l'inventaire, plus haut) restent tels quels : une question au cabinet (PATIENTSQL-Q2).
--
-- COMMENT ELLE S'APPLIQUE : À COLLER, dans une transaction, avec sa ligne d'historique — le corps remplacé retire des lignes (le
-- mot de la suppression), et le mot retient l'outil, comme pour la n° 57. VERSION PROVISOIRE : le fichier prendra la version que
-- portera sa ligne d'historique. Indépendante des autres préparées (aucune ne touche `regler_pieces_par_mouvement`, la 74 et la
-- 128 comprises). Le jour du collage, dans le même commit : `REFUS_SANS_TIERS_EN_BASE` se lève et le fichier entre dans
-- supabase/schema/ ; puis son essai, `reglementGroupe.sql` et `verrouDeLaPieceReglee.sql` — qui suivent les mots que la base
-- porte — se rejouent, et les trois contrôles de l'export ; `rls.sql` n'est pas touché (aucune policy).
--
-- SON RETOUR rend le corps de la n° 57 (le tiers nommé), à coller aussi ; le drapeau se baisse d'abord.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.regler_pieces_par_mouvement(uuid, jsonb)')) = '0e7ee186f9f2dc3fa0d989d6bbaf28ea' then
    raise exception 'La migration refus_sans_tiers est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les colonnes que le corps neuf lit : la date de la pièce de plus ; son montant et son type, comme hier.
  select string_agg(c.tab || '.' || c.col, ', ') into v_f from (values
    ('public.pieces', 'date_piece'), ('public.pieces', 'montant_ttc'), ('public.pieces', 'type_piece')
  ) as c(tab, col)
  where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass(c.tab) and a.attname = c.col and not a.attisdropped);
  if v_f is not null then
    raise exception 'refus_sans_tiers : une colonne qu''elle lit manque (%) : relire la base.', v_f;
  end if;
  -- La fonction qu'elle remplace, au corps que la production porte (REPET-Q2) : celui de la n° 57, les retours chariot écartés. Un
  -- autre remplaçant collé avant elle se reprend.
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.regler_pieces_par_mouvement(uuid, jsonb)')) is distinct from '321cc58c4280cfd53e1e644185e1eb36' then
    raise exception 'refus_sans_tiers : regler_pieces_par_mouvement n''est plus celle que cette migration remplace : relire la migration avant de la coller.';
  end if;
end
$garde$;

-- ══ 1. Le virement groupé : la pièce fautive nommée par sa date et son montant ══════════
-- Le corps de production (321cc58c…, supabase/schema/20261220120000_verrou_de_la_piece_reglee.sql), ses deux refus nommés
-- autrement ; ses droits (`authenticated` l'exécute) et son commentaire restent.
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
  -- La pièce se nomme par sa date, et par son montant quand elle en a un, jamais par son tiers ni par son fichier
  -- (refus_sans_tiers, la préparée n° 140, PATIENT-SQL-Q1) : un refus part aussi au journal de la base, et le tiers
  -- d'une pièce d'un praticien, comme le nom d'un fichier déposé, peut nommer un patient.
  select case when p.date_piece is null then 'sans date' else 'du ' || to_char(p.date_piece, 'DD/MM/YYYY') end into v_nom
    from jsonb_array_elements(p_parts) with ordinality as e(part, rang)
    join public.pieces p on p.id = (e.part->>'piece_id')::uuid
   where p.montant_ttc is null or p.montant_ttc = 0
   order by e.rang
   limit 1;
  if found then
    raise exception 'La pièce % n''a pas de montant lu : saisis-le avant de la régler avec d''autres.', v_nom
      using errcode = '22023';
  end if;
  select case when p.date_piece is null then 'sans date' else 'du ' || to_char(p.date_piece, 'DD/MM/YYYY') end
         || ' (' || case when p.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(p.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' into v_nom
    from jsonb_array_elements(p_parts) with ordinality as e(part, rang)
    join public.pieces p on p.id = (e.part->>'piece_id')::uuid
   where sign((e.part->>'montant')::numeric)
         <> case when p.type_piece = 'vente' then sign(p.montant_ttc) else -sign(p.montant_ttc) end
   order by e.rang
   limit 1;
  if found then
    raise exception 'La part de la pièce % va dans le mauvais sens : une dépense se règle par une sortie, une recette par une entrée, un avoir à l''inverse.', v_nom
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

-- ══ 2. La garde de fin ══════════
do $fin$
begin
  if not exists (select 1 from pg_proc p
                  where p.oid = 'public.regler_pieces_par_mouvement(uuid, jsonb)'::regprocedure
                    and not p.prosecdef and p.proconfig @> array['search_path=public']
                    and md5(replace(p.prosrc, chr(13), '')) = '0e7ee186f9f2dc3fa0d989d6bbaf28ea')
     or not has_function_privilege('authenticated', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute')
     or has_function_privilege('anon', 'public.regler_pieces_par_mouvement(uuid, jsonb)', 'execute') then
    raise exception 'Garde de fin : regler_pieces_par_mouvement n''est pas celle que la migration refus_sans_tiers pose.';
  end if;
end
$fin$;

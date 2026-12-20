-- RETOUR DE LA N° 60 (bareme_du_dernier_millesime_publie, KM2027-Q1 ; en production depuis le 20/12/2026, collée par le cabinet,
-- 331 : supabase/schema/20261220130000_bareme_du_dernier_millesime_publie.sql ; le drapeau se rebaisse d'abord, l'application en
-- ligne) : il rend les deux formes
-- d'`enregistrer_note_de_frais` et `soumettre_note_de_frais` à leurs corps de production (d4cbde01…, 84428a94…, 6c9be621…) et à
-- leurs commentaires, puis retire la fonction `millesime_du_bareme_des_notes` et la colonne `notes_de_frais.millesime_du_bareme`
-- avec sa contrainte.
--
-- CE QU'IL DÉTRUIT : la colonne et ce qu'elle porte — le millésime du barème appliqué à chaque note de kilomètres enregistrée
-- ou soumise depuis la migration. Une note calculée au dernier millésime parce que le barème de son année manquait (son
-- millésime autre que son année) retient le retour : sans la colonne, elle se dirait au barème de son année, à un montant qui
-- n'est pas le sien. Un brouillon se reprend (l'enregistrer de nouveau, une fois le barème de son année en base) ; une note
-- soumise ou retirée ne se réécrit plus : tant qu'il en reste une, le retour ne se joue pas, et ce qu'elle deviendrait est une
-- décision du cabinet, à prendre avant tout texte. Destructif : À COLLER, sur l'accord du cabinet, dans une transaction, avec
-- sa ligne d'historique (le mot anglais du retrait retient l'outil).
--
-- Sa garde de tête : les trois corps que la migration a posés (une migration d'après qui en reprend un se défait d'abord, par
-- son propre retour), la fonction et la colonne présentes, aucune note au millésime d'une autre année ; le délai d'attente
-- d'un verrou, trois secondes, comme la migration.
do $garde$
declare
  v_f text;
  v_n integer;
begin
  perform set_config('lock_timeout', '3s', true);
  select string_agg(f.nom, ', ' order by f.nom) into v_f from (values
    ('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean)', '146112a57bbf885d81bf2f7421aaf098'),
    ('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)', '666eb6da90c6087103f541ec709f4d37'),
    ('public.soumettre_note_de_frais(uuid, integer)', '6edfd80e5f171007868d5eecec088bed')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'Retour de bareme_du_dernier_millesime_publie : % n''est plus celle que la migration a posée : le retour de la migration d''après se joue d''abord.', v_f;
  end if;
  if to_regprocedure('public.millesime_du_bareme_des_notes(integer)') is null
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.notes_de_frais'::regclass
                      and a.attname = 'millesime_du_bareme' and not a.attisdropped) then
    raise exception 'Retour de bareme_du_dernier_millesime_publie : la migration n''est pas en base, rien à défaire.';
  end if;
  select count(*) into v_n from public.notes_de_frais n
   where n.millesime_du_bareme is not null and n.millesime_du_bareme <> extract(year from n.date_depense)::integer;
  if v_n > 0 then
    raise exception 'Le retour de bareme_du_dernier_millesime_publie ne se joue pas : des notes de kilomètres (%) portent le barème d''une autre année que leur dépense, que le retrait de la colonne perdrait ; sans elle, elles se diraient au barème de leur année, à un montant qui n''est pas le sien.', v_n;
  end if;
end
$garde$;

-- ══ 1. Les corps de production, et leurs commentaires ══════════
create or replace function public.enregistrer_note_de_frais(
  p_dossier_id uuid, p_note_id uuid, p_version_lue integer, p_date date, p_nature text, p_motif text,
  p_montant_ttc numeric, p_montant_tva numeric, p_beneficiaire_salarie text, p_piece_id uuid,
  p_distance_km integer, p_vehicule_type text, p_puissance_fiscale integer, p_electrique boolean)
  returns public.notes_de_frais
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_note public.notes_de_frais;
  v_piece public.pieces;
  v_annee integer;
  v_centimes bigint;
  v_id uuid;
begin
  -- 1. L'accès : un accès « Notes de frais » du dossier ; le cabinet ne saisit pas à la place du client.
  if p_dossier_id is null or not public.client_du_dossier(p_dossier_id, 'frais') then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  -- 2. Un brouillon existant : le sien, de ce dossier, relu sous verrou, à la version lue.
  if p_note_id is not null then
    select n.* into v_note from public.notes_de_frais n where n.id = p_note_id;
    if v_note.id is null or v_note.dossier_id <> p_dossier_id or v_note.auteur <> auth.uid() then
      raise exception 'Accès refusé à cette note de frais.' using errcode = '42501';
    end if;
    select n.* into v_note from public.notes_de_frais n where n.id = p_note_id for update;
    if v_note.etat <> 'brouillon' then
      raise exception 'Cette note de frais n''est plus un brouillon : elle ne se modifie plus.' using errcode = '22023';
    end if;
    if v_note.version is distinct from p_version_lue then
      raise exception 'Cette note de frais a changé depuis sa lecture : la relire avant de l''écrire.' using errcode = '22023';
    end if;
  end if;
  -- 3. La note d'un salarié sans accès : saisie par l'accès « Achats » (le dirigeant) seul (MEG2-Q6, B7-Q1).
  if p_beneficiaire_salarie is not null then
    if not public.client_du_dossier(p_dossier_id, 'achats') then
      raise exception 'Seul un accès « Achats » saisit la note d''un salarié sans accès.' using errcode = '42501';
    end if;
    if p_beneficiaire_salarie <> btrim(p_beneficiaire_salarie) or p_beneficiaire_salarie = ''
       or length(p_beneficiaire_salarie) > 120 or p_beneficiaire_salarie ~ '[[:cntrl:]]' then
      raise exception 'Le nom du salarié tient sur une ligne, d''un à cent vingt caractères, sans blanc en tête ni en fin.'
        using errcode = '22023';
    end if;
  end if;
  -- 4. La date, la nature, le motif.
  if p_date is null or p_date < date '2000-01-01' or p_date > (now() at time zone 'Europe/Paris')::date then
    raise exception 'La date de la dépense est requise, entre le 1er janvier 2000 et aujourd''hui.' using errcode = '22023';
  end if;
  if p_nature is null or p_nature not in ('repas', 'hebergement', 'transport', 'carburant', 'peage_stationnement',
                                          'fournitures', 'kilometres', 'autre') then
    raise exception 'La nature de la dépense est repas, hébergement, transport, carburant, péage et stationnement, fournitures, kilomètres ou autre.'
      using errcode = '22023';
  end if;
  if p_motif is null or btrim(p_motif) = '' or length(p_motif) > 200 or p_motif ~ '[[:cntrl:]]' then
    raise exception 'Le motif tient sur une ligne, d''un à deux cents caractères.' using errcode = '22023';
  end if;
  -- 5. Des kilomètres : la distance et le véhicule, ni TVA ni justificatif, au barème de l'année de la dépense — celui que
  --    la base tient, jamais recopié ni emprunté à une autre année (MEG2-Q8 ; B7-Q3 : le barème appliqué à la distance de
  --    la note, le cumul de l'année signalé par l'écran, jamais recalculé ici).
  if p_nature = 'kilometres' then
    if p_distance_km is null or p_distance_km < 1 or p_distance_km > 100000 then
      raise exception 'La distance est un nombre entier de kilomètres, de 1 à 100 000.' using errcode = '22023';
    end if;
    if p_vehicule_type is null or p_vehicule_type not in ('voiture', 'moto', 'cyclomoteur') or p_puissance_fiscale is null
       or p_puissance_fiscale < 0 or p_puissance_fiscale > 99 or p_electrique is null then
      raise exception 'Le véhicule se décrit par son type (voiture, moto ou cyclomoteur), sa puissance fiscale et sa motorisation, électrique ou non.'
        using errcode = '22023';
    end if;
    if coalesce(p_montant_tva, 0) <> 0 then
      raise exception 'Des kilomètres ne portent pas de TVA.' using errcode = '22023';
    end if;
    if p_piece_id is not null then
      raise exception 'Des kilomètres ne citent pas de justificatif : la date, la distance et le motif les justifient.'
        using errcode = '22023';
    end if;
    v_annee := extract(year from p_date)::integer;
    v_centimes := public.indemnite_kilometrique_centimes(v_annee, p_vehicule_type, p_puissance_fiscale, p_electrique, p_distance_km);
    if v_centimes is null then
      raise exception 'Le barème kilométrique de % n''est pas en base pour ce véhicule : rien ne se calcule à sa place.', v_annee
        using errcode = '22023';
    end if;
    if p_montant_ttc is null or p_montant_ttc * 100 <> v_centimes then
      raise exception 'Le montant des kilomètres est celui du barème de % pour cette distance et ce véhicule.', v_annee
        using errcode = '22023';
    end if;
  else
    if p_distance_km is not null or p_vehicule_type is not null or p_puissance_fiscale is not null or p_electrique is not null then
      raise exception 'Seuls des kilomètres décrivent une distance et un véhicule.' using errcode = '22023';
    end if;
    if p_montant_ttc is null or p_montant_ttc <= 0 or p_montant_ttc > 9999999999.99 or p_montant_ttc <> round(p_montant_ttc, 2) then
      raise exception 'Le montant TTC est un nombre positif, au centime près.' using errcode = '22023';
    end if;
    if p_montant_tva is not null
       and (p_montant_tva < 0 or p_montant_tva >= p_montant_ttc or p_montant_tva <> round(p_montant_tva, 2)) then
      raise exception 'La TVA déclarée est positive ou nulle, au centime près, et moindre que le TTC.' using errcode = '22023';
    end if;
  end if;
  -- 6. Le justificatif : une pièce que l'appelant a déposée dans ce dossier, encore à valider, qu'aucune autre note ne cite
  --    (B7-Q2) — validée, elle compterait déjà pour le cabinet, et la note la ferait compter deux fois.
  if p_piece_id is not null then
    select p.* into v_piece from public.pieces p where p.id = p_piece_id;
    if v_piece.id is null or v_piece.dossier_id <> p_dossier_id or v_piece.uploaded_by is distinct from auth.uid() then
      raise exception 'Le justificatif est une pièce que l''auteur de la note a déposée dans ce dossier.' using errcode = '22023';
    end if;
    if v_piece.statut <> 'a_valider' then
      raise exception 'Ce justificatif est déjà validé par le cabinet : il ne justifie plus une note de frais.' using errcode = '22023';
    end if;
    if exists (select 1 from public.notes_de_frais n where n.piece_id = p_piece_id and n.id is distinct from p_note_id) then
      raise exception 'Ce justificatif est déjà celui d''une autre note de frais.' using errcode = '22023';
    end if;
  end if;
  if p_note_id is null then
    v_id := gen_random_uuid();
    perform set_config('jd.notes_de_frais', v_id::text, true);
    insert into public.notes_de_frais (id, dossier_id, auteur, beneficiaire_salarie, date_depense, nature, motif, montant_ttc,
                                       montant_tva, distance_km, vehicule_type, puissance_fiscale, electrique, piece_id)
    values (v_id, p_dossier_id, auth.uid(), p_beneficiaire_salarie, p_date, p_nature, p_motif, p_montant_ttc,
            coalesce(p_montant_tva, 0), p_distance_km, p_vehicule_type, p_puissance_fiscale, p_electrique, p_piece_id)
    returning * into v_note;
  else
    perform set_config('jd.notes_de_frais', v_note.id::text, true);
    update public.notes_de_frais
       set beneficiaire_salarie = p_beneficiaire_salarie, date_depense = p_date, nature = p_nature, motif = p_motif,
           montant_ttc = p_montant_ttc, montant_tva = coalesce(p_montant_tva, 0), distance_km = p_distance_km,
           vehicule_type = p_vehicule_type, puissance_fiscale = p_puissance_fiscale, electrique = p_electrique,
           piece_id = p_piece_id, version = version + 1, modifiee_le = now()
     where id = v_note.id
    returning * into v_note;
  end if;
  perform set_config('jd.notes_de_frais', '', true);
  return v_note;
end;
$$;

comment on function public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean) is
  'Crée (p_note_id nul) ou modifie, à la version lue, un brouillon de note de frais (étape B7) : l''accès « Notes de frais » du dossier, et « Achats » en plus pour la note d''un salarié sans accès ; des kilomètres au montant du barème de l''année de la dépense, vérifié par indemnite_kilometrique_centimes ; le justificatif, une pièce que l''appelant a déposée dans ce dossier, encore à valider, qu''aucune autre note ne cite. Rend la note.';

create or replace function public.enregistrer_note_de_frais(
  p_dossier_id uuid, p_note_id uuid, p_version_lue integer, p_date date, p_nature text, p_motif text,
  p_montant_ttc numeric, p_montant_tva numeric, p_beneficiaire_salarie text, p_piece_id uuid,
  p_distance_km integer, p_vehicule_type text, p_puissance_fiscale integer, p_electrique boolean,
  p_justificatif_au_nom_de text)
  returns public.notes_de_frais
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_note public.notes_de_frais;
  v_piece public.pieces;
  v_annee integer;
  v_centimes bigint;
  v_id uuid;
begin
  -- 1. L'accès : un accès « Notes de frais » du dossier ; le cabinet ne saisit pas à la place du client.
  if p_dossier_id is null or not public.client_du_dossier(p_dossier_id, 'frais') then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  -- 2. Un brouillon existant : le sien, de ce dossier, relu sous verrou, à la version lue.
  if p_note_id is not null then
    select n.* into v_note from public.notes_de_frais n where n.id = p_note_id;
    if v_note.id is null or v_note.dossier_id <> p_dossier_id or v_note.auteur <> auth.uid() then
      raise exception 'Accès refusé à cette note de frais.' using errcode = '42501';
    end if;
    select n.* into v_note from public.notes_de_frais n where n.id = p_note_id for update;
    if v_note.etat <> 'brouillon' then
      raise exception 'Cette note de frais n''est plus un brouillon : elle ne se modifie plus.' using errcode = '22023';
    end if;
    if v_note.version is distinct from p_version_lue then
      raise exception 'Cette note de frais a changé depuis sa lecture : la relire avant de l''écrire.' using errcode = '22023';
    end if;
  end if;
  -- 3. La note d'un salarié sans accès : saisie par l'accès « Achats » (le dirigeant) seul (MEG2-Q6, B7-Q1).
  if p_beneficiaire_salarie is not null then
    if not public.client_du_dossier(p_dossier_id, 'achats') then
      raise exception 'Seul un accès « Achats » saisit la note d''un salarié sans accès.' using errcode = '42501';
    end if;
    if p_beneficiaire_salarie <> btrim(p_beneficiaire_salarie) or p_beneficiaire_salarie = ''
       or length(p_beneficiaire_salarie) > 120 or p_beneficiaire_salarie ~ '[[:cntrl:]]' then
      raise exception 'Le nom du salarié tient sur une ligne, d''un à cent vingt caractères, sans blanc en tête ni en fin.'
        using errcode = '22023';
    end if;
  end if;
  -- 4. La date, la nature, le motif.
  if p_date is null or p_date < date '2000-01-01' or p_date > (now() at time zone 'Europe/Paris')::date then
    raise exception 'La date de la dépense est requise, entre le 1er janvier 2000 et aujourd''hui.' using errcode = '22023';
  end if;
  if p_nature is null or p_nature not in ('repas', 'hebergement', 'transport', 'carburant', 'peage_stationnement',
                                          'fournitures', 'kilometres', 'autre') then
    raise exception 'La nature de la dépense est repas, hébergement, transport, carburant, péage et stationnement, fournitures, kilomètres ou autre.'
      using errcode = '22023';
  end if;
  if p_motif is null or btrim(p_motif) = '' or length(p_motif) > 200 or p_motif ~ '[[:cntrl:]]' then
    raise exception 'Le motif tient sur une ligne, d''un à deux cents caractères.' using errcode = '22023';
  end if;
  -- 5. Des kilomètres : la distance et le véhicule, ni TVA ni justificatif, au barème de l'année de la dépense — celui que
  --    la base tient, jamais recopié ni emprunté à une autre année (MEG2-Q8 ; B7-Q3 : le barème appliqué à la distance de
  --    la note, le cumul de l'année signalé par l'écran, jamais recalculé ici).
  if p_nature = 'kilometres' then
    if p_distance_km is null or p_distance_km < 1 or p_distance_km > 100000 then
      raise exception 'La distance est un nombre entier de kilomètres, de 1 à 100 000.' using errcode = '22023';
    end if;
    if p_vehicule_type is null or p_vehicule_type not in ('voiture', 'moto', 'cyclomoteur') or p_puissance_fiscale is null
       or p_puissance_fiscale < 0 or p_puissance_fiscale > 99 or p_electrique is null then
      raise exception 'Le véhicule se décrit par son type (voiture, moto ou cyclomoteur), sa puissance fiscale et sa motorisation, électrique ou non.'
        using errcode = '22023';
    end if;
    if coalesce(p_montant_tva, 0) <> 0 then
      raise exception 'Des kilomètres ne portent pas de TVA.' using errcode = '22023';
    end if;
    if p_piece_id is not null or p_justificatif_au_nom_de is not null then
      raise exception 'Des kilomètres ne citent pas de justificatif : la date, la distance et le motif les justifient.'
        using errcode = '22023';
    end if;
    v_annee := extract(year from p_date)::integer;
    v_centimes := public.indemnite_kilometrique_centimes(v_annee, p_vehicule_type, p_puissance_fiscale, p_electrique, p_distance_km);
    if v_centimes is null then
      raise exception 'Le barème kilométrique de % n''est pas en base pour ce véhicule : rien ne se calcule à sa place.', v_annee
        using errcode = '22023';
    end if;
    if p_montant_ttc is null or p_montant_ttc * 100 <> v_centimes then
      raise exception 'Le montant des kilomètres est celui du barème de % pour cette distance et ce véhicule.', v_annee
        using errcode = '22023';
    end if;
  else
    if p_distance_km is not null or p_vehicule_type is not null or p_puissance_fiscale is not null or p_electrique is not null then
      raise exception 'Seuls des kilomètres décrivent une distance et un véhicule.' using errcode = '22023';
    end if;
    if p_montant_ttc is null or p_montant_ttc <= 0 or p_montant_ttc > 9999999999.99 or p_montant_ttc <> round(p_montant_ttc, 2) then
      raise exception 'Le montant TTC est un nombre positif, au centime près.' using errcode = '22023';
    end if;
    if p_montant_tva is not null
       and (p_montant_tva < 0 or p_montant_tva >= p_montant_ttc or p_montant_tva <> round(p_montant_tva, 2)) then
      raise exception 'La TVA déclarée est positive ou nulle, au centime près, et moindre que le TTC.' using errcode = '22023';
    end if;
  end if;
  -- 5 bis (MANQ2-Q2 (A)). Au nom de qui est le justificatif : une facture au nom de l'entreprise (« entreprise »), ou un ticket —
  --    ou une facture — au nom du bénéficiaire de la note (« beneficiaire ») ; nul, rien n'en est dit. Des kilomètres n'en disent
  --    rien (ci-dessus, sous le refus d'un justificatif cité) ; une autre valeur se refuse ici, avant le jugement de la pièce.
  if p_justificatif_au_nom_de is not null and p_justificatif_au_nom_de not in ('entreprise', 'beneficiaire') then
    raise exception 'Le justificatif se dit au nom de l''entreprise ou au nom du bénéficiaire de la note, ou ne se dit pas.'
      using errcode = '22023';
  end if;
  -- 6. Le justificatif : une pièce que l'appelant a déposée dans ce dossier, encore à valider, qu'aucune autre note ne cite
  --    (B7-Q2) — validée, elle compterait déjà pour le cabinet, et la note la ferait compter deux fois.
  if p_piece_id is not null then
    select p.* into v_piece from public.pieces p where p.id = p_piece_id;
    if v_piece.id is null or v_piece.dossier_id <> p_dossier_id or v_piece.uploaded_by is distinct from auth.uid() then
      raise exception 'Le justificatif est une pièce que l''auteur de la note a déposée dans ce dossier.' using errcode = '22023';
    end if;
    if v_piece.statut <> 'a_valider' then
      raise exception 'Ce justificatif est déjà validé par le cabinet : il ne justifie plus une note de frais.' using errcode = '22023';
    end if;
    if exists (select 1 from public.notes_de_frais n where n.piece_id = p_piece_id and n.id is distinct from p_note_id) then
      raise exception 'Ce justificatif est déjà celui d''une autre note de frais.' using errcode = '22023';
    end if;
  end if;
  if p_note_id is null then
    v_id := gen_random_uuid();
    perform set_config('jd.notes_de_frais', v_id::text, true);
    insert into public.notes_de_frais (id, dossier_id, auteur, beneficiaire_salarie, date_depense, nature, motif, montant_ttc,
                                       montant_tva, distance_km, vehicule_type, puissance_fiscale, electrique, piece_id,
                                       justificatif_au_nom_de)
    values (v_id, p_dossier_id, auth.uid(), p_beneficiaire_salarie, p_date, p_nature, p_motif, p_montant_ttc,
            coalesce(p_montant_tva, 0), p_distance_km, p_vehicule_type, p_puissance_fiscale, p_electrique, p_piece_id,
            p_justificatif_au_nom_de)
    returning * into v_note;
  else
    perform set_config('jd.notes_de_frais', v_note.id::text, true);
    update public.notes_de_frais
       set beneficiaire_salarie = p_beneficiaire_salarie, date_depense = p_date, nature = p_nature, motif = p_motif,
           montant_ttc = p_montant_ttc, montant_tva = coalesce(p_montant_tva, 0), distance_km = p_distance_km,
           vehicule_type = p_vehicule_type, puissance_fiscale = p_puissance_fiscale, electrique = p_electrique,
           piece_id = p_piece_id, justificatif_au_nom_de = p_justificatif_au_nom_de, version = version + 1,
           modifiee_le = now()
     where id = v_note.id
    returning * into v_note;
  end if;
  perform set_config('jd.notes_de_frais', '', true);
  return v_note;
end;
$$;

comment on function public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text) is
  'Crée (p_note_id nul) ou modifie, à la version lue, un brouillon de note de frais (étape B7) — la forme d''hier, plus ce que la note dit de son justificatif (MANQ2-Q2 (A)) : entreprise (une facture au nom de l''entreprise), beneficiaire (un ticket, ou une facture au nom du bénéficiaire de la note), ou nul. L''accès « Notes de frais » du dossier, et « Achats » en plus pour la note d''un salarié sans accès ; des kilomètres au montant du barème de l''année de la dépense, sans justificatif ni rien qui en dise ; le justificatif, une pièce que l''appelant a déposée dans ce dossier, encore à valider, qu''aucune autre note ne cite. Rend la note.';

create or replace function public.soumettre_note_de_frais(p_note_id uuid, p_version_lue integer) returns public.notes_de_frais
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_note public.notes_de_frais;
  v_statut text;
  v_annee integer;
  v_centimes bigint;
begin
  select n.* into v_note from public.notes_de_frais n where n.id = p_note_id;
  if v_note.id is null or v_note.auteur <> auth.uid() or not public.client_du_dossier(v_note.dossier_id, 'frais') then
    raise exception 'Accès refusé à cette note de frais.' using errcode = '42501';
  end if;
  if v_note.beneficiaire_salarie is not null and not public.client_du_dossier(v_note.dossier_id, 'achats') then
    raise exception 'Seul un accès « Achats » saisit la note d''un salarié sans accès.' using errcode = '42501';
  end if;
  select n.* into v_note from public.notes_de_frais n where n.id = p_note_id for update;
  if v_note.etat <> 'brouillon' then
    raise exception 'Cette note de frais n''est plus un brouillon : elle ne se modifie plus.' using errcode = '22023';
  end if;
  if v_note.version is distinct from p_version_lue then
    raise exception 'Cette note de frais a changé depuis sa lecture : la relire avant de l''écrire.' using errcode = '22023';
  end if;
  if v_note.nature = 'kilometres' then
    v_annee := extract(year from v_note.date_depense)::integer;
    v_centimes := public.indemnite_kilometrique_centimes(v_annee, v_note.vehicule_type, v_note.puissance_fiscale,
                                                         v_note.electrique, v_note.distance_km);
    if v_centimes is null then
      raise exception 'Le barème kilométrique de % n''est pas en base pour ce véhicule : rien ne se calcule à sa place.', v_annee
        using errcode = '22023';
    end if;
    if v_note.montant_ttc * 100 <> v_centimes then
      raise exception 'Le barème kilométrique de % a changé depuis l''enregistrement de la note : l''enregistrer de nouveau.', v_annee
        using errcode = '22023';
    end if;
  else
    if v_note.piece_id is null then
      raise exception 'Une note de frais se soumet avec son justificatif.' using errcode = '22023';
    end if;
    select p.statut into v_statut from public.pieces p where p.id = v_note.piece_id;
    if v_statut is distinct from 'a_valider' then
      raise exception 'Ce justificatif est déjà validé par le cabinet : il ne justifie plus une note de frais.' using errcode = '22023';
    end if;
  end if;
  perform set_config('jd.notes_de_frais', v_note.id::text, true);
  update public.notes_de_frais set etat = 'soumise', soumise_le = now(), version = version + 1, modifiee_le = now()
   where id = v_note.id
  returning * into v_note;
  perform set_config('jd.notes_de_frais', '', true);
  return v_note;
end;
$$;

comment on function public.soumettre_note_de_frais(uuid, integer) is
  'Soumet un brouillon de note de frais, à la version lue (étape B7) : son auteur, encore accès « Notes de frais » du dossier (et « Achats » pour la note d''un salarié) ; le justificatif encore à valider, ou des kilomètres au barème de leur année. Une note soumise ne se réécrit plus. Rend la note.';

-- ══ 2. La fonction, la colonne et sa contrainte ══════════
drop function public.millesime_du_bareme_des_notes(integer);
alter table public.notes_de_frais
  drop constraint notes_de_frais_millesime_du_bareme,
  drop column millesime_du_bareme;

-- ══ 3. La garde de fin ══════════
do $fin$
begin
  if to_regprocedure('public.millesime_du_bareme_des_notes(integer)') is not null
     or exists (select 1 from pg_attribute a where a.attrelid = 'public.notes_de_frais'::regclass
                  and a.attname = 'millesime_du_bareme' and not a.attisdropped)
     or exists (select 1 from (values
          ('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean)', 'd4cbde011d0ee3057438f39ef39be72c'),
          ('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)', '84428a945ce624530052020e75270d79'),
          ('public.soumettre_note_de_frais(uuid, integer)', '6c9be621e18b8b81efc94f9a11a46ffe')
        ) as f(nom, empreinte)
        where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte) then
    raise exception 'Garde de fin du retour : les notes de frais ne sont pas revenues à leur état d''avant la migration.';
  end if;
end
$fin$;

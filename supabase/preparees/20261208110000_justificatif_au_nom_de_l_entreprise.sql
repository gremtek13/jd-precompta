-- LE JUSTIFICATIF D'UNE NOTE DE FRAIS DIT AU NOM DE L'ENTREPRISE OU DE SON BÉNÉFICIAIRE, EN BASE (MANQ2-Q2 (A), tranchée par le
-- cabinet : « une note de frais dit si son justificatif est une facture au nom de l'entreprise — qui arrivera aussi par la
-- plateforme de facturation électronique — ou un ticket au nom du salarié : un champ sur la note, dit dans la section du
-- cabinet »). Migration PRÉPARÉE n° 41, pas appliquée : elle suit `notes_de_frais` (B7, 288) et `refus_libere_le_justificatif`
-- (NDFREF, 295), en production, et ne dépend d'aucune autre préparée. Le récit : HISTORIQUE.md, « 08/12/2026 — MANQ2-Q2 (A) : LE
-- JUSTIFICATIF D'UNE NOTE DE FRAIS AU NOM DE L'ENTREPRISE (PRÉPARÉE, PAS APPLIQUÉE) » ; son essai :
-- supabase/essais/justificatifAuNomDeLEntreprise.sql ; son retour :
-- supabase/preparees/retour/20261208110100_retour_justificatif_au_nom_de_l_entreprise.sql. Le module qui redit ses refus et le
-- drapeau qui l'attend : src/lib/notesDeFrais.ts (`JUSTIFICATIF_AU_NOM_DE_PREVU`, baissé).
--
-- LA RÈGLE. Une facture qu'un assujetti établi en France adresse à un autre assujetti, pour une opération qui n'est pas exonérée au
-- titre des articles 261 à 261 E, est une facture électronique, que la plateforme de l'acheteur reçoit (CGI, art. 289 bis : la
-- réception est due par tout assujetti depuis le 1er septembre 2026, l'émission par une PME au 1er septembre 2027 ; loi
-- n° 2023-1322, art. 91). Une opération avec une personne qui n'est pas assujettie n'en donne pas : le vendeur en transmet les
-- données de transaction (art. 290). Les frais qu'un collaborateur avance sont les cas n° 5 et 6 des spécifications externes de la
-- DGFiP (v2.4 du 19/06/2024, dossier « Cas d'usage », relevés au référentiel sous FE-109 ; le dossier en ligne renvoie désormais à
-- une annexe de norme que le projet n'utilise pas, la règle tient à l'article 289 bis lui-même) : la facture au nom de
-- l'ENTREPRISE est une facture électronique ; au nom du collaborateur, ou un simple ticket, elle relève des données de transaction
-- du vendeur, et rien n'arrive par la plateforme. Une note dont le justificatif est une facture au nom de l'entreprise peut donc
-- faire entrer deux fois la même dépense : par la note, et par la facture que la plateforme reçoit. La note le dit ; la section
-- du cabinet le signale, sans rien refuser.
--
-- CE QU'ELLE POSE :
--   (1) la colonne nullable `notes_de_frais.justificatif_au_nom_de`, une liste fermée de deux valeurs : « entreprise » (une facture
--       au nom de l'entreprise) et « beneficiaire » (un ticket, ou une facture au nom du bénéficiaire de la note : son auteur, ou le
--       salarié qu'il saisit) ; nulle, rien n'en est dit — toute note d'avant, et toute note que la forme d'hier écrit. Deux
--       contraintes : la liste, et des kilomètres qui n'en disent rien (ils ne citent pas de justificatif). Aucune ligne n'est
--       réécrite : la colonne naît nulle sur les notes en base, ce que les deux contraintes acceptent.
--   (2) une seconde forme d'`enregistrer_note_de_frais`, à quinze paramètres — le dernier, `p_justificatif_au_nom_de`, sans
--       défaut : un défaut rendrait ambiguë, pour PostgREST, une demande à quatorze arguments nommés. Son corps est celui de la
--       forme d'hier, mot pour mot (notesDeFrais.test.ts défait les ajouts et retrouve le texte de B7), plus la colonne : des
--       kilomètres qui en disent quelque chose se refusent sous le refus d'un justificatif cité, une valeur hors de la liste sous
--       ses propres mots, avant le jugement de la pièce. Mêmes accès, mêmes verrous, même retour ; `authenticated` seul l'exécute.
-- CE QU'ELLE NE CHANGE PAS : la forme d'hier, à quatorze paramètres, reste telle quelle (son empreinte vérifiée en tête et en fin) :
-- l'écran d'aujourd'hui, les essais et rls.sql l'appellent. Sa mise à jour ne nomme pas la colonne : elle laisse à un brouillon
-- ce qu'une saisie plus récente en a dit, et une note neuve qu'elle crée n'en dit rien. Ni policy, ni droit : la colonne vit dans
-- une table que le client lit déjà (ses notes, et celles qu'« Achats » lui ouvre), seul l'auteur d'un brouillon l'écrit, par la
-- fonction ; le cabinet la lit et ne l'écrit pas, comme le reste de la note. La garde des notes reste celle de NDFREF : une note
-- soumise ne se réécrit pas, colonne neuve comprise (elle compare la ligne entière, hors des colonnes de son passage). Les notes
-- ne se figent avec aucun exercice. Le plan de sauvegarde lit la table entière : la colonne y entre d'elle-même, et une
-- sauvegarde d'avant se restaure sans elle (nulle).
--
-- Aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction remplacée : par l'outil.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_f text;
begin
  if to_regclass('public.notes_de_frais') is null
     or to_regprocedure('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean)') is null then
    raise exception 'La migration justificatif_au_nom_de_l_entreprise suit notes_de_frais (288) : appliquer celle-ci d''abord.';
  end if;
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.notes_de_frais'::regclass
               and a.attname = 'justificatif_au_nom_de' and not a.attisdropped)
     or to_regprocedure('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)') is not null then
    raise exception 'La migration justificatif_au_nom_de_l_entreprise est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- La garde des notes, qui fige une note soumise en comparant sa ligne entière : la colonne neuve s'y fige d'elle-même.
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.notes_de_frais'::regclass and t.tgname = 'notes_de_frais_garde'
                   and t.tgenabled = 'O' and t.tgfoid = 'public.garder_note_de_frais()'::regprocedure) then
    raise exception 'justificatif_au_nom_de_l_entreprise : la garde des notes de frais manque : relire la base.';
  end if;
  -- Les fonctions dont elle suppose le comportement, à l'empreinte de leur corps (les retours chariot écartés), relevées le
  -- 08/12/2026 en production (307) et sur une copie de réplique qui lui est égale : la forme d'hier, dont la seconde reprend le
  -- corps mot pour mot ; la garde des notes (NDFREF) ; l'accès du client ; le barème des kilomètres.
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean)', 'd4cbde011d0ee3057438f39ef39be72c'),
    ('public.garder_note_de_frais()', '3964d0f0ddb39a1984deacf836804e83'),
    ('public.client_du_dossier(uuid, text)', '7f8ce87cbead9e001d58ff19a2466506'),
    ('public.indemnite_kilometrique_centimes(integer, text, integer, boolean, integer)', 'e4ceb58b40c4179266247dfe7ef328a7')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'justificatif_au_nom_de_l_entreprise : une fonction qu''elle suppose n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. La colonne et ses deux contraintes ══
alter table public.notes_de_frais
  add column justificatif_au_nom_de text,
  add constraint notes_de_frais_justificatif_au_nom_de check (justificatif_au_nom_de in ('entreprise', 'beneficiaire')),
  add constraint notes_de_frais_justificatif_des_kilometres check (nature <> 'kilometres' or justificatif_au_nom_de is null);
comment on column public.notes_de_frais.justificatif_au_nom_de is
  'MANQ2-Q2 (A) : au nom de qui est le justificatif — entreprise (une facture au nom de l''entreprise, une facture électronique que la plateforme de l''acheteur reçoit aussi dès que son émetteur y est tenu : CGI, art. 289 bis), beneficiaire (un ticket, ou une facture au nom du bénéficiaire de la note) ; nul, rien n''en est dit. Écrit sur un brouillon par la forme à quinze paramètres d''enregistrer_note_de_frais seule ; figé avec la note soumise.';

-- ══ 2. La forme à quinze paramètres d'enregistrer_note_de_frais ══
create function public.enregistrer_note_de_frais(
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
revoke execute on function public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text) from public, anon;
grant execute on function public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text) to authenticated;

-- ══ 3. La garde de fin ══
do $fin$
begin
  if (select format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || coalesce(pg_get_expr(d.adbin, d.adrelid), '-')
        from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
       where a.attrelid = 'public.notes_de_frais'::regclass and a.attname = 'justificatif_au_nom_de' and not a.attisdropped)
     is distinct from 'text false -'
     or (select pg_get_constraintdef(c.oid) from pg_constraint c
          where c.conrelid = 'public.notes_de_frais'::regclass and c.conname = 'notes_de_frais_justificatif_au_nom_de')
        is distinct from 'CHECK ((justificatif_au_nom_de = ANY (ARRAY[''entreprise''::text, ''beneficiaire''::text])))'
     or (select pg_get_constraintdef(c.oid) from pg_constraint c
          where c.conrelid = 'public.notes_de_frais'::regclass and c.conname = 'notes_de_frais_justificatif_des_kilometres')
        is distinct from 'CHECK (((nature <> ''kilometres''::text) OR (justificatif_au_nom_de IS NULL)))' then
    raise exception 'Garde de fin : la colonne justificatif_au_nom_de ou ses contraintes ne sont pas celles que la migration pose.';
  end if;
  if not exists (select 1 from pg_proc p
                  where p.oid = to_regprocedure('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)')
                    and p.prosecdef and p.proconfig @> array['search_path=public']
                    and p.prorettype = 'public.notes_de_frais'::regtype and p.pronargdefaults = 0)
     or not has_function_privilege('authenticated', 'public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)', 'execute')
     or has_function_privilege('anon', 'public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)', 'execute')
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = to_regprocedure('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean)'))
        is distinct from 'd4cbde011d0ee3057438f39ef39be72c'
     or (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'enregistrer_note_de_frais') <> 2 then
    raise exception 'Garde de fin : les deux formes d''enregistrer_note_de_frais ne sont pas celles que la migration laisse.';
  end if;
end
$fin$;

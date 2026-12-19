-- UNE NOTE DE KILOMÈTRES AU DERNIER MILLÉSIME DU BARÈME QUE LA BASE TIENT, EN LE DISANT (préparée n° 60 ; décision du cabinet
-- KM2027-Q1, le 19/12/2026 : « Accepter sur le dernier barème publié, en le disant (migration préparée) »). PRÉPARÉE le
-- 19/12/2026, PAS APPLIQUÉE. Le retour : supabase/preparees/retour/20261219160100_retour_bareme_du_dernier_millesime_publie.sql ;
-- l'essai : les étapes 93 à 98 de supabase/essais/notesDeFrais.sql (avant elle, une ligne « EN ATTENTE ») ; le module :
-- `millesimeDuBaremeDesNotes` (src/lib/baremeKilometrique.ts) et `BAREME_DU_DERNIER_MILLESIME_PREVU` (src/lib/notesDeFrais.ts,
-- baissé), que baremeKilometrique.test.ts et notesDeFrais.test.ts confrontent à ce texte.
--
-- POURQUOI. Le barème kilométrique des revenus d'une année paraît au début de l'année qui suit (celui des revenus 2027 en
-- 2028 ; la notice 2035-NOT-SD y renvoie, renvoi 12, sans le reproduire). La base le tient millésime par millésime
-- (`bareme_kilometrique()` : 2025, et 2026 repris de 2025 sur la confirmation du cabinet) ; une note de kilomètres se calcule
-- au barème de l'année de sa dépense (B7, MEG2-Q8), et `enregistrer_note_de_frais` refusait une année absente (« Le barème
-- kilométrique de 2027 n'est pas en base pour ce véhicule ») : du 1er janvier 2027 à l'entrée du barème de 2027, aucun accès
-- ne pouvait saisir ses kilomètres.
--
-- LA RÈGLE (KM2027-Q1), POUR LA NOTE DE FRAIS SEULE. `millesime_du_bareme_des_notes(année)` rend l'année quand son barème est
-- en base ; après le dernier millésime en base, ce dernier ; avant le premier, rien (2024 se refuse comme hier : rien ne
-- s'emprunte en arrière). La note garde le millésime appliqué (`millesime_du_bareme`, posé par ses fonctions seules), que
-- l'écran dit (« au barème de 2026 (celui de 2027 n'était pas encore dans l'application) »). Un véhicule qu'aucune ligne de ce
-- millésime ne porte se refuse sous lui, comme hier sous l'année. Les mots des refus sont ceux de B7 ; le millésime qu'ils
-- citent est celui que la note applique (l'année quand rien n'applique).
--
-- CE QUI NE CHANGE PAS. Le barème et son calcul (`bareme_kilometrique`, `indemnite_kilometrique_centimes`) et le forfait du
-- cadre 7 de la 2035 (`ecrire_forfait_kilometrique`) ne sont pas touchés : sans le barème de son exercice, le forfait reste
-- refusé (« Le barème kilométrique 2027 n'est pas renseigné dans l'application. »), la déclaration ne part pas sur un barème
-- provisoire. Une note SOUMISE ne change plus : la garde (`garder_note_de_frais`) compare sa ligne entière, la colonne neuve
-- comprise, et rien ne la recalcule — approuvée ou remboursée, son montant reste celui de son millésime quand le barème de son
-- année entre en base. Un BROUILLON se juge à sa soumission sur la règle du jour : le barème de son année entré entre-temps, à
-- un autre montant, le fait refuser comme hier (« Le barème kilométrique de 2027 a changé depuis l'enregistrement de la
-- note : l'enregistrer de nouveau. ») ; au même montant, il se soumet, son millésime remis à celui du jour. Aucune policy,
-- aucun droit sur une table, aucune ligne réécrite : une note d'avant la migration garde un millésime nul, qui dit le barème
-- de son année, ce qu'il était.
--
-- CE QU'ELLE POSE :
--   1. `millesime_du_bareme_des_notes(integer)`, une fonction SQL pure (immutable et stricte, comme le calcul du barème
--      qu'elle lit), exécutable par authenticated comme `indemnite_kilometrique_centimes`, jamais par l'anonyme ;
--   2. la colonne `notes_de_frais.millesime_du_bareme` (entière, nulle permise, sans défaut) et sa contrainte : nulle hors des
--      kilomètres, jamais après l'année de la dépense ; la restauration la réinsère telle (la porte du super-administrateur) ;
--   3. les deux formes d'`enregistrer_note_de_frais` (B7, quatorze paramètres, d4cbde01… ; la n° 41, quinze, 84428a94…) et
--      `soumettre_note_de_frais` (B7, 6c9be621…) remplacées, chacune à l'identique sauf le millésime — les remplacements que
--      notesDeFrais.test.ts nomme et défait pour retrouver le corps de production ; leurs droits restent, leurs commentaires
--      se récrivent.
--
-- COMMENT ELLE S'APPLIQUE : par l'outil. Aucune instruction qui retire un objet, une ligne ou un droit, ni le mot anglais de
-- la suppression, ni barre oblique inverse ni retour chariot. Sa garde de tête pose un délai d'attente de trois secondes par
-- verrou, se refuse une seconde fois, vérifie les colonnes qu'elle lit, la forme du barème, la garde de la table et les corps
-- qu'elle remplace (REPET-Q2). Indépendante des préparées de la chaîne (la n° 57 et la n° 59 ne touchent ni les notes de frais
-- ni le barème) : elle se colle avant ou après elles. Ensuite : les essais que le tableau du banc lui donne
-- (outils/preparees/tableau.json : les notes de frais, la n° 41, le refus qui libère le justificatif, le forfait kilométrique),
-- `rls.sql` (aucune policy changée), les trois contrôles de l'export ; `BAREME_DU_DERNIER_MILLESIME_PREVU` se lève dans le
-- commit qui range ce fichier dans l'export. Aucune Edge Function ne change : l'assistant ne lit pas les notes de frais, et sa
-- copie du barème sert le seul cadre 7.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  -- LE DÉLAI D'ATTENTE D'UN VERROU, POSÉ EN PREMIER : l'ajout de la colonne prend un verrou exclusif sur `notes_de_frais` et le
  -- garde jusqu'à la fin de la transaction. Sous un verrou qu'on ne lui cède pas (une note qui s'écrit, un essai), elle échoue
  -- entière au bout de trois secondes au lieu de faire attendre les écrans, et se rejoue à un moment calme.
  perform set_config('lock_timeout', '3s', true);
  if to_regprocedure('public.millesime_du_bareme_des_notes(integer)') is not null
     or exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.notes_de_frais')
                  and a.attname = 'millesime_du_bareme' and not a.attisdropped) then
    raise exception 'La migration bareme_du_dernier_millesime_publie est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les colonnes que ses corps lisent et écrivent.
  select string_agg(c.col, ', ') into v_f from (values ('nature'), ('date_depense'), ('montant_ttc'), ('distance_km'),
    ('vehicule_type'), ('puissance_fiscale'), ('electrique'), ('piece_id'), ('justificatif_au_nom_de'), ('etat'), ('version'),
    ('soumise_le'), ('modifiee_le')) as c(col)
  where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.notes_de_frais') and a.attname = c.col
                      and not a.attisdropped);
  if v_f is not null then
    raise exception 'bareme_du_dernier_millesime_publie : une colonne de notes_de_frais qu''elle lit manque (%) : relire la base.', v_f;
  end if;
  -- Le barème qu'elle lit, à sa forme (ses millésimes, une liste d'années par ligne), et son calcul, à sa signature : leurs
  -- valeurs peuvent changer d'ici son collage (le barème de 2027 entré), la règle n'en dépend pas.
  if to_regprocedure('public.indemnite_kilometrique_centimes(integer, text, integer, boolean, integer)') is null
     or pg_get_function_result(to_regprocedure('public.bareme_kilometrique()')) is distinct from
        'TABLE(annees integer[], type text, puissance_min integer, puissance_max integer, electrique boolean, borne_1 integer, coefficient_1 integer, forfait_1 integer, borne_2 integer, coefficient_2 integer, forfait_2 integer, coefficient_3 integer, forfait_3 integer)' then
    raise exception 'bareme_du_dernier_millesime_publie : le barème kilométrique ou son calcul n''a plus la forme qu''elle lit : relire la migration.';
  end if;
  -- La garde de la table, qui fige une note soumise (sa ligne entière, la colonne neuve comprise), à l'empreinte de son corps.
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.notes_de_frais'::regclass and t.tgname = 'notes_de_frais_garde'
                   and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.garder_note_de_frais()'))
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
          where p.oid = to_regprocedure('public.garder_note_de_frais()')) is distinct from '3964d0f0ddb39a1984deacf836804e83' then
    raise exception 'bareme_du_dernier_millesime_publie : la garde de notes_de_frais manque, ou n''est plus celle qui fige une note soumise : relire la migration.';
  end if;
  -- Les fonctions qu'elle remplace, aux corps que la production porte (REPET-Q2 ; les retours chariot écartés) : un autre
  -- remplaçant collé avant elle se reprend.
  select string_agg(f.nom, ', ' order by f.nom) into v_f from (values
    ('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean)', 'd4cbde011d0ee3057438f39ef39be72c'),
    ('public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)', '84428a945ce624530052020e75270d79'),
    ('public.soumettre_note_de_frais(uuid, integer)', '6c9be621e18b8b81efc94f9a11a46ffe')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'bareme_du_dernier_millesime_publie : % n''est plus celle que cette migration remplace : relire la migration avant de la coller.', v_f;
  end if;
end
$garde$;

-- ══ 1. Le millésime du barème d'une note ══════════
create function public.millesime_du_bareme_des_notes(p_annee integer) returns integer
  language sql
  immutable
  strict
  set search_path = public
as $$
  -- L'année, quand son barème est en base ; après le dernier millésime que la base tient, ce dernier ; avant le premier, ou
  -- sans barème du tout, rien. Le millésime se juge sur l'année seule : un véhicule que ce barème ne porte pas se refuse
  -- ensuite, sous lui (indemnite_kilometrique_centimes le rend nul).
  select case when bool_or(m.annee = p_annee) then p_annee
              when p_annee > max(m.annee) then max(m.annee) end
    from public.bareme_kilometrique() as b cross join lateral unnest(b.annees) as m(annee)
$$;
revoke all on function public.millesime_du_bareme_des_notes(integer) from public, anon;
grant execute on function public.millesime_du_bareme_des_notes(integer) to authenticated;
comment on function public.millesime_du_bareme_des_notes(integer) is
  'KM2027-Q1 (la préparée n° 60) : le millésime du barème kilométrique qu''applique une note de frais de kilomètres datée de p_annee — l''année, quand son barème est en base ; après le dernier millésime en base, ce dernier ; avant le premier, nul. Pour les notes seules : le forfait du cadre 7 (ecrire_forfait_kilometrique) garde le barème de son exercice, ou se refuse.';

-- ══ 2. Le millésime gardé avec la note ══════════
alter table public.notes_de_frais
  add column millesime_du_bareme integer,
  add constraint notes_de_frais_millesime_du_bareme
    check (millesime_du_bareme is null
           or (nature = 'kilometres' and millesime_du_bareme <= extract(year from date_depense)::integer));
comment on column public.notes_de_frais.millesime_du_bareme is
  'KM2027-Q1 (la préparée n° 60) : le millésime du barème kilométrique appliqué à une note de kilomètres, posé par enregistrer_note_de_frais et soumettre_note_de_frais (millesime_du_bareme_des_notes) — l''année de la dépense, ou, après le dernier millésime en base, ce dernier ; figé avec la note soumise. Nul pour une autre note, et pour une note d''avant la migration : le barème de son année.';

-- ══ 3. Enregistrer un brouillon : les deux formes ══════════
-- Le corps de production de chacune (d4cbde01… de B7, 84428a94… de la n° 41), au millésime près : sa déclaration, le
-- commentaire de l'étape 5, le calcul et ses deux refus, l'insertion et la mise à jour de la colonne.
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
  v_millesime integer;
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
  --    la base tient, jamais recopié ; après le dernier millésime qu'elle tient, ce dernier, gardé avec la note
  --    (`millesime_du_bareme`) et dit par l'écran (KM2027-Q1, la préparée n° 60) ; avant le premier, aucun (MEG2-Q8 ; B7-Q3 :
  --    le barème appliqué à la distance de la note, le cumul de l'année signalé par l'écran, jamais recalculé ici).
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
    v_millesime := public.millesime_du_bareme_des_notes(v_annee);
    v_centimes := public.indemnite_kilometrique_centimes(v_millesime, p_vehicule_type, p_puissance_fiscale, p_electrique, p_distance_km);
    if v_centimes is null then
      raise exception 'Le barème kilométrique de % n''est pas en base pour ce véhicule : rien ne se calcule à sa place.',
        coalesce(v_millesime, v_annee) using errcode = '22023';
    end if;
    if p_montant_ttc is null or p_montant_ttc * 100 <> v_centimes then
      raise exception 'Le montant des kilomètres est celui du barème de % pour cette distance et ce véhicule.', v_millesime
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
                                       montant_tva, distance_km, vehicule_type, puissance_fiscale, electrique, millesime_du_bareme, piece_id)
    values (v_id, p_dossier_id, auth.uid(), p_beneficiaire_salarie, p_date, p_nature, p_motif, p_montant_ttc,
            coalesce(p_montant_tva, 0), p_distance_km, p_vehicule_type, p_puissance_fiscale, p_electrique, v_millesime, p_piece_id)
    returning * into v_note;
  else
    perform set_config('jd.notes_de_frais', v_note.id::text, true);
    update public.notes_de_frais
       set beneficiaire_salarie = p_beneficiaire_salarie, date_depense = p_date, nature = p_nature, motif = p_motif,
           montant_ttc = p_montant_ttc, montant_tva = coalesce(p_montant_tva, 0), distance_km = p_distance_km,
           vehicule_type = p_vehicule_type, puissance_fiscale = p_puissance_fiscale, electrique = p_electrique,
           millesime_du_bareme = v_millesime, piece_id = p_piece_id, version = version + 1, modifiee_le = now()
     where id = v_note.id
    returning * into v_note;
  end if;
  perform set_config('jd.notes_de_frais', '', true);
  return v_note;
end;
$$;

comment on function public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean) is
  'Crée (p_note_id nul) ou modifie, à la version lue, un brouillon de note de frais (étape B7) : l''accès « Notes de frais » du dossier, et « Achats » en plus pour la note d''un salarié sans accès ; des kilomètres au montant du barème de l''année de la dépense — après le dernier millésime en base, de ce dernier (millesime_du_bareme_des_notes, KM2027-Q1), gardé avec la note (millesime_du_bareme) —, vérifié par indemnite_kilometrique_centimes ; le justificatif, une pièce que l''appelant a déposée dans ce dossier, encore à valider, qu''aucune autre note ne cite. Rend la note.';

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
  v_millesime integer;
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
  --    la base tient, jamais recopié ; après le dernier millésime qu'elle tient, ce dernier, gardé avec la note
  --    (`millesime_du_bareme`) et dit par l'écran (KM2027-Q1, la préparée n° 60) ; avant le premier, aucun (MEG2-Q8 ; B7-Q3 :
  --    le barème appliqué à la distance de la note, le cumul de l'année signalé par l'écran, jamais recalculé ici).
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
    v_millesime := public.millesime_du_bareme_des_notes(v_annee);
    v_centimes := public.indemnite_kilometrique_centimes(v_millesime, p_vehicule_type, p_puissance_fiscale, p_electrique, p_distance_km);
    if v_centimes is null then
      raise exception 'Le barème kilométrique de % n''est pas en base pour ce véhicule : rien ne se calcule à sa place.',
        coalesce(v_millesime, v_annee) using errcode = '22023';
    end if;
    if p_montant_ttc is null or p_montant_ttc * 100 <> v_centimes then
      raise exception 'Le montant des kilomètres est celui du barème de % pour cette distance et ce véhicule.', v_millesime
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
                                       montant_tva, distance_km, vehicule_type, puissance_fiscale, electrique, millesime_du_bareme, piece_id,
                                       justificatif_au_nom_de)
    values (v_id, p_dossier_id, auth.uid(), p_beneficiaire_salarie, p_date, p_nature, p_motif, p_montant_ttc,
            coalesce(p_montant_tva, 0), p_distance_km, p_vehicule_type, p_puissance_fiscale, p_electrique, v_millesime, p_piece_id,
            p_justificatif_au_nom_de)
    returning * into v_note;
  else
    perform set_config('jd.notes_de_frais', v_note.id::text, true);
    update public.notes_de_frais
       set beneficiaire_salarie = p_beneficiaire_salarie, date_depense = p_date, nature = p_nature, motif = p_motif,
           montant_ttc = p_montant_ttc, montant_tva = coalesce(p_montant_tva, 0), distance_km = p_distance_km,
           vehicule_type = p_vehicule_type, puissance_fiscale = p_puissance_fiscale, electrique = p_electrique,
           millesime_du_bareme = v_millesime, piece_id = p_piece_id, justificatif_au_nom_de = p_justificatif_au_nom_de, version = version + 1,
           modifiee_le = now()
     where id = v_note.id
    returning * into v_note;
  end if;
  perform set_config('jd.notes_de_frais', '', true);
  return v_note;
end;
$$;

comment on function public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text) is
  'Crée (p_note_id nul) ou modifie, à la version lue, un brouillon de note de frais (étape B7) — la forme d''hier, plus ce que la note dit de son justificatif (MANQ2-Q2 (A)) : entreprise (une facture au nom de l''entreprise), beneficiaire (un ticket, ou une facture au nom du bénéficiaire de la note), ou nul. L''accès « Notes de frais » du dossier, et « Achats » en plus pour la note d''un salarié sans accès ; des kilomètres au montant du barème de l''année de la dépense — après le dernier millésime en base, de ce dernier (millesime_du_bareme_des_notes, KM2027-Q1), gardé avec la note (millesime_du_bareme) —, sans justificatif ni rien qui en dise ; le justificatif, une pièce que l''appelant a déposée dans ce dossier, encore à valider, qu''aucune autre note ne cite. Rend la note.';

-- ══ 4. Soumettre un brouillon ══════════
-- Le corps de production (6c9be621… de B7), au millésime près : sa déclaration, le calcul et son refus, la colonne posée au
-- passage à « soumise ».
create or replace function public.soumettre_note_de_frais(p_note_id uuid, p_version_lue integer) returns public.notes_de_frais
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_note public.notes_de_frais;
  v_statut text;
  v_annee integer;
  v_millesime integer;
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
    -- KM2027-Q1 (la préparée n° 60) : le barème que la règle de l'enregistrement donne aujourd'hui ; la note soumise garde ce
    -- millésime, et son montant ne change plus quand le barème de son année entre en base.
    v_millesime := public.millesime_du_bareme_des_notes(v_annee);
    v_centimes := public.indemnite_kilometrique_centimes(v_millesime, v_note.vehicule_type, v_note.puissance_fiscale,
                                                         v_note.electrique, v_note.distance_km);
    if v_centimes is null then
      raise exception 'Le barème kilométrique de % n''est pas en base pour ce véhicule : rien ne se calcule à sa place.',
        coalesce(v_millesime, v_annee) using errcode = '22023';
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
  update public.notes_de_frais set etat = 'soumise', soumise_le = now(), millesime_du_bareme = v_millesime,
         version = version + 1, modifiee_le = now()
   where id = v_note.id
  returning * into v_note;
  perform set_config('jd.notes_de_frais', '', true);
  return v_note;
end;
$$;

comment on function public.soumettre_note_de_frais(uuid, integer) is
  'Soumet un brouillon de note de frais, à la version lue (étape B7) : son auteur, encore accès « Notes de frais » du dossier (et « Achats » pour la note d''un salarié) ; le justificatif encore à valider, ou des kilomètres au barème que donne la règle de l''enregistrement (KM2027-Q1 : après le dernier millésime en base, ce dernier), millésime gardé avec la note (millesime_du_bareme). Une note soumise ne se réécrit plus : ni son montant ni son millésime ne changent quand le barème de son année entre en base. Rend la note.';

-- ══ 5. La garde de fin ══════════
do $fin$
begin
  if not exists (select 1 from pg_proc p where p.oid = 'public.millesime_du_bareme_des_notes(integer)'::regprocedure
                  and not p.prosecdef and p.provolatile = 'i' and p.proisstrict and p.prorettype = 'integer'::regtype
                  and p.proconfig @> array['search_path=public'] and md5(replace(p.prosrc, chr(13), '')) = 'a9bbe69ca8e7605ae299c24b5dec4c2d')
     or not has_function_privilege('authenticated', 'public.millesime_du_bareme_des_notes(integer)', 'execute')
     or has_function_privilege('anon', 'public.millesime_du_bareme_des_notes(integer)', 'execute') then
    raise exception 'Garde de fin : millesime_du_bareme_des_notes n''est pas celle que la migration pose.';
  end if;
  if (select format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text
        from pg_attribute a where a.attrelid = 'public.notes_de_frais'::regclass and a.attname = 'millesime_du_bareme'
         and not a.attisdropped) is distinct from 'integer false false'
     or (select pg_get_constraintdef(c.oid) from pg_constraint c
          where c.conrelid = 'public.notes_de_frais'::regclass and c.conname = 'notes_de_frais_millesime_du_bareme')
        is distinct from 'CHECK (((millesime_du_bareme IS NULL) OR ((nature = ''kilometres''::text) AND (millesime_du_bareme <= (EXTRACT(year FROM date_depense))::integer))))' then
    raise exception 'Garde de fin : la colonne millesime_du_bareme ou sa contrainte n''est pas celle que la migration pose.';
  end if;
  if (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'enregistrer_note_de_frais') <> 2
     or not exists (select 1 from pg_proc p where p.oid = 'public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean)'::regprocedure
                      and p.prosecdef and p.proconfig @> array['search_path=public'] and p.pronargdefaults = 0
                      and md5(replace(p.prosrc, chr(13), '')) = '146112a57bbf885d81bf2f7421aaf098')
     or not has_function_privilege('authenticated', 'public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean)', 'execute')
     or has_function_privilege('anon', 'public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean)', 'execute')
     or not exists (select 1 from pg_proc p where p.oid = 'public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)'::regprocedure
                      and p.prosecdef and p.proconfig @> array['search_path=public'] and p.pronargdefaults = 0
                      and md5(replace(p.prosrc, chr(13), '')) = '666eb6da90c6087103f541ec709f4d37')
     or not has_function_privilege('authenticated', 'public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)', 'execute')
     or has_function_privilege('anon', 'public.enregistrer_note_de_frais(uuid, uuid, integer, date, text, text, numeric, numeric, text, uuid, integer, text, integer, boolean, text)', 'execute')
     or not exists (select 1 from pg_proc p where p.oid = 'public.soumettre_note_de_frais(uuid, integer)'::regprocedure
                      and p.prosecdef and p.proconfig @> array['search_path=public'] and p.pronargdefaults = 0
                      and md5(replace(p.prosrc, chr(13), '')) = '6edfd80e5f171007868d5eecec088bed')
     or not has_function_privilege('authenticated', 'public.soumettre_note_de_frais(uuid, integer)', 'execute')
     or has_function_privilege('anon', 'public.soumettre_note_de_frais(uuid, integer)', 'execute')
  then
    raise exception 'Garde de fin : les fonctions des notes de frais ne sont pas celles que la migration pose.';
  end if;
end
$fin$;

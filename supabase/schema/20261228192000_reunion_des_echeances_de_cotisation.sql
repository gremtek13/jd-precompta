-- LA RÉUNION DE DEUX ÉCHÉANCES DE COTISATION, D'UN SEUL TENANT (COURSES3-Q1 (A), réponse du cabinet du 27/12/2026). La préparée
-- n° 192 (numéro provisoire), préparée le 28/12/2026 sur une copie de réplique à 338 migrations (la dernière : 20261227085430
-- `caisse_hors_des_pieces_reglees_par_le_releve`), les corps des fonctions qu'elle appelle ou dont elle recopie la règle à
-- l'empreinte relue ce jour.
--
-- LE CONSTAT (supabase/essais/coursesADeuxSessionsEtendues.sql, C1 et C2, 25/12/2026). « Réunir » (l'onglet Cotisations, COT-Q1)
-- porte l'échéance gardée à la somme, puis retire l'autre, en deux requêtes du navigateur : la mise à jour de la gardée sur sa version
-- lue, puis `supprimer_echeance_cotisation`, qui ne prend aucune version. Rien n'attend jamais : deux gestes simultanés qui partagent
-- une échéance (E1+E2 et E2+E3, 50 € chacune) laissent 100 € pour 150 sans rien dire (C1), ou 200 € pour 150 dits « inachevée » (C2).
--
-- LA RÉPONSE DU CABINET (A) : « Une fonction en base qui réunit les deux échéances d'un seul tenant, sous leurs verrous. »
--
-- CE QU'ELLE POSE : la fonction `reunir_echeances_de_cotisation(dossier, gardée, retirée, gardée lue, retirée lue, réunie)`
-- (`security definer`), au cabinet du dossier seul (`admin_du_dossier`, avant toute lecture ; jamais le client), tout ou rien.
-- 1. LES VERROUS, DANS UN ORDRE TOTAL : le verrou partagé de la validation du dossier (celui de la garde du gel et des fonctions du
--    relevé : une validation qui l'a pris en exclusif passe d'abord, et la fonction lit sa frontière après elle), puis les deux
--    échéances `for update`, dans l'ordre de leurs identifiants — jamais la gardée d'abord : deux réunions croisées (E1 gardée et
--    E2 retirée, E2 gardée et E1 retirée) se suivent au lieu de s'attendre l'une l'autre. Deux réunions qui partagent une échéance,
--    quel que soit son rôle dans chacune, se suivent donc ; la seconde relit ce que la première a écrit, et se refuse.
-- 2. LES VERSIONS LUES : chaque échéance telle que l'écran l'a lue, sur les onze colonnes que la réunion lit ou écrit (la date, les
--    quatre montants, le marqueur prévisionnel, le paiement personnel, l'organisme, l'année payée, la nature, la part qui régularise
--    l'année d'avant), relue sous son verrou : partie ou changée depuis la lecture, rien ne s'écrit (40001). Un mouvement rapproché
--    de l'une depuis la lecture se juge sous le verrou (le refus « rapprochée ») : un rapprochement prend la clé de l'échéance, et
--    attend la fin de la réunion.
-- 3. LES REFUS DE L'ÉCRAN (`refusDeLaReunion`, src/lib/gestesDesEcheances.ts), dans son ordre et sous ses mots (l'apostrophe
--    droite, comme toute la base), en 23514 : une échéance réunie à elle-même ; pour la gardée, puis pour l'autre — figée par la
--    validation (la date du mouvement qui la paie, sinon de son paiement personnel, sinon son échéance : la règle de
--    `garder_cotisation_valide`, sous les mots d'`exercice_fige`), payée depuis le compte personnel (les mots de
--    `garder_paiement_personnel`), rapprochée d'un mouvement, prévisionnelle, de zéro euro ; un appel et un remboursement ; des
--    montants qui ne sont pas au centime ; deux organismes dits et différents ; une CSG-CRDS saisie sur l'une seulement ; une part de
--    régularisation réunie plus forte que l'appelé réuni (`cotisations_declarees_part_regularisation_bornee`).
-- 4. LA RÉUNIE QUE L'ÉCRAN A NOMMÉE (`valeursReunies`) : la fonction recompose la somme sur les échéances verrouillées, en décimaux
--    exacts, et la confronte à ce que l'écran a calculé et dit dans sa confirmation ; une autre somme, rien ne s'écrit (22023).
-- 5. L'ÉCRITURE : la gardée portée à la somme, à sa date, définitive ; l'autre retirée ; les gardes de la table jugent encore chacune
--    (le gel, le paiement personnel, la porte). Une ligne qui ne s'écrit pas ou ne se retire pas arrête tout (40001). Les effets du
--    retrait sont ceux de « Retirer » sur une échéance qu'aucun mouvement ne paie : son avis rattaché redevient libre (la clé de
--    `documents_divers`, `on delete set null`), ce que la confirmation de l'écran nomme déjà.
--
-- LES CHOIX, ET CE QUI EST ÉCARTÉ.
-- - Une fonction de plus, et non `supprimer_echeance_cotisation` qui prendrait une version : « Retirer » garde la sienne, et la
--   réunion d'hier (deux requêtes) reste jouable tant que le drapeau de l'écran est baissé (C1 et C2 en témoignent encore).
-- - La somme confrontée plutôt que calculée seule : la confirmation a nommé des montants ; la base écrit ceux-là ou rien.
-- - Les ids en paramètres, la version lue en objet : une colonne absente de l'objet se refuse (22023), jamais lue comme nulle.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune fonction existante, aucune policy, aucun moteur. Tant que le drapeau de
-- l'application (`REUNION_DES_ECHEANCES_EN_BASE_PREVUE`, src/lib/reunionDesEcheancesEnBase.ts) est baissé, rien ne l'appelle.
-- Aucune préparée de la chaîne (outils/preparees/tableau.json) ne remplace une fonction dont elle vérifie l'empreinte : elle se
-- colle dans n'importe quel ordre avec elles.
--
-- À COLLER par le cabinet, dans une transaction, avec sa ligne d'historique (supabase_migrations.schema_migrations : version, nom,
-- texte) : le corps de la fonction RETIRE une échéance (`delete from`), et `apply_migration` attend alors une confirmation qui
-- n'arrive pas (CLAUDE.md, « Quand `apply_migration` attend une confirmation… »). Elle ne retire rien d'elle-même : seule l'échéance
-- que le cabinet réunit à une autre, par ce geste. Puis : l'empreinte de l'historique vérifiée, le fichier rangé dans l'export, les
-- trois contrôles de supabase/schema/README.md, ses essais (supabase/essais/reunionDesEcheancesDeCotisation.sql, et
-- reunionDesEcheancesADeuxSessions.sql sur une réplique) rejoués sans faute, `rls.sql` rejoué, et le drapeau levé dans le même
-- commit. Son retour (supabase/preparees/retour/20261228192100_retour_reunion_des_echeances_de_cotisation.sql) retire la fonction :
-- il se colle aussi (`drop function`), le drapeau baissé d'abord.

-- ══ Garde de tête ══ Ce qu'elle suppose de la base, à l'empreinte des corps des fonctions qu'elle appelle ou dont elle recopie la règle.
do $garde$
declare
  v_f text;
begin
  perform set_config('lock_timeout', '3s', true);
  if to_regprocedure('public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)') is not null then
    raise exception 'La migration reunion_des_echeances_de_cotisation est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.cotisations_declarees') is null or to_regclass('public.lignes_bancaires') is null then
    raise exception 'reunion_des_echeances_de_cotisation : la table des échéances ou celle du relevé manque : relire la base.';
  end if;
  -- Les colonnes d'une échéance, ni plus ni moins : une colonne de plus demanderait de savoir comment elle se réunit.
  if (select string_agg(a.attname, ',' order by a.attname collate "C") from pg_attribute a
        where a.attrelid = 'public.cotisations_declarees'::regclass and a.attnum > 0 and not a.attisdropped)
     is distinct from 'annee_payee,created_at,dossier_id,echeance,id,montant_appele,montant_autres_impots,montant_csg_crds,montant_verse,nature,organisme,paiement_personnel_le,part_regularisation,previsionnel' then
    raise exception 'reunion_des_echeances_de_cotisation : les colonnes d''une échéance ne sont plus les quatorze qu''elle réunit : relire la migration contre la base.';
  end if;
  -- Ce qui cite une échéance : le relevé (un mouvement au plus, la clé unique), le brouillon et les avis ; rien d'autre.
  if (select string_agg(c.conrelid::regclass::text || '.' || a.attname || ':' || c.confdeltype::text, ',' order by c.conrelid::regclass::text collate "C")
        from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
       where c.contype = 'f' and c.confrelid = 'public.cotisations_declarees'::regclass)
     is distinct from 'documents_divers.attached_to_cotisation_id:n,ecritures_brouillon.cotisation_id:c,lignes_bancaires.cotisation_id:n'
     or not exists (select 1 from pg_constraint c where c.conrelid = 'public.lignes_bancaires'::regclass
                      and c.conname = 'lignes_bancaires_cotisation_unique' and c.contype = 'u') then
    raise exception 'reunion_des_echeances_de_cotisation : ce qui cite une échéance n''est plus ce qu''elle suppose (le relevé, un mouvement au plus ; le brouillon ; les avis) : relire la migration contre la base.';
  end if;
  -- Les contraintes dont elle redit le refus ou suppose la forme : la borne de la part, sa nature, la liste des organismes (leurs
  -- noms, qu'elle écrit dans un refus).
  if (select string_agg(c.conname || '=' || pg_get_constraintdef(c.oid), ' | ' order by c.conname collate "C") from pg_constraint c
       where c.conrelid = 'public.cotisations_declarees'::regclass
         and c.conname in ('cotisations_declarees_part_regularisation_bornee', 'cotisations_declarees_part_regularisation_nature',
                           'cotisations_declarees_organisme_liste'))
     is distinct from 'cotisations_declarees_organisme_liste=CHECK ((organisme = ANY (ARRAY[''urssaf''::text, ''carmf''::text, ''carcdsf''::text, ''carpimko''::text, ''cavp''::text, ''carpv''::text, ''cavec''::text, ''cavom''::text, ''cavamac''::text, ''cipav''::text, ''cprn''::text, ''cnbf''::text]))) | cotisations_declarees_part_regularisation_bornee=CHECK (((part_regularisation IS NULL) OR ((part_regularisation <> (0)::numeric) AND (abs(part_regularisation) <= abs(montant_appele))))) | cotisations_declarees_part_regularisation_nature=CHECK (((part_regularisation IS NULL) OR ((nature IS NOT NULL) AND (nature = ANY (ARRAY[''provisionnelle''::text, ''acompte''::text])) AND (annee_payee IS NOT NULL))))' then
    raise exception 'reunion_des_echeances_de_cotisation : la borne de la part de régularisation, sa nature ou la liste des organismes a changé : relire la migration contre la base.';
  end if;
  -- Les fonctions qu'elle appelle, et celles dont elle recopie la règle ou les mots, à l'empreinte de leur corps (les retours
  -- chariot écartés), relevées le 28/12/2026 sur la copie de réplique à 338 migrations.
  for v_f in select x.f from (values
      ('admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
      ('cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
      ('frontiere_validation(uuid)', '24a04846471ec5e8cdbae6f3b9f4a2e8'),
      ('exercice_fige(uuid,integer)', 'b70cbdd4a870f5e17e8e4c6851506bdc'),
      -- Le gel d'une échéance (la date qui la fige), recopié ; il juge encore l'écriture et le retrait.
      ('garder_cotisation_valide()', '1b004781ac05f71798e2ebc43b5e71c3'),
      -- Les mots du paiement personnel, recopiés ; la garde juge encore l'écriture.
      ('garder_paiement_personnel()', '6419de487f2f90f7f9e5a5b59a689c09'),
      -- La porte, que ses écritures passent hors de la RLS.
      ('acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8')) as x(f, empreinte)
    where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || x.f))
          is distinct from x.empreinte
  loop
    raise exception 'La fonction % n''est plus celle que cette migration suppose : relire la migration contre la base avant de l''appliquer.', v_f;
  end loop;
end
$garde$;

-- ══ 1. La fonction ══
create function public.reunir_echeances_de_cotisation(
  p_dossier_id uuid, p_gardee_id uuid, p_retiree_id uuid, p_gardee_lue jsonb, p_retiree_lue jsonb, p_reunie jsonb)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Les colonnes qu'une version lue porte, et celles de la réunie (src/lib/reunionDesEcheancesEnBase.ts les redit).
  c_lues constant text[] := array['echeance', 'montant_appele', 'montant_verse', 'montant_csg_crds', 'previsionnel',
    'paiement_personnel_le', 'organisme', 'annee_payee', 'nature', 'part_regularisation', 'montant_autres_impots'];
  c_reunie constant text[] := array['echeance', 'montant_appele', 'montant_verse', 'montant_csg_crds', 'previsionnel',
    'organisme', 'annee_payee', 'nature', 'part_regularisation', 'montant_autres_impots'];
  v_g public.cotisations_declarees%rowtype;
  v_r public.cotisations_declarees%rowtype;
  v_c public.cotisations_declarees%rowtype;
  v_lue jsonb;
  v_frontiere date;
  v_paye boolean;
  v_date_mouvement date;
  v_montant_mouvement numeric;
  v_date date;
  v_appele numeric;
  v_verse numeric;
  v_csg numeric;
  v_organisme text;
  v_annee integer;
  v_nature text;
  v_part numeric;
  v_impots numeric;
  v_nb integer;
begin
  -- 0. Le cabinet du dossier seul, avant toute lecture.
  if p_dossier_id is null or not coalesce(admin_du_dossier(p_dossier_id), false) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  if p_gardee_id is null or p_retiree_id is null
     or jsonb_typeof(p_gardee_lue) is distinct from 'object' or jsonb_typeof(p_retiree_lue) is distinct from 'object'
     or jsonb_typeof(p_reunie) is distinct from 'object'
     or not (p_gardee_lue ?& c_lues) or not (p_retiree_lue ?& c_lues) or not (p_reunie ?& c_reunie) then
    raise exception 'La réunion ne porte pas les deux échéances telles que l''écran les a lues, ni la somme qu''il a nommée : rechargez la page.'
      using errcode = '22023';
  end if;
  if p_gardee_id = p_retiree_id then
    raise exception 'Une échéance ne se réunit pas à elle-même.' using errcode = '23514';
  end if;

  -- 1. Les verrous : celui de la validation du dossier, partagé, puis les deux échéances dans l'ordre de leurs identifiants.
  perform pg_advisory_xact_lock_shared(cle_validation(p_dossier_id));
  select * into v_c from public.cotisations_declarees c
   where c.id = least(p_gardee_id, p_retiree_id) and c.dossier_id = p_dossier_id for update;
  if found then
    if v_c.id = p_gardee_id then v_g := v_c; else v_r := v_c; end if;
  end if;
  select * into v_c from public.cotisations_declarees c
   where c.id = greatest(p_gardee_id, p_retiree_id) and c.dossier_id = p_dossier_id for update;
  if found then
    if v_c.id = p_gardee_id then v_g := v_c; else v_r := v_c; end if;
  end if;

  -- 2. Les versions lues : la gardée, puis l'autre.
  for i in 1 .. 2 loop
    if i = 1 then v_c := v_g; v_lue := p_gardee_lue; else v_c := v_r; v_lue := p_retiree_lue; end if;
    if v_c.id is null then
      raise exception 'L''échéance du % a été retirée depuis la lecture de la liste : relisez la liste.',
        regexp_replace(coalesce(v_lue ->> 'echeance', ''), '^(\d{4})-(\d{2})-(\d{2})$', '\3/\2/\1') using errcode = '40001';
    end if;
    if jsonb_build_object('echeance', v_c.echeance, 'montant_appele', v_c.montant_appele, 'montant_verse', v_c.montant_verse,
         'montant_csg_crds', v_c.montant_csg_crds, 'previsionnel', v_c.previsionnel,
         'paiement_personnel_le', v_c.paiement_personnel_le, 'organisme', v_c.organisme, 'annee_payee', v_c.annee_payee,
         'nature', v_c.nature, 'part_regularisation', v_c.part_regularisation, 'montant_autres_impots', v_c.montant_autres_impots)
       is distinct from (select jsonb_object_agg(k, v_lue -> k) from unnest(c_lues) k) then
      raise exception 'L''échéance du % a changé depuis la lecture de la liste : relisez-la, puis recommencez.',
        to_char(v_c.echeance, 'DD/MM/YYYY') using errcode = '40001';
    end if;
  end loop;

  -- 3. Les refus de l'écran, dans son ordre. Ce qui empêche chacune de se réunir : la gardée, puis l'autre.
  v_frontiere := frontiere_validation(p_dossier_id);
  for i in 1 .. 2 loop
    if i = 1 then v_c := v_g; else v_c := v_r; end if;
    select l.date, l.montant into v_date_mouvement, v_montant_mouvement from public.lignes_bancaires l where l.cotisation_id = v_c.id;
    v_paye := found;
    v_date := case when v_paye then v_date_mouvement else coalesce(v_c.paiement_personnel_le, v_c.echeance) end;
    if v_frontiere is not null and v_date <= v_frontiere then
      raise exception 'L''échéance du % : % : cette échéance ne change plus.', to_char(v_c.echeance, 'DD/MM/YYYY'),
        exercice_fige(p_dossier_id, extract(year from v_date)::integer) using errcode = '23514';
    end if;
    if v_c.paiement_personnel_le is not null then
      raise exception 'L''échéance du % : Cette échéance est payée depuis le compte personnel, le % : ni ses montants ni son dossier ne changent tant que ce paiement n''est pas retiré.',
        to_char(v_c.echeance, 'DD/MM/YYYY'), to_char(v_c.paiement_personnel_le, 'DD/MM/YYYY') using errcode = '23514';
    end if;
    if v_paye then
      raise exception 'L''échéance du % : Elle est rapprochée du % du % : une échéance rapprochée ne se réunit pas — portez-la à la somme avec « Modifier », puis retirez l''autre.',
        to_char(v_c.echeance, 'DD/MM/YYYY'), case when v_montant_mouvement > 0 then 'remboursement' else 'prélèvement' end,
        to_char(v_date_mouvement, 'DD/MM/YYYY') using errcode = '23514';
    end if;
    if v_c.previsionnel then
      raise exception 'L''échéance du % : Une échéance prévisionnelle ne se réunit pas : l''appel définitif la remplace d''abord.',
        to_char(v_c.echeance, 'DD/MM/YYYY') using errcode = '23514';
    end if;
    if coalesce(v_c.montant_verse, v_c.montant_appele) = 0 then
      raise exception 'L''échéance du % : Une échéance de zéro euro n''a rien à réunir.', to_char(v_c.echeance, 'DD/MM/YYYY')
        using errcode = '23514';
    end if;
  end loop;
  if sign(coalesce(v_g.montant_verse, v_g.montant_appele)) <> sign(coalesce(v_r.montant_verse, v_r.montant_appele)) then
    raise exception 'Un appel et un remboursement ne se réunissent pas.' using errcode = '23514';
  end if;
  for i in 1 .. 2 loop
    if i = 1 then v_c := v_g; else v_c := v_r; end if;
    if exists (select 1 from unnest(array[v_c.montant_appele, v_c.montant_verse, v_c.montant_csg_crds, v_c.montant_autres_impots]) m
                where m is not null and m <> round(m, 2)) then
      raise exception 'Les montants de l''échéance du % ne sont pas au centime : corrigez-les avec « Modifier ».',
        to_char(v_c.echeance, 'DD/MM/YYYY') using errcode = '23514';
    end if;
  end loop;
  if v_g.organisme is not null and v_r.organisme is not null and v_g.organisme <> v_r.organisme then
    raise exception 'Ces deux échéances ne viennent pas du même organisme (%, %) : un prélèvement n''en paie qu''un.',
      case when v_g.organisme = 'urssaf' then 'Urssaf' else upper(v_g.organisme) end,
      case when v_r.organisme = 'urssaf' then 'Urssaf' else upper(v_r.organisme) end using errcode = '23514';
  end if;
  if (v_g.montant_csg_crds is null) <> (v_r.montant_csg_crds is null) then
    raise exception 'La CSG-CRDS de l''échéance du % n''est pas saisie : saisissez-la avec « Modifier » (0 si l''organisme n''en prélève pas), puis réunissez.',
      to_char(case when v_g.montant_csg_crds is null then v_g.echeance else v_r.echeance end, 'DD/MM/YYYY') using errcode = '23514';
  end if;

  -- 4. La réunie, recomposée (la règle de `valeursReunies`) : les sommes ; ce que les deux disent à l'identique ; la part, la
  --    somme des deux quand la réunie garde une nature qui en porte et une année ; les autres impôts, la somme des deux.
  v_appele := v_g.montant_appele + v_r.montant_appele;
  v_verse := case when v_g.montant_verse is null and v_r.montant_verse is null then null
                  else coalesce(v_g.montant_verse, v_g.montant_appele) + coalesce(v_r.montant_verse, v_r.montant_appele) end;
  v_csg := case when v_g.montant_csg_crds is null or v_r.montant_csg_crds is null then null
                else abs(v_g.montant_csg_crds) + abs(v_r.montant_csg_crds) end;
  v_organisme := case when v_g.organisme = v_r.organisme then v_g.organisme end;
  v_annee := case when v_g.annee_payee = v_r.annee_payee then v_g.annee_payee end;
  v_nature := case when v_g.nature = v_r.nature then v_g.nature end;
  v_part := case when v_nature in ('provisionnelle', 'acompte') and v_annee is not null
                  and coalesce(v_g.part_regularisation, 0) + coalesce(v_r.part_regularisation, 0) <> 0
                 then coalesce(v_g.part_regularisation, 0) + coalesce(v_r.part_regularisation, 0) end;
  v_impots := nullif(abs(coalesce(v_g.montant_autres_impots, 0)) + abs(coalesce(v_r.montant_autres_impots, 0)), 0);
  if v_part is not null and abs(v_part) > abs(v_appele) then
    raise exception 'La part de régularisation réunie (% €) dépasserait le montant appelé réuni (% €) : corrigez les parts avec « Modifier », puis réunissez.',
      replace(to_char(abs(v_part), 'FM999999999990.00'), '.', ','), replace(to_char(abs(v_appele), 'FM999999999990.00'), '.', ',')
      using errcode = '23514';
  end if;
  if jsonb_build_object('echeance', v_g.echeance, 'montant_appele', v_appele, 'montant_verse', v_verse, 'montant_csg_crds', v_csg,
       'previsionnel', false, 'organisme', v_organisme, 'annee_payee', v_annee, 'nature', v_nature,
       'part_regularisation', v_part, 'montant_autres_impots', v_impots)
     is distinct from (select jsonb_object_agg(k, p_reunie -> k) from unnest(c_reunie) k) then
    raise exception 'La somme que l''écran a nommée n''est pas celle des deux échéances : rien n''a été réuni. Rechargez la page, puis recommencez.'
      using errcode = '22023';
  end if;

  -- 5. L'écriture : la gardée portée à la somme, puis l'autre retirée ; les gardes de la table jugent encore chacune.
  update public.cotisations_declarees
     set montant_appele = v_appele, montant_verse = v_verse, montant_csg_crds = v_csg, previsionnel = false,
         organisme = v_organisme, annee_payee = v_annee, nature = v_nature, part_regularisation = v_part,
         montant_autres_impots = v_impots
   where id = v_g.id and dossier_id = p_dossier_id;
  get diagnostics v_nb = row_count;
  if v_nb <> 1 then
    raise exception 'L''échéance du % a changé depuis la lecture de la liste : relisez-la, puis recommencez.',
      to_char(v_g.echeance, 'DD/MM/YYYY') using errcode = '40001';
  end if;
  delete from public.cotisations_declarees where id = v_r.id and dossier_id = p_dossier_id;
  get diagnostics v_nb = row_count;
  if v_nb <> 1 then
    raise exception 'L''échéance du % a été retirée depuis la lecture de la liste : relisez la liste.',
      to_char(v_r.echeance, 'DD/MM/YYYY') using errcode = '40001';
  end if;
  return v_g.id;
end
$$;

revoke all on function public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb) from public, anon;
grant execute on function public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb) to authenticated;

comment on function public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb) is
  'COURSES3-Q1 (A), préparée n° 192 : réunit, d''un seul tenant et par le cabinet du dossier seul, deux échéances de cotisation qu''aucun mouvement ne paie — la gardée portée à la somme, l''autre retirée —, sous le verrou partagé de la validation puis les deux échéances dans l''ordre de leurs identifiants, telles que l''écran les a lues, sous les refus de l''écran (refusDeLaReunion) et sur la somme qu''il a nommée.';

-- ══ Garde de fin ══ Ce qu'elle a posé, relu.
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)')) is distinct from 'faad3ec4834e27d7f890786bbbceeb7d' then
    raise exception 'reunion_des_echeances_de_cotisation : la fonction posée n''est pas celle de la migration.';
  end if;
  if not (select p.prosecdef and p.proconfig = array['search_path=public'] and p.prorettype = 'uuid'::regtype
                 and has_function_privilege('authenticated', p.oid, 'execute')
                 and not has_function_privilege('anon', p.oid, 'execute')
                 and not exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
            from pg_proc p where p.oid = 'public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)'::regprocedure) then
    raise exception 'reunion_des_echeances_de_cotisation : la fonction n''est pas en definer, ou ses droits ne sont pas ceux de la migration.';
  end if;
  if obj_description('public.reunir_echeances_de_cotisation(uuid, uuid, uuid, jsonb, jsonb, jsonb)'::regprocedure, 'pg_proc') not like 'COURSES3-Q1 (A)%' then
    raise exception 'reunion_des_echeances_de_cotisation : le commentaire de la fonction manque.';
  end if;
end
$fin$;

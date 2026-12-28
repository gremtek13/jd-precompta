-- PATIENTSQL-Q5 (A) — LES REFUS DES FACTURES REPRISES NE LES NOMMENT PLUS PAR LEUR NUMÉRO (la préparée n° 216,
-- `refus_sans_numero_des_reprises`). PRÉPARÉE le 28/12/2026, PAS APPLIQUÉE : la réponse du cabinet (PATIENTSQL-Q5 (A), « une
-- préparée de plus, de la même famille, pour les onze ; les autres relevés un par un ensuite ») l'appelle, son application
-- attend le oui du cabinet sur sa fiche (REFUSSANSREPRISE2-migration). Le retour :
-- supabase/preparees/retour/20261228216100_retour_refus_sans_numero_des_reprises.sql ; l'essai :
-- supabase/essais/refusSansNumeroDesReprises.sql (réplique seule) ; le module qui nomme la facture reprise à l'écran comme la
-- base : src/lib/factureRepriseSansSonNumero.ts (le drapeau `REFUS_SANS_NUMERO_DES_REPRISES_EN_BASE`, baissé jusqu'à
-- l'application), qu'emploie la fenêtre des encaissements, seule à redire avant le clic trois de ces refus
-- (lib/encaissementsFactures.ts) ; le texte confronté à l'export, à l'essai et à l'écran :
-- src/lib/refusSansNumeroDesReprises.test.ts.
--
-- CE QU'ELLE CORRIGE. Le numéro d'une facture REPRISE est le texte libre que l'ancien logiciel lui donnait (l'import le garde
-- tel quel, trente-cinq caractères au plus) : chez un praticien, il peut porter le nom d'un patient (« DUPONT Jean 1 », établi
-- sur une copie de la réplique). La n° 205 le retire de huit refus ; hors d'elle, onze refus de quatre fonctions le citent
-- encore. Un refus part à l'appelant, et aussi au journal de la base : une ERROR, son message entier, que Supabase garde et que
-- l'outil des journaux relit (`query_logs`) (code pénal, art. 226-13 ; RGPD, art. 5, 1, c, la minimisation ; le FEC le tait
-- déjà). Une facture faite dans l'application garde son numéro (la série du dossier, que la base pose) : dans ces refus, l'avoir
-- de l'application et la facture de l'application qui continue la série gardent le leur.
--
-- CE QU'ELLE POSE, rien d'autre : quatre fonctions remplacées, chacune au corps de la production au caractère près, sauf la
-- valeur qui nommait la facture reprise (ou l'avoir repris) :
--   - `garder_factures_reprises` (la garde des factures reprises, deux refus : sa suppression, sa modification) : md5 0279817a…
--     (supabase/schema/20261110143033_numerotation_continue.sql) ;
--   - `garder_lignes_des_factures_reprises` (la garde de leurs lignes, deux refus : changées ou retirées, ajoutées) : md5
--     aec1413d… (supabase/schema/20261110143020_factures_importees.sql) ;
--   - `retirer_import` (le retrait d'un import de factures, quatre refus : un encaissement, un avoir de l'application, un avoir
--     repris d'un autre import — nommé de même —, la série que l'application a continuée) : md5 80996ae4… (le même fichier) ;
--   - `enregistrer_encaissement` (l'encaissement d'une facture reprise, trois refus : elle mêle biens et services, il se date
--     d'avant la reprise, sa pièce citée a reçu plus que l'import n'en déclare, sur plusieurs taux) : md5 4eac3326…
--     (supabase/schema/20261115075201_recu_par_la_piece_citee.sql).
-- La facture reprise s'y nomme comme la n° 205 la nomme : par sa DATE D'ÉMISSION (« du JJ/MM/AAAA » ; la colonne est non
-- nulle, « sans date » ne se dit jamais), suivie de son MONTANT TTC entre parenthèses quand il n'est pas zéro (« (120,00 €) »,
-- précédé du moins typographique s'il est négatif, celui d'un avoir) — « La facture du 01/02/2026 (120,00 €) est reprise de
-- l'ancien logiciel : ses lignes ne changent pas. » Le nom se compose là où le numéro se lisait (la sélection qui le portait, ou
-- la valeur du refus), de la ligne déjà lue : aucune lecture de plus ; les tris et les filtres sur le numéro restent, et la
-- facture que chaque refus retient est celle d'hier. Aucun message ne change de mots : seule la valeur ; mêmes codes, même
-- ordre. Le numéro d'une reprise que l'application continue a la forme d'une série (`^[FA][0-9]{4}-[0-9]+$`, le filtre de ce
-- refus) : il ne porte pas de nom, mais se nomme de même, pour que la famille n'en cite plus aucun. Les droits d'exécution,
-- `security definer`, le chemin de recherche, le propriétaire, le commentaire et les déclencheurs de chaque fonction restent
-- (`create or replace`) ; la garde de fin les relit.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune colonne, aucune donnée, aucune policy, aucun droit, aucun déclencheur ; aucun
-- autre refus ; ce que chaque fonction accepte, écrit et retire est ce qu'elle acceptait, écrivait et retirait hier. D'autres
-- refus citent encore le numéro d'une facture reprise (l'avoir d'une reprise dans `enregistrer_facture`, la numérotation qui
-- continue), celui d'une facture qui peut être une reprise ou une facture de l'application, ou les numéros du fichier qu'on
-- importe : « les autres relevés un par un ensuite » (PATIENTSQL-Q5 (A)), hors d'elle.
--
-- COMMENT ELLE S'APPLIQUE : À COLLER, dans une transaction, avec sa ligne d'historique — le corps de `retirer_import` retire des
-- lignes (le mot de la suppression), et le mot retient l'outil, comme pour la n° 140. Une seule migration : rien ne s'y écrit
-- que l'outil passerait et que le collage ne passe pas. Indépendante des autres préparées : aucune ne remplace ces quatre
-- fonctions (la 128, la 131, la 140, la 141, la 142, la 204 et la 205 comprises) ; l'ordre est libre. VERSION PROVISOIRE : le
-- fichier prendra la version que portera sa ligne d'historique. Le jour du oui, dans le même commit : le drapeau
-- `REFUS_SANS_NUMERO_DES_REPRISES_EN_BASE` se lève et le fichier entre dans supabase/schema/ ; puis son essai, et ceux qui
-- suivent les mots que la base porte (facturesImportees, encaissementsDesReprises, recuParLaPieceCitee) se rejouent, et les trois
-- contrôles de l'export ; `rls.sql` n'est pas touché (aucune policy).
--
-- SON RETOUR rend les quatre corps de la production (le numéro de la facture reprise), à coller aussi ; le drapeau se baisse
-- d'abord.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  -- Déjà en base : une des quatre fonctions porte le corps que cette migration pose.
  if exists (select 1 from (values
    ('enregistrer_encaissement(uuid, uuid, date, numeric, text, uuid, jsonb)', 'f3ae6cf184912f829ee87e532053efd8'),
    ('garder_factures_reprises()', '8c95d7b7b3109f49d11a9004dfeef33a'),
    ('garder_lignes_des_factures_reprises()', '7794ee18bb3216b680a7bf81dc564941'),
    ('retirer_import(uuid, uuid)', 'cacd10ecb2b130bc51ccc2aad55ad03f')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) = c.empreinte) then
    raise exception 'La migration refus_sans_numero_des_reprises est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les colonnes que les corps neufs lisent : la date d'émission et le montant TTC d'une facture.
  select string_agg(c.tab || '.' || c.col, ', ') into v_f from (values
    ('public.factures_emises', 'date_emission'), ('public.factures_emises', 'montant_ttc')
  ) as c(tab, col)
  where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass(c.tab) and a.attname = c.col and not a.attisdropped);
  if v_f is not null then
    raise exception 'refus_sans_numero_des_reprises : une colonne qu''elle lit manque (%) : relire la base.', v_f;
  end if;
  -- Les quatre fonctions qu'elle remplace, aux corps que la production porte (REPET-Q2), les retours chariot écartés. Un autre
  -- remplaçant collé avant elle se reprend.
  select string_agg(c.f, ', ' order by c.f) into v_f from (values
    ('enregistrer_encaissement(uuid, uuid, date, numeric, text, uuid, jsonb)', '4eac3326dfb077ade4ddade6c2efdbd1'),
    ('garder_factures_reprises()', '0279817aa28a725d82f2661a5d0150ab'),
    ('garder_lignes_des_factures_reprises()', 'aec1413ddc51c8c91ceef395849efab2'),
    ('retirer_import(uuid, uuid)', '80996ae447e3ac734e14e266332948fb')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) is distinct from c.empreinte;
  if v_f is not null then
    raise exception 'refus_sans_numero_des_reprises : % n''est plus ce que cette migration remplace (le corps de la production) : relire la migration avant de la coller.', v_f;
  end if;
end
$garde$;

-- ══ 1. La garde des factures reprises : sa suppression, sa modification ══════════
-- Le corps de production (0279817a…, supabase/schema/20261110143033_numerotation_continue.sql), ses deux refus
-- nommant la facture reprise autrement ; son déclencheur (`factures_emises_figees_reprises`) et ses droits (personne ne
-- l'exécute) restent.
create or replace function public.garder_factures_reprises() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_lot uuid;
begin
  if tg_op = 'DELETE' then
    if old.statut = 'importee' then
      if not exists (select 1 from public.dossiers where id = old.dossier_id) then
        return old;
      end if;
      select fi.import_id into v_lot from public.factures_importees fi where fi.facture_id = old.id;
      if v_lot is null or coalesce(current_setting('jd.retrait_import', true), '') is distinct from v_lot::text then
        -- La facture reprise se nomme dans ses refus par sa date d'émission et son montant TTC, comme la pièce, jamais par son
        -- numéro (refus_sans_numero_des_reprises, la préparée n° 216, PATIENTSQL-Q5) : ce numéro est un texte libre de l'ancien
        -- logiciel, qui peut porter le nom d'un patient, et un refus part aussi au journal de la base.
        raise exception 'La facture % est reprise de l''ancien logiciel : elle ne se supprime que par le retrait de son import, en entier (retirer_import).',
          case when old.date_emission is null then 'sans date' else 'du ' || to_char(old.date_emission, 'DD/MM/YYYY') end
            || case when coalesce(old.montant_ttc, 0) = 0 then '' else ' (' || case when old.montant_ttc < 0 then '−' else '' end
            || replace(to_char(abs(old.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end using errcode = '23514';
      end if;
    end if;
    return old;
  end if;

  if tg_op = 'INSERT' then
    if new.statut = 'importee'
       and coalesce(current_setting('jd.import_facture', true), '') is distinct from new.id::text
       and not public.restauration_des_factures(new.dossier_id) then
      raise exception 'Une facture reprise ne naît que par importer_factures, qui la juge.' using errcode = '42501';
    end if;
    return new;
  end if;

  if old.statut = 'importee' then
    if to_jsonb(new) is distinct from to_jsonb(old) then
      -- La facture reprise, nommée de même (refus_sans_numero_des_reprises, la préparée n° 216).
      raise exception 'La facture % est reprise de l''ancien logiciel : elle ne se modifie pas. Une reprise fausse se retire en entier (retirer_import), tant que rien ne s''y rattache.',
        case when old.date_emission is null then 'sans date' else 'du ' || to_char(old.date_emission, 'DD/MM/YYYY') end
          || case when coalesce(old.montant_ttc, 0) = 0 then '' else ' (' || case when old.montant_ttc < 0 then '−' else '' end
          || replace(to_char(abs(old.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end using errcode = '23514';
    end if;
    return new;
  end if;
  if new.statut = 'importee' then
    raise exception 'Une facture ne devient pas une facture reprise : celle-ci naît par importer_factures.' using errcode = '42501';
  end if;
  return new;
end
$$;

-- ══ 2. La garde de leurs lignes : changées ou retirées, ajoutées ══════════
-- Le corps de production (aec1413d…, supabase/schema/20261110143020_factures_importees.sql), ses deux
-- sélections qui lisaient le numéro de la facture reprise remplacées ; son déclencheur (`facture_lignes_figees_reprises`) et
-- ses droits restent.
create or replace function public.garder_lignes_des_factures_reprises() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_numero text;
  v_statut text;
  v_dossier uuid;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    -- Une ligne qui part avec sa facture (son retrait, son dossier) ne la trouve plus : la cascade passe.
    -- La facture reprise se nomme dans ses refus par sa date d'émission et son montant TTC, comme la pièce, jamais par son
    -- numéro (refus_sans_numero_des_reprises, la préparée n° 216, PATIENTSQL-Q5) : ce numéro est un texte libre de l'ancien
    -- logiciel, qui peut porter le nom d'un patient, et un refus part aussi au journal de la base.
    select case when f.date_emission is null then 'sans date' else 'du ' || to_char(f.date_emission, 'DD/MM/YYYY') end
           || case when coalesce(f.montant_ttc, 0) = 0 then '' else ' (' || case when f.montant_ttc < 0 then '−' else '' end
           || replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
           f.statut
      into v_numero, v_statut from public.factures_emises f where f.id = old.facture_id;
    if v_statut = 'importee' then
      raise exception 'La facture % est reprise de l''ancien logiciel : ses lignes ne changent pas.', v_numero
        using errcode = '23514';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
  end if;
  -- La facture reprise, nommée de même (refus_sans_numero_des_reprises, la préparée n° 216).
  select case when f.date_emission is null then 'sans date' else 'du ' || to_char(f.date_emission, 'DD/MM/YYYY') end
         || case when coalesce(f.montant_ttc, 0) = 0 then '' else ' (' || case when f.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
         f.statut, f.dossier_id into v_numero, v_statut, v_dossier
    from public.factures_emises f where f.id = new.facture_id;
  if v_statut = 'importee'
     and not (tg_op = 'INSERT'
              and (coalesce(current_setting('jd.import_facture', true), '') = new.facture_id::text
                   or public.restauration_des_factures(v_dossier))) then
    raise exception 'La facture % est reprise de l''ancien logiciel : ses lignes ne changent pas.', v_numero
      using errcode = '23514';
  end if;
  return new;
end
$$;

-- ══ 3. Le retrait d'un import de factures : ce qui le retient ══════════
-- Le corps de production (80996ae4…, supabase/schema/20261110143020_factures_importees.sql), ses quatre sélections
-- qui lisaient le numéro d'une facture reprise remplacées, leurs tris et leurs filtres inchangés ; ses droits (`authenticated`
-- l'exécute) et son commentaire restent.
create or replace function public.retirer_import(p_dossier_id uuid, p_import_id uuid) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_texte text;
  v_texte2 text;
  v_nombre integer;
  v_factures integer;
begin
  if p_dossier_id is null or not public.admin_du_dossier(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  perform 1 from public.dossiers d where d.id = p_dossier_id for update;
  perform 1 from public.imports_factures l where l.id = p_import_id and l.dossier_id = p_dossier_id for update;
  if not found then
    raise exception 'Cet import de factures n''existe pas dans ce dossier.' using errcode = '22023';
  end if;
  -- Ce qui s'y rattache le retient : un encaissement, un avoir de l'application ou d'un autre import, une facture que
  -- l'application a validée dans une série qu'il continue (retirer un numéro déjà suivi creuserait un trou).
  -- La facture reprise se nomme dans ses refus par sa date d'émission et son montant TTC, comme la pièce, jamais par son
  -- numéro (refus_sans_numero_des_reprises, la préparée n° 216, PATIENTSQL-Q5) : ce numéro est un texte libre de l'ancien
  -- logiciel, qui peut porter le nom d'un patient, et un refus part aussi au journal de la base.
  select case when f.date_emission is null then 'sans date' else 'du ' || to_char(f.date_emission, 'DD/MM/YYYY') end
         || case when coalesce(f.montant_ttc, 0) = 0 then '' else ' (' || case when f.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end into v_texte
    from public.factures_importees fi
    join public.factures_emises f on f.id = fi.facture_id
   where fi.import_id = p_import_id
     and exists (select 1 from public.encaissements_factures e where e.facture_id = f.id)
   order by f.numero collate "C" limit 1;
  if v_texte is not null then
    raise exception 'La facture reprise % a un encaissement : son import ne se retire plus.', v_texte using errcode = '23514';
  end if;
  -- Nommée de même ; l'avoir de l'application garde son numéro (refus_sans_numero_des_reprises, la préparée n° 216).
  select case when f.date_emission is null then 'sans date' else 'du ' || to_char(f.date_emission, 'DD/MM/YYYY') end
         || case when coalesce(f.montant_ttc, 0) = 0 then '' else ' (' || case when f.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end, a.numero into v_texte, v_texte2
    from public.factures_importees fi
    join public.factures_emises f on f.id = fi.facture_id
    join public.factures_emises a on a.facture_origine_id = f.id
   where fi.import_id = p_import_id
   order by f.numero collate "C", a.numero collate "C" limit 1;
  if v_texte is not null then
    raise exception 'La facture reprise % a un avoir de l''application (%) : son import ne se retire plus.', v_texte, v_texte2
      using errcode = '23514';
  end if;
  -- La facture reprise et l'avoir repris qui la crédite, nommés de même (refus_sans_numero_des_reprises, la préparée n° 216).
  select case when f.date_emission is null then 'sans date' else 'du ' || to_char(f.date_emission, 'DD/MM/YYYY') end
         || case when coalesce(f.montant_ttc, 0) = 0 then '' else ' (' || case when f.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
         case when a.date_emission is null then 'sans date' else 'du ' || to_char(a.date_emission, 'DD/MM/YYYY') end
         || case when coalesce(a.montant_ttc, 0) = 0 then '' else ' (' || case when a.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(a.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end into v_texte, v_texte2
    from public.factures_importees fi
    join public.factures_emises f on f.id = fi.facture_id
    join public.factures_importees ai on ai.origine_id = f.id and ai.import_id <> p_import_id
    join public.factures_emises a on a.id = ai.facture_id
   where fi.import_id = p_import_id
   order by f.numero collate "C", a.numero collate "C" limit 1;
  if v_texte is not null then
    raise exception 'La facture reprise % est créditée par l''avoir repris %, d''un autre import : celui-ci se retire d''abord.', v_texte,
      v_texte2 using errcode = '23514';
  end if;
  -- Nommée de même ; la facture de l'application garde son numéro (refus_sans_numero_des_reprises, la préparée n° 216).
  select case when f.date_emission is null then 'sans date' else 'du ' || to_char(f.date_emission, 'DD/MM/YYYY') end
         || case when coalesce(f.montant_ttc, 0) = 0 then '' else ' (' || case when f.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end, v.numero into v_texte, v_texte2
    from public.factures_importees fi
    join public.factures_emises f on f.id = fi.facture_id
    join public.factures_emises v on v.dossier_id = f.dossier_id and v.statut = 'validee'
                                 and split_part(v.numero, '-', 1) = split_part(f.numero, '-', 1)
   where fi.import_id = p_import_id and f.numero ~ '^[FA][0-9]{4}-[0-9]+$'
   order by f.numero collate "C", v.numero collate "C" limit 1;
  if v_texte is not null then
    raise exception 'L''application a continué la série de la facture reprise % (la facture %) : son import ne se retire plus, il y creuserait un trou.',
      v_texte, v_texte2 using errcode = '23514';
  end if;
  -- Les avoirs d'abord, puis les factures qu'ils créditent : la clé de l'avoir vers sa facture (`origine_id`, sans action)
  -- ne voit jamais une facture partie avant son avoir.
  perform set_config('jd.retrait_import', p_import_id::text, true);
  delete from public.factures_emises f
   where f.type = 'avoir'
     and f.id in (select fi.facture_id from public.factures_importees fi where fi.import_id = p_import_id);
  get diagnostics v_nombre = row_count;
  delete from public.factures_emises f
   where f.id in (select fi.facture_id from public.factures_importees fi where fi.import_id = p_import_id);
  get diagnostics v_factures = row_count;
  v_nombre := v_nombre + v_factures;
  delete from public.imports_factures l where l.id = p_import_id;
  perform set_config('jd.retrait_import', '', true);
  return v_nombre;
end
$$;

-- ══ 4. L'encaissement d'une facture reprise : ses trois refus ══════════
-- Le corps de production (4eac3326…, supabase/schema/20261115075201_recu_par_la_piece_citee.sql), ses trois
-- refus d'une facture reprise nommant celle-ci autrement ; ses droits (`authenticated` l'exécute) et son commentaire restent.
create or replace function public.enregistrer_encaissement(p_dossier_id uuid, p_facture_id uuid, p_date date,
  p_montant numeric, p_moyen text, p_ligne_bancaire_id uuid, p_repartition jsonb)
returns public.encaissements_factures
language plpgsql
security definer
set search_path = public
as $$
declare
  v_facture public.factures_emises;
  v_mouvement public.lignes_bancaires;
  v_encaissement public.encaissements_factures;
  v_aujourd_hui date := (now() at time zone 'Europe/Paris')::date;
  v_taux numeric;
  v_base bigint;
  v_tva bigint;
  v_ttc bigint;
  v_deja numeric;
  v_total numeric;
  v_exces numeric;
  v_part record;
  v_frontiere date;
  v_credite bigint;
  v_plafond numeric;
  -- A8b : une facture reprise de l'ancien logiciel — sa date de reprise, ses avoirs repris, ce qui en était encaissé
  -- avant la reprise (au total en euros, à un taux en centimes).
  v_reprise date;
  v_credite_repris numeric;
  v_credite_repris_taux bigint;
  v_avant numeric;
  v_avant_taux bigint;
  -- A8Q5Q3-Q2 : ce que la pièce citée par une facture reprise a reçu (en centimes), et si la facture n'a qu'un taux.
  v_recu bigint := 0;
  v_un_seul_taux boolean;
begin
  if not public.gere_les_ventes(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  -- Le mouvement qui prouve l'encaissement est une donnée de la banque : le désigner demande aussi le droit « Banque »
  -- (espace client, étape P2). Le cabinet a les deux ; un client qui n'a que « Ventes » encaisse sans mouvement.
  if p_ligne_bancaire_id is not null and not public.gere_la_banque(p_dossier_id) then
    raise exception 'Le mouvement bancaire d''un encaissement ne se désigne qu''avec le droit « Banque » sur ce dossier : sans lui, l''encaissement s''enregistre sans mouvement.'
      using errcode = '42501';
  end if;
  select * into v_facture from public.factures_emises f
   where f.id = p_facture_id and f.dossier_id = p_dossier_id
   for no key update;
  if not found then
    raise exception 'Facture introuvable dans ce dossier.' using errcode = 'P0002';
  end if;
  -- A8b : une facture reprise de l'ancien logiciel (`importee`, A8a) reçoit ses encaissements d'après la reprise, comme une
  -- facture validée (EC3-Q9) ; seul un brouillon n'en reçoit pas.
  if v_facture.statut not in ('validee', 'importee') then
    raise exception 'Seule une facture validée reçoit un encaissement : celle-ci est un brouillon.' using errcode = '22023';
  end if;
  if v_facture.type <> 'facture' then
    raise exception 'Un avoir ne reçoit pas d''encaissement : seule une facture en reçoit.' using errcode = '22023';
  end if;
  if exists (select 1 from public.transmissions_factures r where r.facture_id = p_facture_id and r.etat = 'rejete')
     or exists (select 1 from public.facture_superpdp_events e
                 where e.facture_id = p_facture_id and e.status_code in ('fr:210', 'fr:213'))
     or exists (select 1 from public.statuts_factures_recus s
                 where s.facture_id = p_facture_id and s.code in ('210', '213')) then
    raise exception 'Cette facture a été rejetée ou refusée : elle s''annule par un avoir interne, et aucun encaissement ne la suit.'
      using errcode = '22023';
  end if;
  -- A8b (A8B-Q1) : une facture reprise qui mêle biens et services. Ses encaissements se répartissent par taux, jamais par
  -- nature : la TVA d'une part ne se dit ni exigible à l'encaissement (des services) ni déjà déclarée à la livraison
  -- (des biens) sans deviner, et la règle du cumul l'écarterait (`calcul_vente_facturee`, « nature »). Comme une facture
  -- de l'application qui mêle les deux ne se valide pas encore, celle-ci ne reçoit pas encore d'encaissement.
  if v_facture.statut = 'importee' and v_facture.nature_operation = 'mixte' then
    -- La facture reprise se nomme dans ses refus par sa date d'émission et son montant TTC, comme la pièce, jamais par son
    -- numéro (refus_sans_numero_des_reprises, la préparée n° 216, PATIENTSQL-Q5) : ce numéro est un texte libre de l'ancien
    -- logiciel, qui peut porter le nom d'un patient, et un refus part aussi au journal de la base.
    raise exception 'La facture % est reprise de l''ancien logiciel et mêle biens et services : ses encaissements ne se répartissent pas encore entre les deux, et elle n''en reçoit pas — un paiement d''après la reprise se classe dans le relevé, comme une recette.',
      case when v_facture.date_emission is null then 'sans date' else 'du ' || to_char(v_facture.date_emission, 'DD/MM/YYYY') end
        || case when coalesce(v_facture.montant_ttc, 0) = 0 then '' else ' (' || case when v_facture.montant_ttc < 0 then '−' else '' end
        || replace(to_char(abs(v_facture.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end using errcode = '22023';
  end if;
  -- Les montants du document par taux : ceux qu'il transmet, ligne à ligne ; pour une facture reprise (A8b), ceux de la
  -- règle de TVA que ses montants déclarés suivaient, par taux ou ligne à ligne (`montants_par_taux_du_document`).
  select coalesce(sum(m.base_centimes), 0), coalesce(sum(m.tva_centimes), 0) into v_base, v_tva
    from public.montants_par_taux_du_document(p_facture_id) m;
  if v_base <> v_facture.montant_ht * 100 or v_tva <> v_facture.montant_tva * 100
     or v_base + v_tva <> v_facture.montant_ttc * 100 then
    raise exception 'Les montants enregistrés de la facture ne se retrouvent pas dans ses lignes : ses encaissements ne se répartissent pas par taux.'
      using errcode = '22023';
  end if;

  if p_date is null then
    raise exception 'La date de l''encaissement est à renseigner.' using errcode = '22023';
  end if;
  if p_date < date '2000-01-01' then
    raise exception 'Un encaissement ne se date pas avant l''an 2000.' using errcode = '22023';
  end if;
  if p_date > v_aujourd_hui then
    raise exception 'Un encaissement ne se date pas dans l''avenir : nous sommes le %.', to_char(v_aujourd_hui, 'DD/MM/YYYY')
      using errcode = '22023';
  end if;
  -- A8b (A8-Q2) : l'encaissement d'une facture reprise se date de la reprise des factures du dossier, ou d'après ; ce qui
  -- en était encaissé avant est déjà dans sa reprise (A8-Q6), et le déclarer deux fois serait l'erreur.
  if v_facture.statut = 'importee' then
    select d.reprise_des_factures_le into v_reprise from public.dossiers d where d.id = p_dossier_id;
    if v_reprise is null or p_date < v_reprise then
      -- La facture reprise, nommée de même (refus_sans_numero_des_reprises, la préparée n° 216).
      raise exception 'La facture % est reprise de l''ancien logiciel : un encaissement s''y date du jour de la reprise des factures, le %, ou d''après — ce qui en était encaissé avant est déjà dans sa reprise.',
        case when v_facture.date_emission is null then 'sans date' else 'du ' || to_char(v_facture.date_emission, 'DD/MM/YYYY') end
          || case when coalesce(v_facture.montant_ttc, 0) = 0 then '' else ' (' || case when v_facture.montant_ttc < 0 then '−' else '' end
          || replace(to_char(abs(v_facture.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
        to_char(v_reprise, 'DD/MM/YYYY') using errcode = '22023';
    end if;
  end if;
  -- Une facture source : son encaissement compte dans l'exercice de sa date, que la validation fige (§ 11).
  if v_facture.source_de_la_vente then
    perform pg_advisory_xact_lock_shared(public.cle_validation(p_dossier_id));
    v_frontiere := public.frontiere_validation(p_dossier_id);
    if v_frontiere is not null and p_date <= v_frontiere then
      raise exception '% : un encaissement de cette facture ne s''y date plus.',
        public.exercice_fige(p_dossier_id, extract(year from p_date)::integer) using errcode = '22023';
    end if;
  end if;
  if p_montant is null or not (p_montant > 0 and p_montant < 10000000000000) then
    raise exception 'Un encaissement est un montant positif.' using errcode = '22023';
  end if;
  if p_montant <> round(p_montant, 2) then
    raise exception 'Un encaissement se compte au centime.' using errcode = '22023';
  end if;
  if p_moyen is null
     or p_moyen not in ('virement', 'cheque', 'carte', 'prelevement', 'especes', 'effet', 'compensation', 'autre') then
    raise exception 'Le moyen de paiement est inconnu.' using errcode = '22023';
  end if;

  if p_ligne_bancaire_id is not null then
    select * into v_mouvement from public.lignes_bancaires l
     where l.id = p_ligne_bancaire_id and l.dossier_id = p_dossier_id
     for no key update;
    if not found then
      raise exception 'Ce mouvement n''est pas un mouvement de ce dossier.' using errcode = '22023';
    end if;
    if v_mouvement.montant <= 0 then
      raise exception 'Un encaissement se justifie par un crédit : ce mouvement n''en est pas un.' using errcode = '22023';
    end if;
    -- G2 : le mouvement d'un encaissement d'une facture source ne porte rien d'autre, et n'est pas encore classé.
    if v_facture.source_de_la_vente and not public.mouvement_libre(v_mouvement) then
      raise exception 'Ce mouvement est déjà classé : l''encaissement d''une facture source de sa vente ne cite qu''un mouvement que rien ne classe encore — retirer d''abord ce classement.'
        using errcode = '22023';
    end if;
    -- Pour une facture qui n'est pas source (étape VF5h2, VF5H-Q2) : un mouvement classé par ses encaissements — ce qu'il
    -- justifie ne change plus. Le virement mixte (étape VF5h) y compte l'encaissement d'une facture d'avant la bascule ;
    -- un encaissement de plus en retiendrait la composition (`mouvement_ecart`, `mouvement_facture_non_source`) et
    -- rendrait ses écritures fausses. Classé autrement — rapproché de la pièce de la facture, le plus souvent —, il se
    -- cite comme hier.
    if v_facture.source_de_la_vente is not true and v_mouvement.encaissements_de_factures then
      raise exception 'Ce mouvement est déjà classé par ses encaissements : l''encaissement d''une facture qui n''est pas la source de sa vente ne s''y ajoute plus — retirer d''abord ce classement.'
        using errcode = '22023';
    end if;
    -- Ce que le mouvement justifie (`encaissement_justifie_son_mouvement`) : tant qu'aucune contre-passation ne cite de
    -- mouvement — aucune ne le fait hors d'une facture source —, ce que la fonction jugeait hier, au mot près.
    if exists (select 1 from public.encaissements_factures e
                where e.ligne_bancaire_id = p_ligne_bancaire_id and e.facture_id = p_facture_id and e.retire_le is null
                  and public.encaissement_justifie_son_mouvement(e.id)) then
      raise exception 'Ce mouvement justifie déjà un encaissement de cette facture.' using errcode = '22023';
    end if;
    select coalesce(sum(e.montant), 0) + p_montant into v_total
      from public.encaissements_factures e
     where e.ligne_bancaire_id = p_ligne_bancaire_id and e.retire_le is null
       and public.encaissement_justifie_son_mouvement(e.id);
    -- L'écart toléré, en centimes : (encaissements − mouvement) ≤ min(500, 2 % des encaissements), multiplié par 100
    -- pour rester en nombres entiers.
    v_exces := (v_total - v_mouvement.montant) * 100;
    if v_exces * 100 > least(50000, v_total * 200) then
      raise exception 'Ce mouvement de % € justifierait % € d''encaissements : l''écart dépasse ce que des frais bancaires expliquent.',
        replace(to_char(v_mouvement.montant, 'FM999999999990.00'), '.', ','), replace(to_char(v_total, 'FM999999999990.00'), '.', ',')
        using errcode = '22023';
    end if;
  end if;

  if jsonb_typeof(p_repartition) is distinct from 'array' or jsonb_array_length(p_repartition) = 0
     or exists (select 1 from jsonb_array_elements(p_repartition) e(valeur)
                 where jsonb_typeof(e.valeur) <> 'object' or jsonb_typeof(e.valeur -> 'taux') is distinct from 'number'
                    or jsonb_typeof(e.valeur -> 'montant') is distinct from 'number') then
    raise exception 'La répartition par taux est illisible : une liste de taux et de montants.' using errcode = '22023';
  end if;
  select (e.valeur ->> 'taux')::numeric into v_taux
    from jsonb_array_elements(p_repartition) with ordinality e(valeur, rang)
   where exists (select 1 from jsonb_array_elements(p_repartition) with ordinality d(valeur, rang)
                  where (d.valeur ->> 'taux')::numeric = (e.valeur ->> 'taux')::numeric and d.rang < e.rang)
   order by e.rang limit 1;
  if found then
    raise exception 'Le taux de % %% figure deux fois dans la répartition.', replace(trim_scale(v_taux)::text, '.', ',')
      using errcode = '22023';
  end if;
  select (e.valeur ->> 'taux')::numeric into v_taux
    from jsonb_array_elements(p_repartition) with ordinality e(valeur, rang)
   where not exists (select 1 from public.facture_lignes l
                      where l.facture_id = p_facture_id and l.taux_tva = (e.valeur ->> 'taux')::numeric)
   order by e.rang limit 1;
  if found then
    raise exception 'Le taux de % %% n''est pas un taux de cette facture.', replace(trim_scale(v_taux)::text, '.', ',')
      using errcode = '22023';
  end if;
  select (e.valeur ->> 'taux')::numeric into v_taux
    from jsonb_array_elements(p_repartition) with ordinality e(valeur, rang)
   where (e.valeur ->> 'taux')::numeric not in (0, 0.9, 1.05, 1.75, 2.1, 5.5, 7, 8.5, 9.2, 9.6, 10, 13, 19.6, 20, 20.6)
   order by e.rang limit 1;
  if found then
    raise exception 'Le taux de % %% n''est pas un taux de TVA que la facturation électronique admet.',
      replace(trim_scale(v_taux)::text, '.', ',') using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(p_repartition) e(valeur)
              where not ((e.valeur ->> 'montant')::numeric > 0)
                 or (e.valeur ->> 'montant')::numeric <> round((e.valeur ->> 'montant')::numeric, 2)) then
    raise exception 'Chaque part de la répartition est un montant positif, au centime.' using errcode = '22023';
  end if;
  select sum((e.valeur ->> 'montant')::numeric) into v_total from jsonb_array_elements(p_repartition) e(valeur);
  if v_total <> p_montant then
    raise exception 'La répartition (% €) ne fait pas le montant encaissé (% €).',
      replace(to_char(v_total, 'FM999999999990.00'), '.', ','), replace(to_char(p_montant, 'FM999999999990.00'), '.', ',')
      using errcode = '22023';
  end if;

  select coalesce(sum(e.montant), 0) into v_deja from public.encaissements_factures e
   where e.facture_id = p_facture_id and e.retire_le is null;
  if v_facture.statut = 'importee' then
    -- A8b (A8-Q6) : ce qui reste à encaisser d'une facture reprise — son TTC, net de ses avoirs, ceux que l'application a
    -- validés (tels que leurs lignes les transmettent) et ses avoirs repris (qui la citent dans `factures_importees`), et
    -- de ce qui en était encaissé avant la reprise.
    select coalesce(sum(m.ttc_centimes), 0) into v_credite
      from public.factures_emises a
      cross join lateral public.montants_par_taux_facture(a.id) m
     where a.facture_origine_id = p_facture_id and a.type = 'avoir' and a.statut = 'validee';
    select coalesce(sum(-a.montant_ttc), 0) into v_credite_repris
      from public.factures_importees ai
      join public.factures_emises a on a.id = ai.facture_id
     where ai.origine_id = p_facture_id and a.type = 'avoir' and a.statut = 'importee';
    select coalesce(sum(fi.encaisse_avant_reprise), 0) into v_avant
      from public.factures_importees fi where fi.facture_id = p_facture_id;
    -- A8Q5Q3-Q2 : ce que la pièce citée (le lien actif, A8-Q5) a reçu avant la reprise, la 2035 l'a déjà compté, à la date
    -- de ses paiements. L'encaissé avant la reprise est le plus grand du déclaré et de ce reçu ; d'une facture à plusieurs
    -- taux, ce reçu ne se répartit pas sans deviner : l'encaissement se refuse, sans nom ni montant. D'une facture à un
    -- seul taux, le plafond de ce taux est celui du total (mêmes montants, mêmes avoirs, mêmes encaissements) : le total
    -- jugé ici avec ce reçu, le taux n'a rien à juger de plus, et garde le déclaré.
    select coalesce(sum(public.recu_par_la_piece(r.piece_id)), 0) into v_recu
      from public.pieces_des_factures_reprises r where r.facture_id = p_facture_id and r.retire_le is null;
    v_un_seul_taux := (select count(*) from public.montants_par_taux_du_document(p_facture_id)) = 1;
    if v_recu > v_avant * 100 then
      if not v_un_seul_taux then
        -- La facture reprise, nommée de même (refus_sans_numero_des_reprises, la préparée n° 216).
        raise exception 'La pièce citée par la facture reprise % a reçu, avant la reprise, plus que l''import n''en déclare encaissé, et la facture porte plusieurs taux de TVA : l''application ne devine pas sur lesquels ce paiement a porté, et la facture ne reçoit pas d''encaissement : le cabinet reprend d''abord son import, en y déclarant, taux par taux, ce que sa pièce a reçu.',
          case when v_facture.date_emission is null then 'sans date' else 'du ' || to_char(v_facture.date_emission, 'DD/MM/YYYY') end
            || case when coalesce(v_facture.montant_ttc, 0) = 0 then '' else ' (' || case when v_facture.montant_ttc < 0 then '−' else '' end
            || replace(to_char(abs(v_facture.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end using errcode = '22023';
      end if;
      v_avant := v_recu / 100.0;
    end if;
    v_plafond := v_facture.montant_ttc - v_credite / 100.0 - v_credite_repris - v_avant;
    if v_deja + p_montant > v_plafond then
      raise exception 'L''encaissement dépasserait ce que la facture reprise porte encore, nette de ses avoirs et de ce qui en était encaissé avant la reprise : il reste % € à encaisser.',
        replace(to_char(greatest(v_plafond - v_deja, 0), 'FM999999999990.00'), '.', ',') using errcode = '22023';
    end if;
  elsif not v_facture.source_de_la_vente then
    if v_deja + p_montant > v_facture.montant_ttc then
      raise exception 'L''encaissement dépasserait le total de la facture : il reste % € à encaisser.',
        replace(to_char(greatest(v_facture.montant_ttc - v_deja, 0), 'FM999999999990.00'), '.', ',') using errcode = '22023';
    end if;
  else
    -- EC3-Q10 : les avoirs validés de la facture réduisent ce qui reste à encaisser — leur TTC tel que leurs lignes le
    -- transmettent (montants_par_taux_facture, dans le sens du document : un avoir s'y lit en montants positifs).
    select coalesce(sum(m.ttc_centimes), 0) into v_credite
      from public.factures_emises a
      cross join lateral public.montants_par_taux_facture(a.id) m
     where a.facture_origine_id = p_facture_id and a.type = 'avoir' and a.statut = 'validee';
    v_plafond := v_facture.montant_ttc - v_credite / 100.0;
    if v_deja + p_montant > v_plafond then
      raise exception 'L''encaissement dépasserait le total de la facture, net de ses avoirs : il reste % € à encaisser.',
        replace(to_char(greatest(v_plafond - v_deja, 0), 'FM999999999990.00'), '.', ',') using errcode = '22023';
    end if;
  end if;
  for v_part in
    select (e.valeur ->> 'taux')::numeric as taux, (e.valeur ->> 'montant')::numeric as montant, e.rang
      from jsonb_array_elements(p_repartition) with ordinality e(valeur, rang)
     order by e.rang
  loop
    select m.ttc_centimes into v_ttc from public.montants_par_taux_du_document(p_facture_id) m where m.taux = v_part.taux;
    select coalesce(sum(t.montant), 0) into v_deja
      from public.encaissements_factures_taux t
      join public.encaissements_factures e on e.id = t.encaissement_id
     where e.facture_id = p_facture_id and e.retire_le is null and t.taux = v_part.taux;
    if v_facture.statut = 'importee' then
      -- A8b (A8-Q6) : à ce taux, son TTC net de ses avoirs — de l'application, et repris, selon la règle de TVA de leurs
      -- montants — et de ce qui en était encaissé avant la reprise à ce taux (`encaisse_par_taux`).
      select coalesce(sum(m.ttc_centimes), 0) into v_credite
        from public.factures_emises a
        cross join lateral public.montants_par_taux_facture(a.id) m
       where a.facture_origine_id = p_facture_id and a.type = 'avoir' and a.statut = 'validee' and m.taux = v_part.taux;
      select coalesce(sum(m.ttc_centimes), 0) into v_credite_repris_taux
        from public.factures_importees ai
        join public.factures_emises a on a.id = ai.facture_id
        cross join lateral public.montants_par_taux_du_document(a.id) m
       where ai.origine_id = p_facture_id and a.type = 'avoir' and a.statut = 'importee' and m.taux = v_part.taux;
      select coalesce(sum(((g.valeur ->> 'encaisse')::numeric * 100)::bigint), 0) into v_avant_taux
        from public.factures_importees fi
        cross join lateral jsonb_array_elements(fi.encaisse_par_taux) g(valeur)
       where fi.facture_id = p_facture_id and (g.valeur ->> 'taux')::numeric = v_part.taux;
      if (v_deja + v_part.montant) * 100 > v_ttc - v_credite - v_credite_repris_taux - v_avant_taux then
        raise exception 'À % %%, l''encaissement dépasserait ce que la facture reprise porte encore, nette de ses avoirs et de ce qui en était encaissé avant la reprise : il reste % € à encaisser à ce taux.',
          replace(trim_scale(v_part.taux)::text, '.', ','),
          replace(to_char(greatest((v_ttc - v_credite - v_credite_repris_taux - v_avant_taux) / 100.0 - v_deja, 0), 'FM999999999990.00'), '.', ',')
          using errcode = '22023';
      end if;
    elsif not v_facture.source_de_la_vente then
      if (v_deja + v_part.montant) * 100 > v_ttc then
        raise exception 'À % %%, l''encaissement dépasserait ce que la facture porte : il reste % € à encaisser à ce taux.',
          replace(trim_scale(v_part.taux)::text, '.', ','),
          replace(to_char(greatest(v_ttc / 100.0 - v_deja, 0), 'FM999999999990.00'), '.', ',') using errcode = '22023';
      end if;
    else
      select coalesce(sum(m.ttc_centimes), 0) into v_credite
        from public.factures_emises a
        cross join lateral public.montants_par_taux_facture(a.id) m
       where a.facture_origine_id = p_facture_id and a.type = 'avoir' and a.statut = 'validee' and m.taux = v_part.taux;
      if (v_deja + v_part.montant) * 100 > v_ttc - v_credite then
        raise exception 'À % %%, l''encaissement dépasserait ce que la facture porte, net de ses avoirs : il reste % € à encaisser à ce taux.',
          replace(trim_scale(v_part.taux)::text, '.', ','),
          replace(to_char(greatest((v_ttc - v_credite) / 100.0 - v_deja, 0), 'FM999999999990.00'), '.', ',') using errcode = '22023';
      end if;
    end if;
  end loop;

  insert into public.encaissements_factures (
    dossier_id, facture_id, date_encaissement, montant, moyen, ligne_bancaire_id, cree_par
  ) values (
    p_dossier_id, p_facture_id, p_date, p_montant, p_moyen, p_ligne_bancaire_id, auth.uid()
  )
  returning * into v_encaissement;
  insert into public.encaissements_factures_taux (encaissement_id, dossier_id, taux, montant)
  select v_encaissement.id, p_dossier_id, (e.valeur ->> 'taux')::numeric, (e.valeur ->> 'montant')::numeric
    from jsonb_array_elements(p_repartition) e(valeur);
  return v_encaissement;
end
$$;

-- ══ 5. La garde de fin ══════════
do $fin$
declare
  v_f text;
begin
  select string_agg(c.f, ', ' order by c.f) into v_f from (values
    ('enregistrer_encaissement(uuid, uuid, date, numeric, text, uuid, jsonb)', 'f3ae6cf184912f829ee87e532053efd8', true, false),
    ('garder_factures_reprises()', '8c95d7b7b3109f49d11a9004dfeef33a', false, false),
    ('garder_lignes_des_factures_reprises()', '7794ee18bb3216b680a7bf81dc564941', false, false),
    ('retirer_import(uuid, uuid)', 'cacd10ecb2b130bc51ccc2aad55ad03f', true, false)
  ) as c(f, empreinte, connecte, anonyme)
  where not exists (select 1 from pg_proc p
                     where p.oid = to_regprocedure('public.' || c.f)
                       and p.prosecdef and p.proconfig @> array['search_path=public']
                       and md5(replace(p.prosrc, chr(13), '')) = c.empreinte)
     or has_function_privilege('authenticated', to_regprocedure('public.' || c.f), 'execute') is distinct from c.connecte
     or has_function_privilege('anon', to_regprocedure('public.' || c.f), 'execute') is distinct from c.anonyme;
  if v_f is not null then
    raise exception 'Garde de fin : % n''est pas ce que la migration refus_sans_numero_des_reprises pose.', v_f;
  end if;
end
$fin$;

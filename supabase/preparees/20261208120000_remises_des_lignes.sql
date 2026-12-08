-- LA REMISE PAR LIGNE D'UNE FACTURE, EN BASE (MANQ2-Q3 (A), « une colonne de remise sur les lignes d'une facture, figée à la
-- validation et transmise dans la facture électronique » ; RL1, docs/conceptions/68-remise-par-ligne.md). Migration PRÉPARÉE
-- n° 42, pas appliquée : elle ne dépend d'aucune autre préparée. Le récit : HISTORIQUE.md, « 08/12/2026 — RL1 : LA REMISE PAR
-- LIGNE, LE MODULE ET LA PRÉPARÉE 42 » ; son essai : supabase/essais/remisesDesLignes.sql (une réplique seulement) et la batterie
-- supabase/essais/batterieDesRemises.mjs ; son retour : supabase/preparees/retour/20261208120100_retour_remises_des_lignes.sql. Le
-- module qui redit son calcul et ses refus, et le drapeau qui l'attend : src/lib/remiseParLigne.ts (`REMISES_DES_LIGNES_PREVUES`,
-- baissé).
--
-- LES SOURCES. CGI, ann. II, art. 242 nonies A, I-9° : la facture porte « les rabais, remises, ristournes ou escomptes acquis et
-- chiffrables lors de l'opération et directement liés à cette opération » (BOI-TVA-DECLA-30-20-20-20-20220119, § 60) ; CGI,
-- art. 267, II : ces réductions ne sont pas comprises dans la base d'imposition — la TVA porte sur le HT remisé ; C. com.,
-- art. L441-9, I : « toute réduction de prix acquise à la date de la vente ou de la prestation de services et directement liée à
-- cette opération ». EN 16931-1 : la remise de ligne (BG-27), son montant BT-136, positif, deux décimales au plus (BR-41,
-- BR-DEC-24), son motif BT-139 ou son code BT-140 (BR-42, BR-CO-23) ; le net de la ligne (BT-131), le brut moins ses remises ; la
-- base d'un taux, la somme des nets (BR-S-08, BR-E-08).
--
-- CE QU'ELLE POSE :
--   1. deux colonnes de `facture_lignes`, nulles ensemble ou posées ensemble : `remise_centimes` (un entier strictement positif,
--      dans le SENS DU DOCUMENT — celui de `centimes_ligne_facture`, un avoir relu en positif —, comme BT-136) et `remise_motif`
--      (un à cent caractères, sans blanc au bout : la règle de la référence). Une facture validée fige toutes les colonnes de ses
--      lignes (`garder_lignes_facture_validee`) : la remise se fige avec elle, sans garde de plus ;
--   2. `centimes_ligne_remisee`, immuable, que personne n'exécute hors du service : le calcul de `centimes_ligne_facture`, puis
--      la remise retranchée du HT et la TVA refaite sur le net, `round(net × taux × 0,01)` ; sans remise, la réponse de
--      `centimes_ligne_facture` elle-même — une facture sans remise se compte EXACTEMENT comme hier ;
--   3. `montants_par_taux_facture` REMPLACÉE : chaque ligne nette de sa remise. Par elle (et par `montants_par_taux_du_document`,
--      inchangée, qui la lit pour un document de l'application), les plafonds des encaissements, les écritures et la CA3 d'une
--      vente facturée, la recomposition et la pièce citée d'une reprise comptent le net ;
--   4. `garder_montants_a_la_validation` REMPLACÉE : l'en-tête se compare à la somme des lignes nettes (FACT2-Q1) ; le reste mot
--      pour mot, le refus du taux compris ;
--   5. `enregistrer_facture` REMPLACÉE, quatre ajouts et rien d'autre : la forme de la remise et de son motif jugée avec la
--      provenance de la ligne (A7), avant toute écriture ; les deux colonnes insérées avec la ligne, dans l'ordre des lignes ; le
--      motif lu par le refus d'un IBAN (A7-Q3), après la référence de sa ligne ; le brouillon d'un acompte, dont les lignes ne se
--      retouchent pas, compare aussi la remise ;
--   6. la garde `garder_remises_des_lignes` (`facture_lignes_remises`, BEFORE INSERT OR UPDATE, sur une ligne qui porte une
--      remise ; `security definer` : elle lit la facture hors de la RLS ; que personne n'exécute ; la porte
--      `_acces_avant_les_gardes` couvre déjà la table) : pour TOUT auteur — le cabinet par l'API, le client « Ventes » par la
--      fonction, le super-administrateur qui restaure —, une remise ne se porte ni sur une ligne qui reprend un acompte, ni sur
--      une facture reprise de l'ancien logiciel, ni sur une facture d'acompte, une facture tirée d'un devis ou leurs avoirs
--      (RL-Q3 : la remise naîtra sur le devis, RL7), et seulement sur une ligne dont le HT brut, dans le sens du document, est
--      positif, sans le dépasser. Son nom la range après les gardes du gel et de l'acompte : une ligne figée se dit figée d'abord.
--      Ce qu'elle lit de la facture ne change pas sous la ligne : le type et la facture d'origine (`garder_factures_validees`),
--      la marque d'acompte (`garder_marque_d_acompte`), le statut de reprise (`garder_factures_reprises`) ; le lien d'un devis
--      ne s'insère que par la restauration. Une ligne remisée qui change se rejuge (`when` sur la remise seule).
-- CE QU'ELLE NE CHANGE PAS : ni table, ni policy, ni droit ouvert ; `centimes_ligne_facture`, `montants_par_taux_du_document`, les
-- fonctions du devis et de l'acompte, `importer_factures` et `facturer_honoraires`, dont aucune ligne ne porte de remise.
--
-- À COLLER : le corps d'`enregistrer_facture` porte le mot qui retire (le remplacement complet des lignes d'un brouillon), que
-- l'outil retient. Aucune barre oblique inverse. e7a (`facture_internationale`), qui remplace aussi `enregistrer_facture`, se
-- reprendra sur le corps de celle-ci si elle passe après (sa garde de tête le refuse sinon).

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_f text;
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.facture_lignes'::regclass
               and a.attname in ('remise_centimes', 'remise_motif') and not a.attisdropped)
     or to_regprocedure('public.centimes_ligne_remisee(numeric, numeric, numeric, boolean, bigint)') is not null
     or to_regprocedure('public.garder_remises_des_lignes()') is not null
     or exists (select 1 from pg_trigger t where t.tgrelid = 'public.facture_lignes'::regclass and t.tgname = 'facture_lignes_remises') then
    raise exception 'La migration remises_des_lignes est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les déclencheurs qu'elle suppose : la porte et le gel des lignes, devant la garde des remises ; la garde des montants à la
  -- validation, dont elle remplace la fonction.
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.facture_lignes'::regclass and t.tgname = '_acces_avant_les_gardes'
                   and t.tgenabled = 'O' and t.tgfoid = 'public.acces_avant_les_gardes()'::regprocedure)
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.facture_lignes'::regclass and t.tgname = 'facture_lignes_figees'
                      and t.tgenabled = 'O' and t.tgfoid = 'public.garder_lignes_facture_validee()'::regprocedure)
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.facture_lignes'::regclass and t.tgname = 'facture_lignes_figees_reprises'
                      and t.tgenabled = 'O' and t.tgfoid = 'public.garder_lignes_des_factures_reprises()'::regprocedure)
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.factures_emises'::regclass and t.tgname = 'factures_emises_figees_montants'
                      and t.tgenabled = 'O' and t.tgfoid = 'public.garder_montants_a_la_validation()'::regprocedure) then
    raise exception 'remises_des_lignes : la porte, le gel des lignes, la garde des reprises ou la garde des montants à la validation manque : relire la base.';
  end if;
  -- Les corps qu'elle remplace (les trois premiers) et ceux dont elle suppose le comportement, à l'empreinte de leur corps (les
  -- retours chariot écartés), relevés le 08/12/2026 sur une copie de réplique égale à la production (307).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)', 'a5e2f40e4fe36453bd39aa46baa91f07'),
    ('public.montants_par_taux_facture(uuid)', '848fa22536d0ca4b22a29dc417d4002a'),
    ('public.garder_montants_a_la_validation()', 'acd8f1358979ffe0f6b12c8b6efd477c'),
    ('public.centimes_ligne_facture(numeric, numeric, numeric, boolean)', 'c693e49939a5732b0fef1b2ba4e6abd1'),
    ('public.montants_par_taux_du_document(uuid)', 'd3600dafbf0416316cacbd363f54ffe8'),
    ('public.acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8'),
    ('public.garder_lignes_facture_validee()', 'c0d4a6404a40c98d92f0a82fb4159661'),
    ('public.garder_lignes_des_factures_reprises()', 'aec1413ddc51c8c91ceef395849efab2')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'remises_des_lignes : une fonction qu''elle remplace ou suppose n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. Les deux colonnes ══
alter table public.facture_lignes
  add column remise_centimes bigint,
  add column remise_motif text;
alter table public.facture_lignes
  add constraint facture_lignes_remise_positive check (remise_centimes is null or remise_centimes > 0),
  add constraint facture_lignes_remise_et_son_motif check ((remise_centimes is null) = (remise_motif is null)),
  add constraint facture_lignes_remise_motif_forme check (remise_motif is null
    or (char_length(remise_motif) between 1 and 100 and btrim(remise_motif, ' ' || chr(9) || chr(10) || chr(13)) = remise_motif));
comment on column public.facture_lignes.remise_centimes is
  'La remise de la ligne, en centimes, dans le sens du document (BT-136, positive) ; le HT de la ligne en est net (BT-131). Nulle avec son motif. RL1, préparée 42.';
comment on column public.facture_lignes.remise_motif is
  'Le motif de la remise de la ligne (BT-139), imprimé sous elle ; nul avec la remise. RL1, préparée 42.';

-- ══ 2. Le calcul d'une ligne remisée ══
create function public.centimes_ligne_remisee(p_quantite numeric, p_prix_unitaire_ht numeric, p_taux_tva numeric, p_avoir boolean,
  p_remise_centimes bigint)
returns table(ht_centimes bigint, tva_centimes bigint)
language sql immutable set search_path = public as $function$
  -- Le HT brut et sa TVA, dans le sens du document, par `centimes_ligne_facture` ; une remise se retranche du HT, et la TVA se
  -- refait sur le net (CGI, art. 267, II), au centime, le demi éloigné de zéro, sur le produit exact. Sans remise, la réponse
  -- de `centimes_ligne_facture` telle quelle : une ligne d'hier se compte comme hier.
  select case when p_remise_centimes is null then c.ht_centimes else c.ht_centimes - p_remise_centimes end,
         case when p_remise_centimes is null then c.tva_centimes
              else round((c.ht_centimes - p_remise_centimes) * p_taux_tva * 0.01)::bigint end
    from public.centimes_ligne_facture(p_quantite, p_prix_unitaire_ht, p_taux_tva, p_avoir) c
$function$;
revoke all on function public.centimes_ligne_remisee(numeric, numeric, numeric, boolean, bigint) from public, anon, authenticated;
comment on function public.centimes_ligne_remisee(numeric, numeric, numeric, boolean, bigint) is
  'Le HT et la TVA d''une ligne de facture, en centimes, dans le sens du document, nets de sa remise ; sans remise, ceux de centimes_ligne_facture. La jumelle de centimesDeLaLigneRemisee (src/lib/remiseParLigne.ts). RL1, préparée 42.';

-- ══ 3. Les montants d'une facture par taux : chaque ligne nette de sa remise ══
CREATE OR REPLACE FUNCTION public.montants_par_taux_facture(p_facture_id uuid)
 RETURNS TABLE(taux numeric, base_centimes bigint, tva_centimes bigint, ttc_centimes bigint)
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
  select l.taux_tva, sum(c.ht_centimes)::bigint, sum(c.tva_centimes)::bigint,
         (sum(c.ht_centimes) + sum(c.tva_centimes))::bigint
  from public.factures_emises f
  join public.facture_lignes l on l.facture_id = f.id
  cross join lateral public.centimes_ligne_remisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, f.type = 'avoir', l.remise_centimes) c
  where f.id = p_facture_id
  group by l.taux_tva
$function$;

-- ══ 4. L'en-tête jugé à la validation : la somme des lignes nettes ══
CREATE OR REPLACE FUNCTION public.garder_montants_a_la_validation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_taux numeric;
  v_ht bigint;
  v_tva bigint;
  v_signe integer := case when new.type = 'avoir' then -1 else 1 end;
begin
  -- 1. Une ligne taxée d'une facture qui fige la franchise ou l'exonération (`refusTauxPositif`).
  if new.type = 'facture' and new.statut_tva in ('franchise', 'exonere') then
    select l.taux_tva into v_taux
      from public.facture_lignes l
     where l.facture_id = new.id and l.taux_tva > 0
     order by l.ordre
     limit 1;
    if v_taux is not null then
      if new.statut_tva = 'franchise' then
        raise exception 'Un dossier en franchise en base ne facture pas de TVA : une ligne à % la rendrait due (art. 283, 3 du CGI). S’il a dépassé les seuils de la franchise, il est redevable : change son statut de TVA.',
          replace(trim_scale(v_taux)::text, '.', ',') || chr(160) || '%' using errcode = '22023';
      end if;
      raise exception 'Un dossier exonéré ne facture pas de TVA : une ligne à % la rendrait due (art. 283, 3 du CGI). Si une partie de son activité est taxable, il est redevable, avec l’article de son exonération.',
        replace(trim_scale(v_taux)::text, '.', ',') || chr(160) || '%' using errcode = '22023';
    end if;
  end if;
  -- 2. L'en-tête, somme de ses lignes au centime, dans le sens du document ; chaque ligne nette de sa remise (RL1, préparée 42).
  select coalesce(sum(c.ht_centimes), 0), coalesce(sum(c.tva_centimes), 0) into v_ht, v_tva
    from public.facture_lignes l
   cross join lateral public.centimes_ligne_remisee(l.quantite, l.prix_unitaire_ht, l.taux_tva, new.type = 'avoir', l.remise_centimes) c
   where l.facture_id = new.id;
  if new.montant_ht * 100 <> v_signe * v_ht or new.montant_tva * 100 <> v_signe * v_tva
     or new.montant_ttc * 100 <> v_signe * (v_ht + v_tva) then
    raise exception 'Les montants de % ne font pas la somme de ses lignes : % € HT et % € de TVA d’après ses lignes, % € HT et % € de TVA à son en-tête. % ne se valide pas ainsi : une facture validée ne se corrige que par un avoir.',
      case when new.type = 'avoir' then 'l’avoir' else 'la facture' end,
      replace(to_char(v_signe * v_ht / 100.0, 'FM999999999990.00'), '.', ','),
      replace(to_char(v_signe * v_tva / 100.0, 'FM999999999990.00'), '.', ','),
      replace(to_char(new.montant_ht, 'FM999999999990.00'), '.', ','),
      replace(to_char(new.montant_tva, 'FM999999999990.00'), '.', ','),
      case when new.type = 'avoir' then 'Il' else 'Elle' end using errcode = '22023';
  end if;
  return new;
end
$function$;

-- ══ 5. L'enregistrement d'une facture : la remise et son motif ══
CREATE OR REPLACE FUNCTION public.enregistrer_facture(p_dossier_id uuid, p_facture_id uuid, p_facture jsonb, p_lignes jsonb, p_valider boolean DEFAULT false)
 RETURNS TABLE(facture_id uuid, numero text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_id uuid;
  v_numero text;
  v_type text;
  v_statut text;
  v_date_emission date;
  v_origine factures_emises%rowtype;
  v_option_debits boolean;
  v_deja_credite numeric;
  v_credite numeric;
  -- A7 : la provenance, puis ce que la validation fige.
  v_ligne record;
  v_contact uuid;
  v_emetteur_siret text;
  v_dossier dossiers%rowtype;
  v_statut_tva text;
  v_article_exoneration text;
  v_numero_tva_attribue boolean;
  v_numero_tva text;
  v_denomination text;
  v_forme_juridique text;
  v_capital numeric;
  v_rcs_ville text;
  v_mentions_identite text;
  v_courante parametres_facturation%rowtype;
  v_rib parametres_facturation%rowtype;
  v_courante_id uuid;
  v_rib_id uuid;
  v_mandataire text;
  v_cabinet boolean;
  -- A7-Q2 et A7-Q3 : l'adresse de l'émetteur, ce qu'un refus nomme, les blancs (ceux de `numero_tva_du_vendeur`).
  v_emetteur_adresse text;
  v_libelle text;
  -- P5b2 : l'acompte d'un devis et la facture finale qui le reprend.
  v_acompte boolean := false;
  v_garder_lignes boolean := false;
  v_devis_finale uuid;
  v_devis_origine uuid;
  v_role_origine text;
  v_devis_lien uuid;
  v_role_lien text;
  v_texte text;
  v_taux_absent numeric;
  v_taux_depasse numeric;
  v_aujourd_hui date := (now() at time zone 'Europe/Paris')::date;
  -- A8b : la date de reprise des factures du dossier, que l'avoir d'une facture reprise suit.
  v_reprise date;
  v_blancs constant text := chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(32) || chr(160) || chr(5760)
    || chr(8192) || chr(8193) || chr(8194) || chr(8195) || chr(8196) || chr(8197) || chr(8198) || chr(8199) || chr(8200)
    || chr(8201) || chr(8202) || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288) || chr(65279);
begin
  if not public.gere_les_ventes(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;

  if jsonb_typeof(p_lignes) is distinct from 'array' or jsonb_array_length(p_lignes) = 0 then
    raise exception 'Une facture doit porter au moins une ligne.' using errcode = '22023';
  end if;

  if coalesce(p_facture->>'type', 'facture') not in ('facture', 'avoir') then
    raise exception 'Type de document inconnu : %.', p_facture->>'type' using errcode = '22023';
  end if;

  v_date_emission := coalesce(nullif(p_facture->>'date_emission', '')::date, current_date);

  if p_facture_id is null and p_facture->>'type' = 'avoir' then
    -- L'AVOIR. Il se crée validé : un avoir en attente n'a pas de sens, la correction est décidée quand on la fait.
    if not p_valider then
      raise exception 'Un avoir se crée validé : il n''a pas de brouillon.' using errcode = '22023';
    end if;
    -- La facture d'origine est VERROUILLÉE : deux avoirs concurrents sur la même facture se suivent, et le second
    -- voit ce que le premier a déjà crédité.
    select f.* into v_origine
    from factures_emises f
    where f.id = nullif(p_facture->>'facture_origine_id', '')::uuid and f.dossier_id = p_dossier_id
    for update;
    if not found then
      raise exception 'Facture d''origine introuvable dans ce dossier.' using errcode = 'P0002';
    end if;
    -- A8b : une facture reprise de l'ancien logiciel (`importee`, A8a) se corrige aussi par un avoir, document NEUF de
    -- l'application (A.3.4 de la conception) ; jamais un brouillon ni un avoir, repris ou non.
    if v_origine.type <> 'facture' or v_origine.statut not in ('validee', 'importee') then
      raise exception 'Un avoir corrige une facture validée, jamais un brouillon ni un autre avoir.' using errcode = '22023';
    end if;
    if v_date_emission < v_origine.date_emission then
      raise exception 'Un avoir ne précède pas la facture qu''il corrige (émise le %).',
        to_char(v_origine.date_emission, 'DD/MM/YYYY') using errcode = '22023';
    end if;
    if v_origine.statut = 'importee' then
      -- A8b (A8B-Q1) : une facture reprise qui mêle biens et services — l'avoir prend sa nature, et une facture source
      -- qui mêle les deux ne se valide pas encore (`fixer_source_de_la_vente`) ; ses mots seraient ceux d'une facture à
      -- scinder, ce qu'une facture reprise ne peut pas être.
      if v_origine.nature_operation = 'mixte' then
        raise exception 'La facture % est reprise de l''ancien logiciel et mêle biens et services : son avoir ne se fait pas encore dans l''application, qui ne sait pas répartir entre les deux ce qu''il crédite.',
          v_origine.numero using errcode = '22023';
      end if;
      -- A8b (A8-Q2) : l'application émet les documents d'après la reprise des factures — l'avoir d'une facture reprise
      -- aussi, comme ses encaissements ; ce qui précède, l'ancien logiciel l'a émis et déclaré.
      select d.reprise_des_factures_le into v_reprise from dossiers d where d.id = p_dossier_id;
      if v_reprise is null or v_date_emission < v_reprise then
        raise exception 'La facture % est reprise de l''ancien logiciel : son avoir se date du jour de la reprise des factures, le %, ou d''après — ce qui précède, l''ancien logiciel l''a émis.',
          v_origine.numero, to_char(v_reprise, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      -- L'émetteur : celui que le dossier pose (son nom, son SIRET, son adresse), comme une facture de l'espace client le
      -- reprend du dossier (A7-Q2) — une facture reprise n'en porte aucun, son original vit dans l'ancien logiciel.
      select d.nom, d.siret, d.adresse into v_origine.emetteur_nom, v_origine.emetteur_siret, v_origine.emetteur_adresse
        from dossiers d where d.id = p_dossier_id;
    end if;
    -- P5b2. L'avoir d'un acompte ou d'une facture finale se juge sous le verrou de leur devis : deux avoirs, ou un avoir et
    -- la validation d'une facture finale, se suivent.
    select l.devis_id, l.role into v_devis_origine, v_role_origine
      from devis_factures l where l.facture_id = v_origine.id;
    if v_devis_origine is not null then
      perform 1 from devis d where d.id = v_devis_origine for update;
    end if;
    -- Ses lignes CRÉDITENT : quantités négatives, comme l'écran les enregistre (voir FactureAvoirModal).
    -- P5b2 : sauf, sur l'avoir d'une facture finale, une ligne qui défait l'une de ses reprises (elle la cite).
    if exists (select 1 from jsonb_array_elements(p_lignes) as l(valeur)
               where coalesce((l.valeur->>'quantite')::numeric, 0) >= 0
                 and not (coalesce(v_role_origine = 'finale', false)
                          and coalesce(jsonb_typeof(l.valeur->'reprise_facture_id'), 'null') <> 'null')) then
      raise exception 'Les lignes d''un avoir créditent : leurs quantités sont négatives.' using errcode = '22023';
    end if;
    v_credite := -coalesce((p_facture->>'montant_ttc')::numeric, 0);
    if v_credite <= 0 then
      raise exception 'Un avoir crédite un montant : son total est négatif.' using errcode = '22023';
    end if;
    select coalesce(sum(-a.montant_ttc), 0) into v_deja_credite
    from factures_emises a
    where a.facture_origine_id = v_origine.id and a.type = 'avoir';
    -- A8b : les avoirs repris d'une facture reprise l'ont déjà créditée — ils la citent dans `factures_importees`.
    v_deja_credite := v_deja_credite + coalesce((
      select sum(-a.montant_ttc)
        from factures_importees ai
        join factures_emises a on a.id = ai.facture_id
       where ai.origine_id = v_origine.id and a.type = 'avoir'), 0);
    if v_deja_credite + v_credite > v_origine.montant_ttc then
      raise exception 'Cet avoir créditerait % € : la facture % n''a plus que % € à créditer.',
        replace(to_char(v_credite, 'FM999999999990.00'), '.', ','), v_origine.numero,
        replace(to_char(greatest(v_origine.montant_ttc - v_deja_credite, 0), 'FM999999999990.00'), '.', ',')
        using errcode = '22023';
    end if;
    -- P5b2. L'AVOIR D'UN ACOMPTE (CII 503) : tant qu'aucune facture finale validée et non créditée ne le reprend — elle
    -- déduit ce qu'il a facturé —, et en entier, à chaque taux et en une fois : un acompte crédité n'est plus en vigueur.
    if v_origine.acompte then
      select f.numero into v_texte
        from devis_factures l
        join factures_emises f on f.id = l.facture_id
       where l.devis_id = v_devis_origine and l.role = 'finale' and f.statut = 'validee'
         and exists (select 1 from finale_active_du_devis(v_devis_origine) a where a.facture_id = f.id)
         and exists (select 1 from facture_lignes fl where fl.facture_id = f.id and fl.reprise_facture_id = v_origine.id)
       order by f.date_emission, f.numero collate "C"
       limit 1;
      if v_texte is not null then
        raise exception 'L’acompte % est repris par la facture finale % : il ne se crédite pas tant qu’elle le reprend — un avoir de la facture finale d’abord.',
          v_origine.numero, v_texte using errcode = '22023';
      end if;
      if v_deja_credite <> 0 or v_credite <> v_origine.montant_ttc or exists (
           select 1
             from (select coalesce((l.valeur->>'taux_tva')::numeric, 0) as taux, c.ht_centimes as ht, c.tva_centimes as tva
                     from jsonb_array_elements(p_lignes) as l(valeur)
                    cross join lateral centimes_ligne_facture(coalesce((l.valeur->>'quantite')::numeric, 0),
                      coalesce((l.valeur->>'prix_unitaire_ht')::numeric, 0), coalesce((l.valeur->>'taux_tva')::numeric, 0), false) c
                   union all
                   select fl.taux_tva, c.ht_centimes, c.tva_centimes
                     from facture_lignes fl
                    cross join lateral centimes_ligne_facture(fl.quantite, fl.prix_unitaire_ht, fl.taux_tva, false) c
                    where fl.facture_id = v_origine.id) as x
            group by x.taux
           having sum(x.ht) <> 0 or sum(x.tva) <> 0) then
        raise exception 'L’avoir d’un acompte le crédite en entier, à chaque taux et en une fois : l’acompte %, de % € TTC, ne se crédite pas en partie.',
          v_origine.numero, replace(to_char(v_origine.montant_ttc, 'FM999999999990.00'), '.', ',') using errcode = '22023';
      end if;
    end if;
  elsif p_facture_id is not null then
    -- La facture doit exister *dans ce dossier* : sans ce contrôle, un dossier dont on est admin
    -- suffirait à modifier la facture d'un autre en passant son id.
    select f.type, f.statut, f.acompte into v_type, v_statut, v_acompte
    from factures_emises f
    where f.id = p_facture_id and f.dossier_id = p_dossier_id
    for update;
    if not found then
      raise exception 'Facture introuvable dans ce dossier.' using errcode = 'P0002';
    end if;
    -- Une facture validée est figée (voir CLAUDE.md) : la corriger passe par un avoir. L'écran ne
    -- propose déjà que l'aperçu, ce contrôle est la même règle dite là où elle ne peut pas être
    -- contournée.
    if v_statut = 'validee' then
      raise exception 'Une facture validée ne peut plus être modifiée — passer par un avoir.' using errcode = '22023';
    end if;
    -- P5b2 : le devis dont ce brouillon est la facture finale.
    select l.devis_id into v_devis_finale from devis_factures l where l.facture_id = p_facture_id and l.role = 'finale';
  end if;

  -- A7. LA PROVENANCE, avant toute écriture : ce qui ne lit que la saisie d'abord — l'unité, la référence et la nature de
  -- chaque ligne, dans l'ordre des lignes —, puis ce qui lit la base — le contact d'où vient le client (une facture ; un
  -- avoir prend celui de sa facture), les articles d'où viennent les lignes. Une clé nulle ou absente ne dit rien.
  for v_ligne in select l.valeur, l.ord from jsonb_array_elements(p_lignes) with ordinality as l(valeur, ord) order by l.ord loop
    if coalesce(jsonb_typeof(v_ligne.valeur->'unite'), 'null') <> 'null'
       and (jsonb_typeof(v_ligne.valeur->'unite') <> 'string'
            or v_ligne.valeur->>'unite' not in ('C62', 'H87', 'HUR', 'DAY', 'WEE', 'MON', 'ANN', 'KGM', 'MTR', 'MTK', 'LTR', 'KMT', 'LS')) then
      raise exception 'Ligne % : l''unité n''est pas de la liste des unités admises.', v_ligne.ord using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(v_ligne.valeur->'reference'), 'null') <> 'null'
       and (jsonb_typeof(v_ligne.valeur->'reference') <> 'string'
            or char_length(v_ligne.valeur->>'reference') not between 1 and 100
            or btrim(v_ligne.valeur->>'reference', ' ' || chr(9) || chr(10) || chr(13)) <> v_ligne.valeur->>'reference') then
      raise exception 'Ligne % : la référence tient en un à cent caractères, sans blanc au début ni à la fin.', v_ligne.ord
        using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(v_ligne.valeur->'nature'), 'null') <> 'null'
       and (jsonb_typeof(v_ligne.valeur->'nature') <> 'string' or v_ligne.valeur->>'nature' not in ('biens', 'services')) then
      raise exception 'Ligne % : la nature d''une ligne est « biens » ou « services ».', v_ligne.ord using errcode = '22023';
    end if;
    -- RL1 (préparée 42, conception 68) : la remise de la ligne, un nombre entier de centimes, et son motif, posés l'un avec
    -- l'autre. La garde `garder_remises_des_lignes` juge ensuite, à l'écriture de la ligne, sur quelle ligne elle se porte
    -- et jusqu'où.
    if coalesce(jsonb_typeof(v_ligne.valeur->'remise_centimes'), 'null') <> 'null'
       and (jsonb_typeof(v_ligne.valeur->'remise_centimes') <> 'number'
            or (v_ligne.valeur->>'remise_centimes')::numeric <> trunc((v_ligne.valeur->>'remise_centimes')::numeric)
            or (v_ligne.valeur->>'remise_centimes')::numeric not between 1 and 9000000000000000) then
      raise exception 'Ligne % : le montant de la remise est un nombre entier de centimes, d’un centime au moins.', v_ligne.ord
        using errcode = '22023';
    end if;
    if coalesce(jsonb_typeof(v_ligne.valeur->'remise_motif'), 'null') <> 'null'
       and (jsonb_typeof(v_ligne.valeur->'remise_motif') <> 'string'
            or char_length(v_ligne.valeur->>'remise_motif') not between 1 and 100
            or btrim(v_ligne.valeur->>'remise_motif', ' ' || chr(9) || chr(10) || chr(13)) <> v_ligne.valeur->>'remise_motif') then
      raise exception 'Ligne % : le motif de la remise tient en un à cent caractères, sans blanc au début ni à la fin.', v_ligne.ord
        using errcode = '22023';
    end if;
    if (coalesce(jsonb_typeof(v_ligne.valeur->'remise_centimes'), 'null') = 'null')
       <> (coalesce(jsonb_typeof(v_ligne.valeur->'remise_motif'), 'null') = 'null') then
      raise exception 'Ligne % : une remise porte son montant et son motif, l’un avec l’autre.', v_ligne.ord using errcode = '22023';
    end if;
  end loop;
  if not (p_facture_id is null and coalesce(p_facture->>'type', 'facture') = 'avoir')
     and coalesce(jsonb_typeof(p_facture->'contact_id'), 'null') <> 'null'
     and (jsonb_typeof(p_facture->'contact_id') <> 'string'
          or not exists (select 1 from contacts c where c.dossier_id = p_dossier_id and c.id::text = p_facture->>'contact_id')) then
    raise exception 'Le contact d''où vient le client de la facture est introuvable dans ce dossier.' using errcode = 'P0002';
  end if;
  for v_ligne in select l.valeur, l.ord from jsonb_array_elements(p_lignes) with ordinality as l(valeur, ord) order by l.ord loop
    if coalesce(jsonb_typeof(v_ligne.valeur->'article_id'), 'null') <> 'null'
       and (jsonb_typeof(v_ligne.valeur->'article_id') <> 'string'
            or not exists (select 1 from articles a where a.dossier_id = p_dossier_id and a.id::text = v_ligne.valeur->>'article_id')) then
      raise exception 'Ligne % : l''article d''où elle vient est introuvable dans ce dossier.', v_ligne.ord using errcode = 'P0002';
    end if;
  end loop;

  -- P5b2. LA DATE DU VERSEMENT ET LES REPRISES, avant toute écriture. La date du versement (BT-9) : sur une facture
  -- d'acompte seulement.
  if coalesce(jsonb_typeof(p_facture->'date_versement_acompte'), 'null') <> 'null' and not v_acompte then
    raise exception 'La date du versement ne se porte que sur une facture d’acompte.' using errcode = '22023';
  end if;
  -- P5b2 (P5B2-Q1) : posée ou changée sur un acompte, jamais après le jour de Paris, comme facturer_acompte_devis.
  if v_acompte then
    if nullif(p_facture->>'date_versement_acompte', '')::date > v_aujourd_hui then
      raise exception 'Le versement ne se date pas dans l’avenir : nous sommes le %.', to_char(v_aujourd_hui, 'DD/MM/YYYY')
        using errcode = '22023';
    end if;
  end if;
  -- Une ligne qui reprend un acompte cite un acompte validé de ce dossier : sur la facture finale de son devis, ou sur
  -- l'avoir de cette facture, qui en défait la reprise.
  for v_ligne in select l.valeur, l.ord from jsonb_array_elements(p_lignes) with ordinality as l(valeur, ord) order by l.ord loop
    if coalesce(jsonb_typeof(v_ligne.valeur->'reprise_facture_id'), 'null') <> 'null' then
      if jsonb_typeof(v_ligne.valeur->'reprise_facture_id') <> 'string'
         or not exists (select 1 from factures_emises a
                         where a.dossier_id = p_dossier_id and a.acompte and a.statut = 'validee'
                           and a.id::text = v_ligne.valeur->>'reprise_facture_id') then
        raise exception 'Ligne % : l’acompte qu’elle reprend est introuvable dans ce dossier.', v_ligne.ord using errcode = 'P0002';
      end if;
      if not (coalesce(p_facture_id is not null and v_devis_finale is not null
                and exists (select 1 from devis_factures l
                             where l.devis_id = v_devis_finale and l.role = 'acompte'
                               and l.facture_id::text = v_ligne.valeur->>'reprise_facture_id'), false)
              or coalesce(p_facture_id is null and v_role_origine = 'finale'
                and exists (select 1 from facture_lignes fl
                             where fl.facture_id = v_origine.id
                               and fl.reprise_facture_id::text = v_ligne.valeur->>'reprise_facture_id'), false)) then
        raise exception 'Ligne % : seule la facture finale d’un devis reprend ses acomptes, et seul l’avoir de cette facture défait ses reprises.',
          v_ligne.ord using errcode = '22023';
      end if;
    end if;
  end loop;
  -- L'avoir d'une facture finale ne défait que ses reprises, chacune une fois au plus, à la quantité opposée.
  if p_facture_id is null and v_role_origine = 'finale' and (
       exists (select 1 from jsonb_array_elements(p_lignes) as l(valeur)
                where coalesce(jsonb_typeof(l.valeur->'reprise_facture_id'), 'null') <> 'null'
                  and coalesce((l.valeur->>'quantite')::numeric, 0) <> 1)
       or exists (
         select 1
           from (select x.r, x.p, x.t, x.n, count(*) as c
                   from (select l.valeur->>'reprise_facture_id' as r, coalesce((l.valeur->>'prix_unitaire_ht')::numeric, 0) as p,
                                coalesce((l.valeur->>'taux_tva')::numeric, 0) as t, l.valeur->>'nature' as n
                           from jsonb_array_elements(p_lignes) as l(valeur)
                          where coalesce(jsonb_typeof(l.valeur->'reprise_facture_id'), 'null') <> 'null'
                         union all
                         select fl.reprise_facture_id::text, fl.prix_unitaire_ht, fl.taux_tva, fl.nature
                           from factures_emises a
                           join facture_lignes fl on fl.facture_id = a.id
                          where a.facture_origine_id = v_origine.id and a.type = 'avoir' and fl.reprise_facture_id is not null) as x
                  group by x.r, x.p, x.t, x.n) as d
           left join (select fl.reprise_facture_id::text as r, fl.prix_unitaire_ht as p, fl.taux_tva as t, fl.nature as n,
                             count(*) as c
                        from facture_lignes fl
                       where fl.facture_id = v_origine.id and fl.reprise_facture_id is not null
                       group by 1, 2, 3, 4) as o
             on o.r = d.r and o.p = d.p and o.t = d.t and o.n is not distinct from d.n
          where o.c is null or d.c > o.c)) then
    raise exception 'L’avoir défait une reprise que la facture finale % ne porte pas, ou que d’autres avoirs ont déjà défaite.',
      v_origine.numero using errcode = '22023';
  end if;
  -- Un acompte en brouillon garde ses lignes et ses montants : ils se calculent du devis (facturer_acompte_devis).
  if v_acompte then
    if (select count(*) from facture_lignes fl where fl.facture_id = p_facture_id) <> jsonb_array_length(p_lignes)
       or exists (select 1
                    from jsonb_array_elements(p_lignes) with ordinality as l(valeur, ord)
                    left join facture_lignes fl on fl.facture_id = p_facture_id and fl.ordre = l.ord - 1
                   where fl.id is null
                      or fl.designation is distinct from l.valeur->>'designation'
                      or fl.quantite is distinct from coalesce((l.valeur->>'quantite')::numeric, 0)
                      or fl.prix_unitaire_ht is distinct from coalesce((l.valeur->>'prix_unitaire_ht')::numeric, 0)
                      or fl.taux_tva is distinct from coalesce((l.valeur->>'taux_tva')::numeric, 0)
                      or fl.unite is distinct from l.valeur->>'unite'
                      or fl.reference is distinct from l.valeur->>'reference'
                      or fl.article_id is distinct from (l.valeur->>'article_id')::uuid
                      or fl.nature is distinct from l.valeur->>'nature'
                      or fl.remise_centimes is distinct from (l.valeur->>'remise_centimes')::bigint
                      or fl.remise_motif is distinct from l.valeur->>'remise_motif')
       or exists (select 1 from factures_emises f
                   where f.id = p_facture_id
                     and (f.montant_ht, f.montant_tva, f.montant_ttc) is distinct from
                         (coalesce((p_facture->>'montant_ht')::numeric, 0), coalesce((p_facture->>'montant_tva')::numeric, 0),
                          coalesce((p_facture->>'montant_ttc')::numeric, 0))) then
      raise exception 'Les lignes et les montants d’une facture d’acompte se calculent du devis : ils ne se retouchent pas. Supprimez le brouillon pour en tirer un autre.'
        using errcode = '22023';
    end if;
    v_garder_lignes := true;
  end if;

  if p_facture_id is null and p_facture->>'type' = 'avoir' then
    insert into factures_emises (
      dossier_id, type, facture_origine_id,
      tiers_nom, tiers_adresse, tiers_siret, tiers_siren, type_client, tiers_adresse_electronique,
      code_service, numero_engagement, nature_operation, date_prestation, periode_debut, periode_fin,
      livraison_adresse, livraison_code_postal, livraison_ville, livraison_pays,
      date_emission, notes, mentions_legales,
      emetteur_nom, emetteur_siret, emetteur_adresse,
      montant_ht, montant_tva, montant_ttc, created_by,
      contact_id
    ) values (
      p_dossier_id, 'avoir', v_origine.id,
      v_origine.tiers_nom, v_origine.tiers_adresse, v_origine.tiers_siret, v_origine.tiers_siren,
      v_origine.type_client, v_origine.tiers_adresse_electronique,
      v_origine.code_service, v_origine.numero_engagement, v_origine.nature_operation,
      v_origine.date_prestation, v_origine.periode_debut, v_origine.periode_fin,
      v_origine.livraison_adresse, v_origine.livraison_code_postal, v_origine.livraison_ville, v_origine.livraison_pays,
      v_date_emission, p_facture->>'notes', p_facture->>'mentions_legales',
      v_origine.emetteur_nom, v_origine.emetteur_siret, v_origine.emetteur_adresse,
      coalesce((p_facture->>'montant_ht')::numeric, 0),
      coalesce((p_facture->>'montant_tva')::numeric, 0),
      coalesce((p_facture->>'montant_ttc')::numeric, 0),
      auth.uid(),
      v_origine.contact_id
    )
    returning id, type, statut into v_id, v_type, v_statut;
  elsif p_facture_id is null then
    insert into factures_emises (
      dossier_id, tiers_nom, tiers_adresse, tiers_siret, tiers_email,
      date_emission, date_echeance, notes, mentions_legales,
      emetteur_nom, emetteur_siret, emetteur_adresse,
      montant_ht, montant_tva, montant_ttc, created_by,
      type_client, tiers_siren, tiers_adresse_electronique, code_service, numero_engagement,
      nature_operation, date_prestation, periode_debut, periode_fin,
      livraison_adresse, livraison_code_postal, livraison_ville, livraison_pays,
      contact_id
    ) values (
      p_dossier_id,
      p_facture->>'tiers_nom',
      p_facture->>'tiers_adresse',
      p_facture->>'tiers_siret',
      p_facture->>'tiers_email',
      v_date_emission,
      nullif(p_facture->>'date_echeance', '')::date,
      p_facture->>'notes',
      p_facture->>'mentions_legales',
      p_facture->>'emetteur_nom',
      p_facture->>'emetteur_siret',
      p_facture->>'emetteur_adresse',
      coalesce((p_facture->>'montant_ht')::numeric, 0),
      coalesce((p_facture->>'montant_tva')::numeric, 0),
      coalesce((p_facture->>'montant_ttc')::numeric, 0),
      -- Jamais fourni par l'appelant : c'est l'utilisateur authentifié qui crée, par définition.
      auth.uid(),
      nullif(p_facture->>'type_client', ''),
      nullif(p_facture->>'tiers_siren', ''),
      nullif(p_facture->>'tiers_adresse_electronique', ''),
      nullif(p_facture->>'code_service', ''),
      nullif(p_facture->>'numero_engagement', ''),
      nullif(p_facture->>'nature_operation', ''),
      nullif(p_facture->>'date_prestation', '')::date,
      nullif(p_facture->>'periode_debut', '')::date,
      nullif(p_facture->>'periode_fin', '')::date,
      nullif(p_facture->>'livraison_adresse', ''),
      nullif(p_facture->>'livraison_code_postal', ''),
      nullif(p_facture->>'livraison_ville', ''),
      nullif(p_facture->>'livraison_pays', ''),
      (p_facture->>'contact_id')::uuid
    )
    returning id, type, statut into v_id, v_type, v_statut;
  else
    -- Les mentions de la ligne 28.5 ne changent que si le document les PORTE (`?`) : une clé absente garde la valeur
    -- en place (voir l'en-tête). Le contact d'où vient le client (A7) de même.
    -- P5b2 : la date du versement d'un acompte se retouche avec son brouillon ; égale à sa date, elle ne se dit pas (BT-9).
    if v_acompte then
      perform set_config('jd.acompte_facture', p_facture_id::text, true);
    end if;
    update factures_emises set
      tiers_nom = p_facture->>'tiers_nom',
      tiers_adresse = p_facture->>'tiers_adresse',
      tiers_siret = p_facture->>'tiers_siret',
      tiers_email = p_facture->>'tiers_email',
      date_emission = v_date_emission,
      date_echeance = nullif(p_facture->>'date_echeance', '')::date,
      notes = p_facture->>'notes',
      mentions_legales = p_facture->>'mentions_legales',
      emetteur_nom = p_facture->>'emetteur_nom',
      emetteur_siret = p_facture->>'emetteur_siret',
      emetteur_adresse = p_facture->>'emetteur_adresse',
      montant_ht = coalesce((p_facture->>'montant_ht')::numeric, 0),
      montant_tva = coalesce((p_facture->>'montant_tva')::numeric, 0),
      montant_ttc = coalesce((p_facture->>'montant_ttc')::numeric, 0),
      type_client = case when p_facture ? 'type_client' then nullif(p_facture->>'type_client', '') else type_client end,
      tiers_siren = case when p_facture ? 'tiers_siren' then nullif(p_facture->>'tiers_siren', '') else tiers_siren end,
      tiers_adresse_electronique = case when p_facture ? 'tiers_adresse_electronique'
        then nullif(p_facture->>'tiers_adresse_electronique', '') else tiers_adresse_electronique end,
      code_service = case when p_facture ? 'code_service' then nullif(p_facture->>'code_service', '') else code_service end,
      numero_engagement = case when p_facture ? 'numero_engagement'
        then nullif(p_facture->>'numero_engagement', '') else numero_engagement end,
      nature_operation = case when p_facture ? 'nature_operation'
        then nullif(p_facture->>'nature_operation', '') else nature_operation end,
      date_prestation = case when p_facture ? 'date_prestation'
        then nullif(p_facture->>'date_prestation', '')::date else date_prestation end,
      periode_debut = case when p_facture ? 'periode_debut'
        then nullif(p_facture->>'periode_debut', '')::date else periode_debut end,
      periode_fin = case when p_facture ? 'periode_fin'
        then nullif(p_facture->>'periode_fin', '')::date else periode_fin end,
      livraison_adresse = case when p_facture ? 'livraison_adresse'
        then nullif(p_facture->>'livraison_adresse', '') else livraison_adresse end,
      livraison_code_postal = case when p_facture ? 'livraison_code_postal'
        then nullif(p_facture->>'livraison_code_postal', '') else livraison_code_postal end,
      livraison_ville = case when p_facture ? 'livraison_ville'
        then nullif(p_facture->>'livraison_ville', '') else livraison_ville end,
      livraison_pays = case when p_facture ? 'livraison_pays'
        then nullif(p_facture->>'livraison_pays', '') else livraison_pays end,
      contact_id = case when p_facture ? 'contact_id' then (p_facture->>'contact_id')::uuid else contact_id end,
      date_versement_acompte = case when v_acompte then nullif(case when p_facture ? 'date_versement_acompte'
        then nullif(p_facture->>'date_versement_acompte', '')::date else date_versement_acompte end, v_date_emission)
        else date_versement_acompte end
    where id = p_facture_id;
    perform set_config('jd.acompte_facture', '', true);
    v_id := p_facture_id;
  end if;

  -- Remplacement complet des lignes. Le delete et l'insert sont maintenant dans la même transaction
  -- que tout le reste : un échec de l'un annule l'autre, plus de lignes doublées.
  -- P5b2 : sauf celles d'un acompte en brouillon, gardées telles quelles ; une reprise s'écrit sous l'annonce de la facture.
  if not v_garder_lignes then
    delete from facture_lignes fl where fl.facture_id = v_id;

    perform set_config('jd.reprises_facture', v_id::text, true);
    -- RL1 (préparée 42) : la remise et son motif, insérés avec la ligne ; dans l'ordre des lignes, pour que la garde des remises
    -- nomme la première ligne qu'elle refuse.
    insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, unite, reference, article_id, nature,
      reprise_facture_id, remise_centimes, remise_motif)
    select v_id,
           (l.ord - 1)::integer,
           l.valeur->>'designation',
           coalesce((l.valeur->>'quantite')::numeric, 0),
           coalesce((l.valeur->>'prix_unitaire_ht')::numeric, 0),
           coalesce((l.valeur->>'taux_tva')::numeric, 0),
           l.valeur->>'unite',
           l.valeur->>'reference',
           (l.valeur->>'article_id')::uuid,
           l.valeur->>'nature',
           (l.valeur->>'reprise_facture_id')::uuid,
           (l.valeur->>'remise_centimes')::bigint,
           l.valeur->>'remise_motif'
    from jsonb_array_elements(p_lignes) with ordinality as l(valeur, ord)
    order by l.ord;
    perform set_config('jd.reprises_facture', '', true);
  end if;

  -- A7-Q3. UN IBAN DANS UN TEXTE LIBRE QUE LA FACTURE IMPRIME, quel que soit l'auteur, à chaque enregistrement : sur la
  -- facture telle qu'elle est écrite — ce qu'elle garde d'un brouillon compris —, dans l'ordre où elle s'imprime :
  -- l'émetteur, le client, l'adresse de livraison, le code service et le numéro d'engagement, chaque ligne (sa désignation,
  -- sa référence, puis le motif de sa remise — RL1, préparée 42), la mention légale. D'un avoir, ses lignes et sa mention
  -- légale seules : le reste est la copie de sa facture, qu'il ne rejuge pas. Les notes et l'adresse électronique du client
  -- ne s'impriment pas.
  select t.libelle into v_libelle
    from (select x.rang, 0 as ligne, x.libelle, x.valeur
            from factures_emises f
            cross join lateral (values
              (1, 'le nom de l''émetteur', f.emetteur_nom), (2, 'l''adresse de l''émetteur', f.emetteur_adresse),
              (3, 'le SIRET de l''émetteur', f.emetteur_siret), (4, 'le nom du client', f.tiers_nom),
              (5, 'l''adresse du client', f.tiers_adresse), (6, 'le SIRET du client', f.tiers_siret),
              (7, 'l''adresse de livraison', f.livraison_adresse), (8, 'le code postal de livraison', f.livraison_code_postal),
              (9, 'la ville de livraison', f.livraison_ville), (10, 'le code service', f.code_service),
              (11, 'le numéro d''engagement', f.numero_engagement), (13, 'la mention légale', f.mentions_legales)
            ) as x(rang, libelle, valeur)
           where f.id = v_id and (v_type <> 'avoir' or x.rang = 13)
          union all
          select 12, l.ordre * 3 + y.rang, y.quoi || ' de la ligne ' || (l.ordre + 1), y.valeur
            from facture_lignes l
            cross join lateral (values (1, 'la désignation', l.designation), (2, 'la référence', l.reference),
                                       (3, 'le motif de la remise', l.remise_motif)) as y(rang, quoi, valeur)
           where l.facture_id = v_id) as t
   where public.porte_un_iban(t.valeur)
   order by t.rang, t.ligne
   limit 1;
  if v_libelle is not null then
    raise exception 'Un IBAN figure dans % : sur une facture, un IBAN ne s''imprime que dans le RIB des paramètres de facturation, confirmé par le cabinet.',
      v_libelle using errcode = '22023';
  end if;

  if p_valider then
    -- L'option pour les débits, FIGÉE ce jour-là : celle du dossier s'il est redevable de la TVA — l'option n'existe
    -- que pour lui. Un avoir garde celle de la facture qu'il corrige, quand elle l'a figée.
    select coalesce(d.tva_sur_debits and d.statut_tva = 'redevable', false) into v_option_debits
    from dossiers d where d.id = p_dossier_id;
    if v_type = 'avoir' and v_origine.option_debits is not null then
      v_option_debits := v_origine.option_debits;
    end if;

    -- A7. CE QUE LA VALIDATION FIGE, lu ici, jamais reçu de l'appelant.
    select f.contact_id, f.emetteur_siret, f.emetteur_adresse into v_contact, v_emetteur_siret, v_emetteur_adresse
      from factures_emises f where f.id = v_id;
    -- Le contact que la facture garde : une écriture directe a pu le poser sur le brouillon, hors de cette fonction.
    if v_contact is not null and not exists (select 1 from contacts c where c.id = v_contact and c.dossier_id = p_dossier_id) then
      raise exception 'Le contact d''où vient le client de la facture est introuvable dans ce dossier.' using errcode = 'P0002';
    end if;
    select d.* into v_dossier from dossiers d where d.id = p_dossier_id;
    -- Le statut de TVA, son numéro et l'identité légale : du jour ; pour un avoir, de sa facture quand elle les a figés.
    if v_type = 'avoir' and v_origine.mentions_figees then
      v_statut_tva := v_origine.statut_tva;
      v_article_exoneration := v_origine.article_exoneration;
      v_numero_tva_attribue := v_origine.numero_tva_attribue;
      v_numero_tva := v_origine.numero_tva_imprime;
      v_denomination := v_origine.denomination_imprimee;
      v_forme_juridique := v_origine.forme_juridique;
      v_capital := v_origine.capital;
      v_rcs_ville := v_origine.rcs_ville;
      v_mentions_identite := v_origine.mentions_identite;
    else
      v_statut_tva := v_dossier.statut_tva;
      v_article_exoneration := v_dossier.article_exoneration;
      v_numero_tva_attribue := v_dossier.numero_tva_attribue;
      v_numero_tva := public.numero_tva_du_vendeur(v_statut_tva, v_numero_tva_attribue, v_emetteur_siret);
      v_denomination := v_dossier.denomination_imprimee;
      v_forme_juridique := v_dossier.forme_juridique;
      v_capital := v_dossier.capital;
      v_rcs_ville := v_dossier.rcs_ville;
      v_mentions_identite := v_dossier.mentions_identite;
    end if;
    -- L'identité légale, le cabinet la règle et le client ne la change pas ; la forme juridique en est le préalable
    -- (MEG1-Q14) : un accès « Ventes » ne valide pas une facture dont l'identité n'a pas de forme. Le cabinet valide
    -- encore, l'écran le lui disant ; un avoir qui reprend l'identité de sa facture n'en juge rien.
    v_cabinet := public.admin_du_dossier(p_dossier_id);
    if v_forme_juridique is null and not v_cabinet and not (v_type = 'avoir' and v_origine.mentions_figees) then
      raise exception 'La forme juridique du dossier n''est pas renseignée : l''identité légale qu''une facture imprime est à régler par le cabinet avant qu''une facture se valide depuis l''espace client.'
        using errcode = '22023';
    end if;
    -- Un entrepreneur individuel (la catégorie 1000 de l'INSEE) facture sous une dénomination qui incorpore son nom,
    -- précédé ou suivi immédiatement des mots « entrepreneur individuel » ou des initiales « EI » (C. com., art. R526-27 ;
    -- R123-237, 9°).
    if v_forme_juridique = '1000' and not public.porte_la_mention_ei(v_denomination) then
      raise exception 'La forme juridique du dossier est celle d''un entrepreneur individuel : sa dénomination imprimée, son nom précédé ou suivi des initiales « EI » ou des mots « entrepreneur individuel » (C. com., art. R526-27), est à renseigner par le cabinet avant de valider une facture.'
        using errcode = '22023';
    end if;
    -- A7Q-Q1. La dénomination, le nom légal que la facture imprime (C. com., art. L441-9, I : le nom des
    -- parties), est la première mention de l'identité, et le cabinet seul la renseigne (la policy
    -- `dossiers_update`) : un accès « Ventes » ne valide pas une facture d'un dossier qui n'en a pas, quelle que
    -- soit sa forme juridique, comme sans forme. La valeur jugée est celle que la facture figera,
    -- `v_denomination` : la dénomination du dossier, lue dans cette transaction, absente ou faite des seuls
    -- blancs de `v_blancs`. Le cabinet n'est pas jugé ; un avoir qui reprend l'identité de sa facture n'en juge
    -- rien. Après l'entrepreneur individuel : sans dénomination, son refus, qui dit aussi ce qu'elle doit
    -- porter, parle le premier ; avant l'émetteur, comme l'identité avant lui.
    if btrim(coalesce(v_denomination, ''), v_blancs) = '' and not v_cabinet
       and not (v_type = 'avoir' and v_origine.mentions_figees) then
      raise exception 'La dénomination du dossier n''est pas renseignée : le cabinet la renseigne avant qu''une facture se valide depuis l''espace client.'
        using errcode = '22023';
    end if;
    -- A7-Q2. Un accès « Ventes » ne valide une facture que sous le SIRET et l'adresse du DOSSIER, que le cabinet seul
    -- renseigne (la policy `dossiers_update`), lus ici dans la transaction qui valide : un dossier qui n'en a pas ne se
    -- facture pas depuis l'espace client avant que le cabinet les pose. « Les mêmes » : le SIRET, ses caractères, les
    -- blancs retirés où qu'ils soient ; l'adresse, son texte, les blancs de ses bords retirés et ses fins de ligne
    -- ramenées à une seule (CR LF et CR lus LF) — ce que « Mes ventes » envoie quand elle reprend le SIRET et l'adresse
    -- du dossier sans les changer. Le cabinet n'est pas jugé ; un avoir reprend l'émetteur de sa facture et n'en juge rien.
    if not v_cabinet and v_type <> 'avoir' then
      if translate(coalesce(v_dossier.siret, ''), v_blancs, '') = '' then
        raise exception 'Le SIRET du dossier n''est pas renseigné : le cabinet le renseigne avant qu''une facture se valide depuis l''espace client.'
          using errcode = '22023';
      end if;
      if translate(coalesce(v_emetteur_siret, ''), v_blancs, '') <> translate(v_dossier.siret, v_blancs, '') then
        raise exception 'Le SIRET de l''émetteur n''est pas celui du dossier : une facture validée depuis l''espace client porte le SIRET que le cabinet a renseigné.'
          using errcode = '22023';
      end if;
      if btrim(coalesce(v_dossier.adresse, ''), v_blancs) = '' then
        raise exception 'L''adresse du dossier n''est pas renseignée : le cabinet la renseigne avant qu''une facture se valide depuis l''espace client.'
          using errcode = '22023';
      end if;
      if btrim(replace(replace(coalesce(v_emetteur_adresse, ''), chr(13) || chr(10), chr(10)), chr(13), chr(10)), v_blancs)
         <> btrim(replace(replace(v_dossier.adresse, chr(13) || chr(10), chr(10)), chr(13), chr(10)), v_blancs) then
        raise exception 'L''adresse de l''émetteur n''est pas celle du dossier : une facture validée depuis l''espace client porte l''adresse que le cabinet a renseignée.'
          using errcode = '22023';
      end if;
    end if;
    -- Les paramètres en vigueur : la version COURANTE — celle qu'aucune ne remplace — et le RIB CONFIRMÉ : celui de la
    -- courante, sinon, au-delà des versions où il n'est que proposé, celui de la première version qui en a un confirmé ;
    -- aucun quand cette version n'en a pas (`ribEnVigueur`, src/lib/parametresFacturation.ts). Lus d'une seule instruction.
    with recursive chaine as (
      select p.id, p.remplace_id, p.rib_etat, 1 as rang
        from parametres_facturation p
       where p.dossier_id = p_dossier_id
         and not exists (select 1 from parametres_facturation s where s.remplace_id = p.id)
      union all
      select p.id, p.remplace_id, p.rib_etat, c.rang + 1
        from parametres_facturation p
        join chaine c on p.id = c.remplace_id
    )
    select (select c.id from chaine c where c.rang = 1),
           (select c.id from chaine c where c.rib_etat is distinct from 'propose' order by c.rang limit 1)
      into v_courante_id, v_rib_id;
    if v_courante_id is not null then
      select p.* into v_courante from parametres_facturation p where p.id = v_courante_id;
    end if;
    if v_rib_id is not null then
      select p.* into v_rib from parametres_facturation p where p.id = v_rib_id and p.rib_etat = 'confirme';
    end if;
    -- A7-Q3. Ce que la validation figerait et que la facture imprime sans confirmation, pour tout auteur : l'identité du
    -- dossier — sauf celle qu'un avoir reprend de sa facture —, puis les textes de la version des paramètres en vigueur,
    -- dans l'ordre de leur saisie. Une version enregistrée avant la migration `iban_hors_des_parametres` peut en porter
    -- un : elle ne se fige pas, une autre la remplace.
    select x.libelle into v_libelle
      from (values
        (1, 'la dénomination du dossier', v_denomination),
        (2, 'la ville du greffe du dossier', v_rcs_ville),
        (3, 'les autres mentions de l''identité du dossier', v_mentions_identite),
        (4, 'les conditions d''escompte des paramètres de facturation', v_courante.escompte),
        (5, 'les pénalités de retard des paramètres de facturation', v_courante.penalites),
        (6, 'les mentions complémentaires des paramètres de facturation', v_courante.mentions_complementaires),
        (7, 'le pied de page des paramètres de facturation', v_courante.pied_de_page)
      ) as x(rang, libelle, valeur)
     where public.porte_un_iban(x.valeur)
       and (x.rang > 3 or not (v_type = 'avoir' and coalesce(v_origine.mentions_figees, false)))
     order by x.rang
     limit 1;
    if v_libelle is not null then
      raise exception 'Un IBAN figure dans % : sur une facture, un IBAN ne s''imprime que dans le RIB des paramètres de facturation, confirmé par le cabinet.',
        v_libelle using errcode = '22023';
    end if;
    -- Le mandataire : le cabinet qui valide au nom et pour le compte de son client ; personne quand c'est le client,
    -- ni sur le dossier du cabinet (LM1), où le cabinet facture en son propre nom (`est_dossier_du_cabinet`, que
    -- `numerotation_suivante` lit de même pour choisir la série).
    if v_cabinet and not public.est_dossier_du_cabinet(p_dossier_id) then
      select c.nom into v_mandataire from cabinets c where c.id = v_dossier.cabinet_id;
    end if;

    -- P5b2. L'ACOMPTE ET LA FACTURE FINALE D'UN DEVIS, sous le verrou du devis : deux validations, ou une validation et
    -- l'avoir d'un acompte, se suivent. Après les refus d'hier ; dans l'ordre et sous les mots du module.
    select l.devis_id, l.role into v_devis_lien, v_role_lien from devis_factures l where l.facture_id = v_id;
    if v_devis_lien is not null then
      perform 1 from devis d where d.id = v_devis_lien for update;
    end if;
    if v_role_lien = 'acompte' then
      -- Le cumul des acomptes en vigueur et de celui-ci : aucune ligne hors des groupes (taux, nature) du devis, aucun
      -- groupe dépassé.
      with groupes as (
        select coalesce((l.valeur->>'taux_tva')::numeric, 0) as taux, nullif(l.valeur->>'nature', '') as nature,
               sum(c.ht_centimes) as ht, min(l.ord) as rang
          from devis d
         cross join lateral jsonb_array_elements(d.lignes) with ordinality as l(valeur, ord)
         cross join lateral centimes_ligne_facture(coalesce((l.valeur->>'quantite')::numeric, 0),
           coalesce((l.valeur->>'prix_unitaire_ht')::numeric, 0), coalesce((l.valeur->>'taux_tva')::numeric, 0), false) c
         where d.id = v_devis_lien
         group by 1, 2
      ), pris as (
        select fl.taux_tva as taux, fl.nature, c.ht_centimes as ht, a.rang, fl.ordre
          from (select e.facture_id as id, e.rang from acomptes_en_vigueur(v_devis_lien) e
                union all
                select v_id, 0) as a
          join facture_lignes fl on fl.facture_id = a.id
         cross join lateral centimes_ligne_facture(fl.quantite, fl.prix_unitaire_ht, fl.taux_tva, false) c
      )
      select (select p.taux from pris p
               where not exists (select 1 from groupes g where g.taux = p.taux and g.nature is not distinct from p.nature)
               order by p.rang, p.ordre limit 1),
             (select g.taux from groupes g
               where g.ht < (select coalesce(sum(p.ht), 0) from pris p where p.taux = g.taux and p.nature is not distinct from g.nature)
               order by g.rang limit 1)
        into v_taux_absent, v_taux_depasse;
      select d.numero into v_texte from devis d where d.id = v_devis_lien;
      if v_taux_absent is not null then
        raise exception 'L’acompte porte une ligne à % que le devis % n’a pas : il ne se valide pas.',
          acompte_en_taux(v_taux_absent), v_texte using errcode = '22023';
      end if;
      if v_taux_depasse is not null then
        raise exception 'Le cumul des acomptes du devis % dépasse le devis à % : cet acompte ne se valide pas.',
          v_texte, acompte_en_taux(v_taux_depasse) using errcode = '22023';
      end if;
      -- P5B-Q5 : la finale qu'il laisserait.
      v_texte := acompte_refus_de_la_finale_laissee(v_devis_lien,
        (select coalesce(jsonb_agg(jsonb_build_object('prix_unitaire_ht', fl.prix_unitaire_ht, 'taux_tva', fl.taux_tva)
                                   order by fl.ordre), '[]'::jsonb)
           from facture_lignes fl where fl.facture_id = v_id));
      if v_texte is not null then
        raise exception '%', v_texte using errcode = '22023';
      end if;
    elsif v_role_lien = 'finale' then
      if exists (select 1 from devis_factures l join factures_emises f on f.id = l.facture_id
                  where l.devis_id = v_devis_lien and l.role = 'acompte' and f.statut <> 'validee') then
        raise exception 'Un acompte du devis est encore en brouillon : la facture finale ne se valide qu’une fois ses acomptes validés ou supprimés.'
          using errcode = '22023';
      end if;
      -- Chaque acompte en vigueur, repris exactement : chacune de ses lignes une fois, à la quantité -1, au même prix, taux
      -- et nature.
      select e.numero into v_texte
        from acomptes_en_vigueur(v_devis_lien) e
       where (select string_agg(k.cle, ';' order by k.cle collate "C")
                from (select trim_scale(fl.prix_unitaire_ht)::text || '|' || trim_scale(fl.taux_tva)::text || '|'
                             || coalesce(fl.nature, '') as cle
                        from facture_lignes fl where fl.facture_id = e.facture_id) as k)
             is distinct from
             (select string_agg(k.cle, ';' order by k.cle collate "C")
                from (select trim_scale(fl.prix_unitaire_ht)::text || '|' || trim_scale(fl.taux_tva)::text || '|'
                             || coalesce(fl.nature, '') as cle
                        from facture_lignes fl
                       where fl.facture_id = v_id and fl.reprise_facture_id = e.facture_id and fl.quantite = -1) as k)
          or exists (select 1 from facture_lignes fl
                      where fl.facture_id = v_id and fl.reprise_facture_id = e.facture_id and fl.quantite <> -1)
       order by e.rang
       limit 1;
      if v_texte is not null then
        raise exception 'La facture finale ne reprend pas exactement l’acompte % : chacune de ses lignes s’y reprend une fois, au signe opposé.',
          v_texte using errcode = '22023';
      end if;
      select coalesce(a.numero, fl.reprise_facture_id::text) into v_texte
        from facture_lignes fl
        left join factures_emises a on a.id = fl.reprise_facture_id
       where fl.facture_id = v_id and fl.reprise_facture_id is not null
         and not exists (select 1 from acomptes_en_vigueur(v_devis_lien) e where e.facture_id = fl.reprise_facture_id)
       order by fl.ordre
       limit 1;
      if v_texte is not null then
        raise exception 'La facture finale reprend l’acompte %, qui n’est plus un acompte en vigueur de son devis (validé et non crédité).',
          v_texte using errcode = '22023';
      end if;
      -- `refusDeLaFinale` : aucun taux négatif, en HT puis en TVA, dans l'ordre de première apparition.
      with t as (
        select fl.taux_tva as taux, min(fl.ordre) as rang, sum(c.ht_centimes) as ht, sum(c.tva_centimes) as tva
          from facture_lignes fl
         cross join lateral centimes_ligne_facture(fl.quantite, fl.prix_unitaire_ht, fl.taux_tva, false) c
         where fl.facture_id = v_id
         group by fl.taux_tva
      )
      select (select t.taux from t where t.ht < 0 order by t.rang limit 1),
             (select t.taux from t where t.tva < 0 order by t.rang limit 1)
        into v_taux_absent, v_taux_depasse;
      if v_taux_absent is not null then
        raise exception 'La facture finale serait négative à % : les acomptes repris dépassent le devis.',
          acompte_en_taux(v_taux_absent) using errcode = '22023';
      end if;
      if v_taux_depasse is not null then
        raise exception 'La facture finale porterait une TVA négative à % : les acomptes repris en ont pris plus que le devis n’en porte.',
          acompte_en_taux(v_taux_depasse) using errcode = '22023';
      end if;
    end if;

    -- Le numéro est consommé ici, dans la même transaction que la validation qu'il accompagne. S'il
    -- était pris à part et que la suite échouait, il était perdu : un trou dans une suite annuelle
    -- qui, en facturation française, ne doit pas en avoir.
    v_numero := attribuer_numero_facture(p_dossier_id, extract(year from v_date_emission)::integer, v_type);
    -- Le réglage dit à la garde des factures validées (étape c, premier temps, seconde migration) que CETTE facture
    -- se valide par cette fonction ; il ne vaut que pour elle, et il est retiré aussitôt.
    perform set_config('jd.validation_facture', v_id::text, true);
    update factures_emises
    set statut = 'validee', numero = v_numero, validated_at = now(), option_debits = v_option_debits,
        valide_par = auth.uid(),
        mentions_figees = true,
        statut_tva = v_statut_tva, article_exoneration = v_article_exoneration,
        numero_tva_attribue = v_numero_tva_attribue, numero_tva_imprime = v_numero_tva,
        denomination_imprimee = v_denomination, forme_juridique = v_forme_juridique, capital = v_capital,
        rcs_ville = v_rcs_ville, mentions_identite = v_mentions_identite,
        parametres_id = v_courante.id, moyen_prefere = v_courante.moyen_prefere, escompte = v_courante.escompte,
        penalites = v_courante.penalites, mentions_complementaires = v_courante.mentions_complementaires,
        pied_de_page = v_courante.pied_de_page, logo_chemin = v_courante.logo_chemin, logo_sha256 = v_courante.logo_sha256,
        rib_parametres_id = v_rib.id, iban_imprime = v_rib.iban, bic_imprime = v_rib.bic,
        titulaire_imprime = v_rib.titulaire_compte,
        mandataire_nom = v_mandataire
    where id = v_id;
    perform set_config('jd.validation_facture', '', true);
  end if;

  return query select v_id, v_numero;
end;
$function$;

-- ══ 6. La garde des remises ══
create function public.garder_remises_des_lignes() returns trigger
language plpgsql security definer set search_path = public as $function$
declare
  v_type text;
  v_statut text;
  v_acompte boolean;
  v_origine uuid;
  v_brut bigint;
begin
  if new.remise_centimes is null then
    return new;
  end if;
  -- Une ligne qui reprend un acompte le déduit tel qu'il a été facturé (P5b2) : elle ne se remise pas.
  if new.reprise_facture_id is not null then
    raise exception 'Ligne % : une ligne qui reprend un acompte ne porte pas de remise.', new.ordre + 1 using errcode = '23514';
  end if;
  select f.type, f.statut, f.acompte, f.facture_origine_id into v_type, v_statut, v_acompte, v_origine
    from public.factures_emises f where f.id = new.facture_id;
  -- Une facture reprise de l'ancien logiciel garde ses lignes telles qu'importées, sous leur calcul à elles
  -- (`montants_par_taux_du_document`) : son HT est déjà net.
  if v_statut = 'importee' then
    raise exception 'Ligne % : une facture reprise de l’ancien logiciel ne porte pas de remise par ligne : son montant hors taxes est déjà net.',
      new.ordre + 1 using errcode = '23514';
  end if;
  -- L'acompte se calcule du devis, et la facture finale reprend ses acomptes ligne à ligne : la remise naîtra sur le devis (RL7).
  if coalesce(v_acompte, false)
     or exists (select 1 from public.devis_factures l where l.facture_id = new.facture_id or l.facture_id = v_origine)
     or exists (select 1 from public.factures_emises o where o.id = v_origine and o.acompte) then
    raise exception 'Ligne % : une facture d’acompte, une facture tirée d’un devis et leurs avoirs ne portent pas encore de remise par ligne.',
      new.ordre + 1 using errcode = '23514';
  end if;
  -- Le HT brut, dans le sens du document : la remise s'en retranche, du net nul (la ligne offerte) au brut entier.
  select c.ht_centimes into v_brut
    from public.centimes_ligne_facture(new.quantite, new.prix_unitaire_ht, new.taux_tva, v_type = 'avoir') c;
  if v_brut <= 0 then
    raise exception 'Ligne % : une remise se porte sur une ligne d’un montant positif, jamais sur une ligne nulle ou de réduction.',
      new.ordre + 1 using errcode = '23514';
  end if;
  if new.remise_centimes > v_brut then
    raise exception 'Ligne % : la remise de % € dépasse le montant hors taxes de la ligne, % €.', new.ordre + 1,
      replace(to_char(new.remise_centimes / 100.0, 'FM999999999999990.00'), '.', ','),
      replace(to_char(v_brut / 100.0, 'FM999999999999990.00'), '.', ',') using errcode = '23514';
  end if;
  return new;
end
$function$;
revoke all on function public.garder_remises_des_lignes() from public, anon, authenticated;
comment on function public.garder_remises_des_lignes() is
  'La garde des remises de ligne (RL1, préparée 42) : ni sur une reprise d''acompte, une facture reprise, la chaîne d''un devis ; seulement sur une ligne au brut positif, sans le dépasser. Les mots de refusDesRemises (src/lib/remiseParLigne.ts).';
create trigger facture_lignes_remises before insert or update on public.facture_lignes
  for each row when (new.remise_centimes is not null) execute function public.garder_remises_des_lignes();

-- ══ 7. La garde de fin ══
do $fin$
begin
  if strpos((select p.prosrc from pg_proc p where p.oid = 'public.montants_par_taux_facture(uuid)'::regprocedure), 'centimes_ligne_remisee') = 0
     or strpos((select p.prosrc from pg_proc p where p.oid = 'public.garder_montants_a_la_validation()'::regprocedure), 'centimes_ligne_remisee') = 0
     or strpos((select p.prosrc from pg_proc p where p.oid = 'public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)'::regprocedure), 'remise_motif') = 0
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.facture_lignes'::regclass and t.tgname = 'facture_lignes_remises'
                      and t.tgfoid = 'public.garder_remises_des_lignes()'::regprocedure)
     or has_function_privilege('authenticated', 'public.garder_remises_des_lignes()', 'execute')
     or has_function_privilege('authenticated', 'public.centimes_ligne_remisee(numeric, numeric, numeric, boolean, bigint)', 'execute') then
    raise exception 'Garde de fin : la remise par ligne n''est pas en place comme écrit.';
  end if;
end
$fin$;

-- LA FACTURE À UN CLIENT ÉTABLI HORS DE FRANCE (ligne 28.5, étape e7a ; la réponse du cabinet à 28.5e-Q8, le 31/10/2026 :
-- « oui »). PRÉPARÉE le 07/11/2026, PAS APPLIQUÉE. Le récit : HISTORIQUE.md, « LA FACTURE À UN CLIENT ÉTABLI HORS DE
-- FRANCE, EN BASE (E7A, LIGNE 28.5) (PRÉPARÉE, PAS APPLIQUÉE) ». Le module qui la redit : src/lib/factureInternationale.ts
-- (`FACTURE_INTERNATIONALE_EXPORTEE`, baissé) ; son essai : supabase/essais/factureInternationale.sql ; son retour :
-- supabase/preparees/retour/20261107120100_retour_facture_internationale.sql.
--
-- POURQUOI : une facture à un client établi hors de France ne disait ni son pays, ni son numéro de TVA, ni le régime de
-- l'opération, ni la mention qui va avec — une lacune des mentions obligatoires, dont l'e-reporting international a aussi
-- besoin (e7 de « L'E-REPORTING : LA CONCEPTION », § 1.7, 3, et § 3.5).
--
-- CE QU'ELLE POSE :
--   1. Trois colonnes de `factures_emises`, nulles sur une facture d'avant, saisies sur le brouillon et FIGÉES avec la
--      validation par la garde d'hier (toute colonne d'une facture validée hors de `v_modifiables`) : `client_pays`, le
--      pays où le client est établi (ISO 3166-1 alpha-2 ; ni la France, ni Monaco, ni l'outre-mer, comme la fiche d'un achat
--      hors de France) ; `client_numero_tva`, son numéro de TVA, préfixé du code de son pays (EL pour la Grèce) ;
--      `regime_international`, le régime de l'opération, une VALEUR d'où l'application tire la mention imprimée, le code
--      de catégorie de TVA et le motif VATEX du CII, et la catégorie de l'e-reporting — jamais un texte de l'appelant
--      (la règle d'A7a) :
--        autoliquidation_ue           une prestation de services à une entreprise établie dans un autre État membre, située
--                                     chez elle (CGI, art. 259, 1°), la taxe due par elle (directive 2006/112/CE, art. 44
--                                     et 196) : « Autoliquidation » (CGI, ann. II, art. 242 nonies A, I, 13°) et les deux
--                                     numéros de TVA (I, 4°) — BOI-TVA-DECLA-30-20-20-30, § 90, § 100, § 105 ; AE ;
--        prestation_hors_ue           la même, à une entreprise établie hors de l'Union (art. 259, 1°) : hors du champ de la
--                                     TVA française ; O ;
--        livraison_intracommunautaire des biens expédiés à une entreprise d'un autre État membre, exonérés (CGI, art. 262
--                                     ter, I) : la mention de l'exonération et les deux numéros (I, 3°) — même BOFiP, § 50
--                                     et § 70 ; K. Jamais d'un dossier en franchise en base : la franchise exclut cette
--                                     exonération (directive 2006/112/CE, art. 139, 1, premier alinéa), son client n'a
--                                     aucune acquisition intracommunautaire à déclarer (art. 2, 1, b), i)), et sa vente se
--                                     facture au régime taxable_en_france, sous la mention de la franchise (art. 293 B) ;
--        exportation                  des biens expédiés hors de l'Union, exonérés (CGI, art. 262, I) : la mention de
--                                     l'exonération (art. 242 nonies A, I) ; G ;
--        taxable_en_france            une opération que la TVA française taxe (art. 259 A, ou la règle du 259, 2° pour un
--                                     particulier) : la facture d'une opération en France, sa mention de TVA celle du
--                                     dossier, comme hier ; S, ou E pour un dossier en franchise ou exonéré ;
--        hors_champ                   une prestation de l'art. 259 B à un particulier établi hors de l'Union : hors du champ
--                                     de la TVA française ; O ; à l'e-reporting, TNT1 (règle G1.68).
--   2. Trois contraintes de FORME (les relations se jugent à la validation, en mots) : le pays, deux capitales hors de la
--      France, de Monaco et de l'outre-mer ; le numéro, deux capitales et deux à dix-huit chiffres, capitales, « + » ou
--      « * » (les numéros de l'Union en ont au plus douze ; un numéro suisse ou norvégien, davantage) ; le régime, l'un des
--      six.
--   3. `enregistrer_facture` : le brouillon écrit les trois colonnes, une clé absente garde la valeur en place (la
--      famille « lecture → formulaire → écriture de tous les champs », comme les mentions de la ligne 28.5) ; l'avoir les
--      reprend de sa facture ; la recherche d'un IBAN dans ce que la facture imprime (A7-Q3) lit le numéro de TVA du
--      client, qu'un IBAN de vingt caractères au plus peut imiter. Rien d'autre ne change : son corps est celui de l'export
--      (20261105231034_acomptes_des_devis), vérifié ci-dessous à son empreinte, et seules les lignes marquées « E7a » s'y
--      ajoutent ; ses droits restent ceux d'hier (`create or replace` les garde).
--   4. La garde des factures (`garder_factures_validees`, l'export 20261102112003, vérifiée de même) : à la validation
--      d'une facture ou d'un avoir qui porte l'une des trois colonnes, seize refus en 22023 (le bloc « E7A »), dans
--      l'ordre que le module redit — le pays manque ; il n'est pas attribué ; le régime manque ; le client n'est ni
--      « établi hors de France » ni un particulier ; le hors champ du 259 B à une entreprise ; une autoliquidation, une
--      prestation hors de l'Union ou une livraison intracommunautaire à un particulier ; une livraison
--      intracommunautaire d'un dossier en franchise en base (directive 2006/112/CE, art. 139, 1, premier alinéa), ses
--      mots renvoyant au régime taxable_en_france et à la mention de la franchise ; l'Union exigée ou exclue par le
--      régime ; la nature (biens ou services) que le régime impose ; le numéro de TVA du client exigé (I, 3° et 4°), son
--      préfixe (EN 16931, BR-CO-09), sa longueur dans l'Union ; le numéro de TVA du VENDEUR exigé par une
--      autoliquidation ou une livraison intracommunautaire — un exonéré sans numéro attribué, un franchisé de même pour
--      une autoliquidation (CGI, art. 286 ter ; BOI-TVA-DECLA-20-10-20, § 40), un statut à préciser, un SIRET de l'émetteur
--      illisible, chacun sous son remède — ; une ligne taxée
--      ou une TVA non nulle sous un régime que la TVA française ne taxe pas. L'avoir reprend de sa facture tout ce que le
--      bloc lit hors de ses lignes et de sa TVA (les trois colonnes, le type du client, la nature et, figés avec elle, le
--      statut de TVA et le numéro du vendeur) : il passe où elle a passé, seule une ligne taxée le refuse, et un avoir au
--      taux 0 se valide toujours. Puis la mention de TVA du dossier (le refus 3 d'hier) ne s'exige plus que d'une
--      opération que la TVA française taxe, et une opération qu'elle ne taxe pas se refuse si ses mentions légales la
--      portent (elle dirait une autre raison que la sienne), d'une facture comme d'un avoir. Une facture ou un avoir qui
--      ne porte aucune des trois colonnes se valide comme hier, au caractère près ; la restauration n'y passe pas.
--
-- LES SOURCES (publiques ; les normes AFNOR XP Z12-012 et XP Z12-013 ne s'utilisent pas) : CGI, art. 259, 259 A, 259 B,
-- 262, I, 262 ter, I, 283, 2, 286 ter, et ann. II, art. 242 nonies A, I ; BOFiP, BOI-TVA-DECLA-30-20-20-30 (mentions
-- spécifiques à certaines opérations), § 50 à § 105, lues le 07/11/2026 dans ses versions publiées le 18/10/2013 et le
-- 25/09/2019 (celle du 08/01/2025 n'est pas relue) ; BOI-TVA-DECLA-20-10-20, § 40 (le numéro attribué) ; directive
-- 2006/112/CE, art. 44 et 196 ; norme EN 16931-1 : codes de catégorie de TVA (UNTDID 5305) AE, K, G, O, E et S, règles
-- BR-AE-02, BR-IC-02, BR-G-02, BR-O-02 et BR-CO-09, liste VATEX (VATEX-EU-AE, -IC, -G, -O) ; DGFiP, spécifications
-- externes de la facturation électronique, v3.2, annexe 7 (règles G1.68, G2.33).
--
-- CE QU'ELLE NE FAIT PAS : aucune policy, aucun droit, aucune table, aucune donnée touchée ; ni le formulaire ni l'aperçu
-- (e7b), ni le CII ni l'e-reporting (e7c), qui liront ces colonnes ; elle n'exige pas encore le pays et le régime d'une
-- facture « établie hors de France » qui n'en porte aucun : ce resserrement vient après l'écran (E7A-Q2).
--
-- LIMITE CONNUE (E7A-Q4, au cabinet) : l'Union se lit au code ISO du pays où le client est établi, la liste de la fiche
-- d'un achat hors de France. Les territoires d'un État membre exclus du territoire de la TVA de l'Union (directive
-- 2006/112/CE, art. 6 : les îles Canaries, Ceuta, Melilla, le mont Athos, Heligoland, Büsingen, Livigno, Campione
-- d'Italia…) portent le code de leur État : un client qui y est établi s'y lit dans l'Union, une autoliquidation ou une
-- livraison intracommunautaire passent, une exportation se refuse. À l'inverse, l'Irlande du Nord (GB) suit les règles de
-- l'Union pour les biens, sous un numéro de TVA préfixé XI, que le préfixe et l'Union refusent ici. Aucune liste de ces
-- territoires n'est écrite : le cabinet dit s'il en faut une, et laquelle.
--
-- ELLE SE COLLE : le corps d'`enregistrer_facture` remplace les lignes d'un brouillon (une instruction de retrait, comme
-- hier) ; `apply_migration` attendrait une confirmation. Le cabinet la colle dans l'éditeur SQL de Supabase, dans une
-- transaction, avec sa ligne d'historique (version 20261107120000, nom facture_internationale, ce texte). Ni retour
-- chariot ; ni barre oblique inverse hors de celles que les corps recopiés portent déjà.

do $garde$
begin
  if exists (select 1 from information_schema.columns c
              where c.table_schema = 'public' and c.table_name = 'factures_emises'
                and c.column_name in ('client_pays', 'client_numero_tva', 'regime_international')) then
    raise exception 'La migration facture_internationale est déjà en base (une de ses trois colonnes) : elle ne se rejoue pas.';
  end if;
  if (select count(*) from information_schema.columns c
       where c.table_schema = 'public' and c.table_name = 'factures_emises'
         and c.column_name in ('type_client', 'nature_operation', 'numero_tva_imprime', 'mentions_figees')) <> 4 then
    raise exception 'La base n''a pas les mentions de la ligne 28.5 ni les mentions figées (A7a) : cette migration les suppose.';
  end if;
  if (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'enregistrer_facture') <> 1
     or (select count(*) from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'garder_factures_validees') <> 1
     or (select md5(p.prosrc) from pg_proc p
          where p.oid = to_regprocedure('public.enregistrer_facture(uuid, uuid, jsonb, jsonb, boolean)')) is distinct from '6dc9348ceef8ae5fd72568748e60fa6b'
     or (select md5(p.prosrc) from pg_proc p
          where p.oid = to_regprocedure('public.garder_factures_validees()')) is distinct from 'd79a5f95f74afe0077049c4b2531ebe3' then
    raise exception 'enregistrer_facture ou garder_factures_validees n''est plus celle que cette migration remplace (empreintes de l''export, 20261105231034 et 20261102112003) : la relire contre la base avant de l''appliquer.';
  end if;
end
$garde$;

-- ══ 1. Les trois colonnes ══════════
alter table public.factures_emises
  add column client_pays text,
  add column client_numero_tva text,
  add column regime_international text;

-- ══ 2. Leurs formes ══════════
alter table public.factures_emises
  add constraint factures_emises_client_pays_check
    check (client_pays ~ '^[A-Z]{2}$'
      and client_pays not in ('FR', 'MC', 'GP', 'MQ', 'RE', 'GF', 'YT', 'PM', 'BL', 'MF', 'WF', 'PF', 'NC', 'TF')),
  add constraint factures_emises_client_numero_tva_check
    check (client_numero_tva ~ '^[A-Z]{2}[0-9A-Z+*]{2,18}$'),
  add constraint factures_emises_regime_international_check
    check (regime_international in ('autoliquidation_ue', 'prestation_hors_ue', 'livraison_intracommunautaire',
                                    'exportation', 'taxable_en_france', 'hors_champ'));

comment on column public.factures_emises.client_pays is
  'Le pays où le client est établi, hors de France (E7a) : ISO 3166-1 alpha-2, ni la France, ni Monaco, ni l''outre-mer. '
  'Saisi sur le brouillon, figé avec la validation ; nul sur une facture d''avant.';
comment on column public.factures_emises.client_numero_tva is
  'Le numéro de TVA du client établi hors de France (CGI, ann. II, art. 242 nonies A, I, 3° et 4°), préfixé du code de son '
  'pays (EL pour la Grèce ; EN 16931, BR-CO-09), sans blanc ni ponctuation. Exigé par une autoliquidation et une livraison '
  'intracommunautaire ; figé avec la validation.';
comment on column public.factures_emises.regime_international is
  'Le régime de l''opération pour un client établi hors de France (E7a), figé avec la validation : une VALEUR, dont '
  'l''application tire la mention imprimée (src/lib/factureInternationale.ts, mentionDuRegime) — autoliquidation_ue : '
  '« Autoliquidation (art. 196 de la directive 2006/112/CE). » ; prestation_hors_ue : « TVA non applicable, art. 259, 1° du '
  'CGI. » ; livraison_intracommunautaire : « Exonération de TVA, art. 262 ter, I du CGI. » ; exportation : « Exonération de '
  'TVA, art. 262, I du CGI. » ; taxable_en_france : la mention de TVA du dossier ; hors_champ : « TVA non applicable, art. '
  '259 B du CGI. ».';

-- ══ 3. `enregistrer_facture` : les trois colonnes écrites (le brouillon, l'avoir), le numéro du client lu pour un IBAN ══════════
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
    if v_origine.type <> 'facture' or v_origine.statut <> 'validee' then
      raise exception 'Un avoir corrige une facture validée, jamais un brouillon ni un autre avoir.' using errcode = '22023';
    end if;
    if v_date_emission < v_origine.date_emission then
      raise exception 'Un avoir ne précède pas la facture qu''il corrige (émise le %).',
        to_char(v_origine.date_emission, 'DD/MM/YYYY') using errcode = '22023';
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
                      or fl.nature is distinct from l.valeur->>'nature')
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
      contact_id,
      client_pays, client_numero_tva, regime_international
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
      v_origine.contact_id,
      -- E7a : l'avoir reprend de sa facture le pays du client, son numéro de TVA et le régime de l'opération — il défait
      -- l'opération telle qu'elle a été facturée, comme il en reprend les parties.
      v_origine.client_pays, v_origine.client_numero_tva, v_origine.regime_international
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
      contact_id,
      client_pays, client_numero_tva, regime_international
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
      (p_facture->>'contact_id')::uuid,
      -- E7a : le pays du client établi hors de France, son numéro de TVA, le régime de l'opération.
      nullif(p_facture->>'client_pays', ''), nullif(p_facture->>'client_numero_tva', ''),
      nullif(p_facture->>'regime_international', '')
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
      -- E7a : comme les mentions de la ligne 28.5, une clé absente garde la valeur en place.
      client_pays = case when p_facture ? 'client_pays' then nullif(p_facture->>'client_pays', '') else client_pays end,
      client_numero_tva = case when p_facture ? 'client_numero_tva'
        then nullif(p_facture->>'client_numero_tva', '') else client_numero_tva end,
      regime_international = case when p_facture ? 'regime_international'
        then nullif(p_facture->>'regime_international', '') else regime_international end,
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
    insert into facture_lignes (facture_id, ordre, designation, quantite, prix_unitaire_ht, taux_tva, unite, reference, article_id, nature,
      reprise_facture_id)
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
           (l.valeur->>'reprise_facture_id')::uuid
    from jsonb_array_elements(p_lignes) with ordinality as l(valeur, ord);
    perform set_config('jd.reprises_facture', '', true);
  end if;

  -- A7-Q3. UN IBAN DANS UN TEXTE LIBRE QUE LA FACTURE IMPRIME, quel que soit l'auteur, à chaque enregistrement : sur la
  -- facture telle qu'elle est écrite — ce qu'elle garde d'un brouillon compris —, dans l'ordre où elle s'imprime :
  -- l'émetteur, le client, l'adresse de livraison, le code service et le numéro d'engagement, chaque ligne (sa désignation,
  -- puis sa référence), la mention légale. D'un avoir, ses lignes et sa mention légale seules : le reste est la copie de
  -- sa facture, qu'il ne rejuge pas. Les notes et l'adresse électronique du client ne s'impriment pas.
  select t.libelle into v_libelle
    from (select x.rang, 0 as ligne, x.libelle, x.valeur
            from factures_emises f
            cross join lateral (values
              (1, 'le nom de l''émetteur', f.emetteur_nom), (2, 'l''adresse de l''émetteur', f.emetteur_adresse),
              (3, 'le SIRET de l''émetteur', f.emetteur_siret), (4, 'le nom du client', f.tiers_nom),
              (5, 'l''adresse du client', f.tiers_adresse), (6, 'le SIRET du client', f.tiers_siret),
              -- E7a : le numéro de TVA du client s'imprime avec lui (un IBAN de vingt caractères au plus en a la forme).
              (6.5, 'le numéro de TVA du client', f.client_numero_tva),
              (7, 'l''adresse de livraison', f.livraison_adresse), (8, 'le code postal de livraison', f.livraison_code_postal),
              (9, 'la ville de livraison', f.livraison_ville), (10, 'le code service', f.code_service),
              (11, 'le numéro d''engagement', f.numero_engagement), (13, 'la mention légale', f.mentions_legales)
            ) as x(rang, libelle, valeur)
           where f.id = v_id and (v_type <> 'avoir' or x.rang = 13)
          union all
          select 12, l.ordre * 2 + y.rang, y.quoi || ' de la ligne ' || (l.ordre + 1), y.valeur
            from facture_lignes l
            cross join lateral (values (1, 'la désignation', l.designation), (2, 'la référence', l.reference)) as y(rang, quoi, valeur)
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
    -- Le mandataire : le cabinet qui valide au nom et pour le compte de son client ; personne quand c'est le client.
    if v_cabinet then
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

-- ══ 4. La garde : le bloc d'E7a, et la mention de TVA du dossier selon le régime ══════════
create or replace function public.garder_factures_validees() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Ce que l'envoi d'une facture validée écrit après coup. Une colonne qu'une étape suivante écrira sur une facture
  -- validée (le dépôt chez la plateforme du client) s'inscrit ici, dans sa migration : facturesFigees.test.ts compare
  -- cette liste à ce que les Edge Functions et l'application écrivent.
  v_modifiables constant text[] := array['tiers_email', 'superpdp_invoice_id', 'superpdp_dernier_statut'];
  -- Correction de la facture (31/10/2026) : ce que la validation exige.
  v_mention text;
  v_aujourdhui date;
  v_numero_suivi text;
  v_date_suivie date;
  -- E7a (07/11/2026) : la facture à un client établi hors de France. Les 249 codes attribués de l'ISO 3166-1 et les
  -- vingt-six autres États membres de l'Union, ceux de la fiche d'un achat hors de France (20261010081009). L'Union s'y
  -- lit au code du pays : un territoire exclu de la TVA de l'Union (les îles Canaries…) s'y lit comme son État, une
  -- limite connue (l'en-tête, E7A-Q4).
  v_pays_iso constant text[] := array[
    'AD','AE','AF','AG','AI','AL','AM','AO','AQ','AR','AS','AT','AU','AW','AX','AZ','BA','BB','BD','BE','BF','BG','BH',
    'BI','BJ','BL','BM','BN','BO','BQ','BR','BS','BT','BV','BW','BY','BZ','CA','CC','CD','CF','CG','CH','CI','CK','CL',
    'CM','CN','CO','CR','CU','CV','CW','CX','CY','CZ','DE','DJ','DK','DM','DO','DZ','EC','EE','EG','EH','ER','ES','ET',
    'FI','FJ','FK','FM','FO','FR','GA','GB','GD','GE','GF','GG','GH','GI','GL','GM','GN','GP','GQ','GR','GS','GT','GU',
    'GW','GY','HK','HM','HN','HR','HT','HU','ID','IE','IL','IM','IN','IO','IQ','IR','IS','IT','JE','JM','JO','JP','KE',
    'KG','KH','KI','KM','KN','KP','KR','KW','KY','KZ','LA','LB','LC','LI','LK','LR','LS','LT','LU','LV','LY','MA','MC',
    'MD','ME','MF','MG','MH','MK','ML','MM','MN','MO','MP','MQ','MR','MS','MT','MU','MV','MW','MX','MY','MZ','NA','NC',
    'NE','NF','NG','NI','NL','NO','NP','NR','NU','NZ','OM','PA','PE','PF','PG','PH','PK','PL','PM','PN','PR','PS','PT',
    'PW','PY','QA','RE','RO','RS','RU','RW','SA','SB','SC','SD','SE','SG','SH','SI','SJ','SK','SL','SM','SN','SO','SR',
    'SS','ST','SV','SX','SY','SZ','TC','TD','TF','TG','TH','TJ','TK','TL','TM','TN','TO','TR','TT','TV','TW','TZ','UA',
    'UG','UM','US','UY','UZ','VA','VC','VE','VG','VI','VN','VU','WF','WS','YE','YT','ZA','ZM','ZW'];
  v_union constant text[] := array[
    'AT','BE','BG','CY','CZ','DE','DK','EE','ES','FI','GR','HR','HU','IE','IT','LT','LU','LV','MT','NL','PL','PT','RO','SE',
    'SI','SK'];
  v_regime_lu text;
  v_hors_tva boolean;
  v_prefixe text;
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.dossiers where id = old.dossier_id) then
      return old;
    end if;
    if old.statut = 'validee' then
      raise exception 'La facture % est validée : elle ne se supprime plus — la corriger passe par un avoir.', old.numero
        using errcode = '23514';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if new.dossier_id is distinct from old.dossier_id then
      raise exception 'Une facture ne change pas de dossier.' using errcode = '23514';
    end if;
    if old.statut = 'validee' then
      -- Le second passage d'une restauration repose le lien d'un avoir vers sa facture, et rien d'autre.
      if old.type = 'avoir' and old.facture_origine_id is null and new.facture_origine_id is not null
         and to_jsonb(new) - 'facture_origine_id' = to_jsonb(old) - 'facture_origine_id'
         and public.restauration_des_factures(old.dossier_id) then
        return new;
      end if;
      if to_jsonb(new) - v_modifiables is distinct from to_jsonb(old) - v_modifiables then
        raise exception 'La facture % est validée : elle ne se modifie plus — la corriger passe par un avoir.', old.numero
          using errcode = '23514';
      end if;
      return new;
    end if;
    if new.type is distinct from old.type or new.facture_origine_id is distinct from old.facture_origine_id then
      raise exception 'Une facture ne devient pas un avoir : un avoir se crée par enregistrer_facture, qui le valide aussitôt.'
        using errcode = '42501';
    end if;
    if new.statut = 'validee'
       and coalesce(current_setting('jd.validation_facture', true), '') is distinct from new.id::text then
      raise exception 'Une facture ne se valide que par enregistrer_facture, qui lui donne son numéro.'
        using errcode = '42501';
    end if;
    -- CE QUE LA VALIDATION EXIGE DE LA FACTURE (correction de la facture, 31/10/2026). Sa légitimité établie — le réglage
    -- annonce CETTE facture : `enregistrer_facture` la valide, après ses propres refus, et vient de prendre son numéro
    -- sous le verrou de sa série (`prochain_numero_facture`), tenu jusqu'à la fin de la transaction —, la facture se juge
    -- telle que cette écriture la fige : le statut de TVA et l'article qu'elle fige (ceux du dossier, ou, pour un avoir,
    -- ceux de sa facture), ses mentions légales, sa date d'émission et son numéro. Dans cet ordre, en 22023, sous les
    -- mots que src/lib/validationDeLaFacture.ts redit avant le clic :
    --   1. une facture d'un dossier au statut de TVA à préciser, pour un accès « Ventes » : la mention de TVA et le numéro
    --      de TVA qu'elle imprime en dépendent, et une facture validée ne se corrige que par un avoir ; le cabinet la
    --      valide encore (FACTURE-Q1, la réponse du cabinet du 02/11/2026 : « seulement depuis l'espace client »). Un
    --      avoir n'en est pas jugé : il défait une facture telle qu'elle a été faite, et cette voie reste toujours ouverte ;
    --   2. une facture d'un dossier exonéré sans article d'exonération, pour un accès « Ventes » (FACTURE-Q2) : la mention
    --      qu'elle porte en dépend, et le cabinet seul choisit l'article (onglet TVA) ; le cabinet, qui saisit à la main la
    --      mention d'un article hors de la liste, valide encore. Ces deux refus ne parviennent qu'au client : leurs mots
    --      ne renvoient à aucun onglet ;
    --   3. des mentions légales sans la mention de TVA de ce statut, d'une facture comme d'un avoir, pour tout auteur, au
    --      caractère près : « TVA non applicable, art. 293 B du CGI. » en franchise en base (CGI, art. 293 B), la
    --      disposition qui exonère pour un dossier exonéré (CGI, ann. II, art. 242 nonies A, I) — les textes de
    --      `mentionTva` (src/lib/statutTva.ts), que validationDeLaFacture.test.ts confronte à ceux-ci ;
    --   4. une date d'émission à venir, après le jour de Paris ;
    --   5. une date d'émission antérieure à la plus récente des factures validées de sa série — même dossier, même lettre,
    --      même année : un numéro n'est jamais daté d'avant celui qui le précède (CGI, ann. II, art. 242 nonies A, I, 7° :
    --      « une séquence chronologique et continue »). Le verrou de la série est tenu : deux validations concurrentes
    --      se suivent, et la seconde lit la date de la première.
    -- La restauration n'y passe pas : elle insère des factures validées, elle n'en valide aucune.
    if new.statut = 'validee' then
      if new.type = 'facture' and new.statut_tva is null
         and not public.admin_du_dossier(new.dossier_id) then
        raise exception 'Le statut de TVA du dossier est à préciser : la mention de TVA et le numéro de TVA qu''une facture imprime en dépendent. Le cabinet le précise avant qu''une facture se valide depuis l''espace client.'
          using errcode = '22023';
      end if;
      if new.type = 'facture' and new.statut_tva = 'exonere' and new.article_exoneration is null
         and not public.admin_du_dossier(new.dossier_id) then
        raise exception 'Le dossier est exonéré de TVA sans article d''exonération : la mention qu''une facture porte en dépend. Le cabinet choisit l''article avant qu''une facture se valide depuis l''espace client.'
          using errcode = '22023';
      end if;
      -- ── DÉBUT E7A ── LA FACTURE À UN CLIENT ÉTABLI HORS DE FRANCE (ligne 28.5, étape e7a, 07/11/2026). Le pays où le
      -- client est établi, son numéro de TVA et le régime de l'opération, saisis sur le brouillon et figés avec lui. Une
      -- facture, et l'avoir qui les reprend d'elle : il en reprend aussi tout ce que ce bloc lit hors de ses lignes et de
      -- sa TVA (le type du client, la nature et, figés avec elle, le statut de TVA et le numéro du vendeur), passe où elle
      -- a passé, et seule une ligne taxée le refuse — un avoir au taux 0 se valide toujours, cette voie reste ouverte.
      -- Une facture ou un avoir qui n'en porte aucune n'en est pas jugé : il se valide comme hier. Dans cet ordre, en
      -- 22023, sous les mots que src/lib/factureInternationale.ts redit avant le clic (CGI, ann. II, art. 242 nonies A,
      -- I, 3°, 4° et 13° ; BOI-TVA-DECLA-30-20-20-30, § 50 à § 105 ; directive 2006/112/CE, art. 139, 1 ; norme EN
      -- 16931, BR-CO-09) :
      v_regime_lu := case new.regime_international
        when 'autoliquidation_ue' then 'une autoliquidation par le client'
        when 'prestation_hors_ue' then 'une prestation hors de l''Union'
        when 'livraison_intracommunautaire' then 'une livraison intracommunautaire'
        when 'exportation' then 'une exportation'
        when 'taxable_en_france' then 'une opération taxable en France'
        when 'hors_champ' then 'une prestation hors champ (art. 259 B du CGI)'
      end;
      if num_nonnulls(new.client_pays, new.client_numero_tva, new.regime_international) > 0 then
        if new.client_pays is null then
          raise exception 'Le pays où le client est établi manque : le régime de l''opération et le numéro de TVA du client se portent avec lui.'
            using errcode = '22023';
        end if;
        if not (new.client_pays = any (v_pays_iso)) then
          raise exception 'Le pays du client, « % », n''est pas un code de pays attribué (ISO 3166-1, deux lettres).', new.client_pays
            using errcode = '22023';
        end if;
        if new.regime_international is null then
          raise exception 'Le client est établi hors de France (%) : la facture dit le régime de l''opération, d''où vient la mention de TVA qu''elle imprime.',
            new.client_pays using errcode = '22023';
        end if;
        if new.type_client is null or new.type_client not in ('etranger', 'non_assujetti') then
          raise exception 'Un client établi hors de France est une entreprise établie hors de France ou un particulier : la facture le dit par le type de son client.'
            using errcode = '22023';
        end if;
        if new.type_client = 'etranger' and new.regime_international = 'hors_champ' then
          raise exception 'Le hors champ de l''art. 259 B du CGI ne vise qu''un client non assujetti : une entreprise établie hors de l''Union reçoit une prestation hors de l''Union (art. 259, 1° du CGI).'
            using errcode = '22023';
        end if;
        if new.type_client = 'non_assujetti'
           and new.regime_international in ('autoliquidation_ue', 'prestation_hors_ue', 'livraison_intracommunautaire') then
          raise exception 'La facture porte %, qui ne se facture qu''à une entreprise (un assujetti), jamais à un particulier.', v_regime_lu
            using errcode = '22023';
        end if;
        -- La franchise en base exclut l'exonération d'une livraison intracommunautaire (directive 2006/112/CE, art. 139,
        -- 1, premier alinéa), et l'acheteur d'un franchisé n'a pas d'acquisition à déclarer (art. 2, 1, b), i)) : sa vente
        -- se facture au régime taxable_en_france, sous la mention de la franchise, que la suite exige alors. Le statut
        -- jugé est celui que la validation fige (celui de la facture, pour un avoir).
        if new.regime_international = 'livraison_intracommunautaire' and new.statut_tva = 'franchise' then
          raise exception 'La facture porte une livraison intracommunautaire, que la franchise en base exclut : un dossier en franchise ne bénéficie pas de l''exonération de l''art. 262 ter, I du CGI (directive 2006/112/CE, art. 139, 1, premier alinéa), et son client n''a aucune acquisition intracommunautaire à déclarer. Elle porte le régime d''une opération taxable en France, sous la mention de la franchise, « TVA non applicable, art. 293 B du CGI. ».'
            using errcode = '22023';
        end if;
        if new.regime_international in ('autoliquidation_ue', 'livraison_intracommunautaire') and not (new.client_pays = any (v_union)) then
          raise exception 'La facture porte %, qui vise un client établi dans un autre État membre de l''Union : « % » n''en est pas un.',
            v_regime_lu, new.client_pays using errcode = '22023';
        end if;
        if new.regime_international in ('prestation_hors_ue', 'exportation', 'hors_champ') and new.client_pays = any (v_union) then
          raise exception 'La facture porte %, qui vise un client établi hors de l''Union : « % » en est un État membre.',
            v_regime_lu, new.client_pays using errcode = '22023';
        end if;
        if new.regime_international in ('livraison_intracommunautaire', 'exportation') and new.nature_operation is distinct from 'biens' then
          raise exception 'La facture porte %, une livraison de biens : sa nature est « biens ».', v_regime_lu using errcode = '22023';
        end if;
        if new.regime_international in ('autoliquidation_ue', 'prestation_hors_ue', 'hors_champ')
           and new.nature_operation is distinct from 'services' then
          raise exception 'La facture porte %, une prestation de services : sa nature est « services ».', v_regime_lu using errcode = '22023';
        end if;
        if new.regime_international in ('autoliquidation_ue', 'livraison_intracommunautaire') and new.client_numero_tva is null then
          raise exception 'La facture porte %, qui exige le numéro de TVA du client (CGI, ann. II, art. 242 nonies A, I, 3° et 4°).', v_regime_lu
            using errcode = '22023';
        end if;
        v_prefixe := case new.client_pays when 'GR' then 'EL' else new.client_pays end;
        if new.client_numero_tva is not null and left(new.client_numero_tva, 2) <> v_prefixe then
          raise exception 'Le numéro de TVA du client, « % », commence par le code de son pays, « % » (norme EN 16931, règle BR-CO-09).',
            new.client_numero_tva, v_prefixe using errcode = '22023';
        end if;
        if new.client_numero_tva is not null and new.client_pays = any (v_union) and length(new.client_numero_tva) > 14 then
          raise exception 'Le numéro de TVA d''un client de l''Union tient en deux lettres suivies de deux à douze chiffres ou lettres : « % » n''en a pas la forme.',
            new.client_numero_tva using errcode = '22023';
        end if;
        if new.regime_international in ('autoliquidation_ue', 'livraison_intracommunautaire') and new.numero_tva_imprime is null then
          -- Un franchisé ne parvient ici que d'une autoliquidation : sa livraison intracommunautaire s'est refusée plus haut.
          -- Le remède suit la cause du numéro manquant (numero_tva_du_vendeur, sur le statut et la case que la même écriture
          -- fige) : un statut à préciser ; la franchise ou l'exonération sans le numéro attribué ; sinon le SIRET de l'émetteur.
          raise exception 'La facture porte %, qui exige le numéro de TVA du vendeur (CGI, ann. II, art. 242 nonies A, I, 3° et 4°) : ce dossier n''en imprime aucun. %',
            v_regime_lu, case
              when new.statut_tva is null then 'Le statut de TVA du dossier est à préciser : le cabinet le précise.'
              when new.statut_tva = 'franchise' and new.numero_tva_attribue is not true then 'En franchise, le cabinet coche le numéro attribué (CGI, art. 286 ter).'
              when new.statut_tva = 'exonere' and new.numero_tva_attribue is not true then 'Exonéré, le cabinet coche le numéro attribué (CGI, art. 286 ter).'
              else 'Le SIRET de l''émetteur manque ou ne se lit pas (neuf ou quatorze chiffres, le SIREN à sa clé) : le cabinet renseigne celui du dossier.'
            end
            using errcode = '22023';
        end if;
        if new.regime_international <> 'taxable_en_france'
           and (new.montant_tva <> 0
                or exists (select 1 from public.facture_lignes fl where fl.facture_id = new.id and fl.taux_tva <> 0)) then
          raise exception 'La facture porte %, que la TVA française ne taxe pas : chaque ligne est au taux 0.', v_regime_lu
            using errcode = '22023';
        end if;
      end if;
      -- ── FIN E7A ──
      v_mention := case
        when new.statut_tva = 'franchise' then 'TVA non applicable, art. 293 B du CGI.'
        when new.statut_tva = 'exonere' then case new.article_exoneration
          when 'cgi_261_4_1' then 'Exonération de TVA, art. 261, 4, 1° du CGI.'
          when 'cgi_261_4_4_a' then 'Exonération de TVA, art. 261, 4, 4° a du CGI.'
          when 'cgi_261_4_4_b' then 'Exonération de TVA, art. 261, 4, 4° b du CGI.'
          when 'cgi_261_c_2' then 'Exonération de TVA, art. 261 C, 2° du CGI.'
        end
      end;
      -- E7a : la mention de TVA du dossier vaut pour une opération que la TVA française taxe — une facture en France, ou
      -- au régime « opération taxable en France » ; une opération qu'elle ne taxe pas imprime celle de son régime, et
      -- jamais celle du dossier, qui en dirait une autre raison (une facture comme un avoir, qui reprend le régime).
      v_hors_tva := coalesce(new.regime_international <> 'taxable_en_france', false);
      if v_mention is not null and not v_hors_tva and strpos(coalesce(new.mentions_legales, ''), v_mention) = 0 then
        raise exception 'Les mentions légales ne portent pas la mention de TVA du dossier, « % » : une facture ou un avoir qui ne facture pas de TVA la porte telle quelle (CGI, ann. II, art. 242 nonies A, I ; art. 293 B pour la franchise en base).',
          v_mention using errcode = '22023';
      end if;
      if v_mention is not null and v_hors_tva and strpos(coalesce(new.mentions_legales, ''), v_mention) > 0 then
        raise exception 'Les mentions légales portent « % », la mention de TVA du dossier : elle ne vaut que pour une opération que la TVA française taxe, et la facture porte %, qui imprime la sienne.',
          v_mention, v_regime_lu using errcode = '22023';
      end if;
      v_aujourdhui := (now() at time zone 'Europe/Paris')::date;
      if new.date_emission > v_aujourdhui then
        raise exception 'La date d''émission, le %, est à venir : nous sommes le % à Paris. Une facture ou un avoir se valide daté du jour au plus tard, sa numérotation suivant l''ordre des dates d''émission (CGI, ann. II, art. 242 nonies A, I, 7°).',
          to_char(new.date_emission, 'DD/MM/YYYY'), to_char(v_aujourdhui, 'DD/MM/YYYY') using errcode = '22023';
      end if;
      select f.numero, f.date_emission into v_numero_suivi, v_date_suivie
        from public.factures_emises f
       where f.dossier_id = new.dossier_id and f.id <> new.id and f.statut = 'validee'
         and split_part(f.numero, '-', 1) = split_part(new.numero, '-', 1)
       order by f.date_emission desc, split_part(f.numero, '-', 2)::integer desc
       limit 1;
      if new.date_emission < v_date_suivie then
        raise exception 'La date d''émission, le %, précède celle de % (le %), la plus récente de la même série : les numéros suivent l''ordre des dates d''émission (CGI, ann. II, art. 242 nonies A, I, 7°). Une date du % ou d''après se valide.',
          to_char(new.date_emission, 'DD/MM/YYYY'), v_numero_suivi, to_char(v_date_suivie, 'DD/MM/YYYY'),
          to_char(v_date_suivie, 'DD/MM/YYYY') using errcode = '22023';
      end if;
    end if;
    return new;
  end if;

  if new.statut = 'validee' and not public.restauration_des_factures(new.dossier_id) then
    raise exception 'Une facture ne naît pas validée : elle se valide par enregistrer_facture, qui lui donne son numéro.'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- Fin de la migration facture_internationale.

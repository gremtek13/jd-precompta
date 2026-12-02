-- LES MONTANTS ET LES TAUX D'UNE FACTURE JUGÉS À SA VALIDATION (FACT2-Q1 et FACT2-Q2, relecture adverse de la facturation
-- du 02/12/2026) — PRÉPARÉE, PAS APPLIQUÉE : elle attend l'accord du cabinet. Elle n'ajoute qu'une fonction et un
-- déclencheur ; elle ne touche à aucune donnée, à aucune autre fonction (ni `enregistrer_facture`, que e7a remplace
-- aussi), à aucune policy.
--
-- CE QUI SE CORRIGE. `enregistrer_facture` stocke l'en-tête d'une facture (HT, TVA, TTC) tel que l'appelant l'envoie,
-- sans le confronter à ses lignes — un choix d'avant l'espace client (HISTORIQUE.md, « Ce qui est déjà testé en
-- TypeScript n'est pas réécrit en SQL »), quand l'écran du cabinet était le seul appelant. Depuis, le client « Ventes »
-- l'appelle de sa session, et la base doit VÉRIFIER une écriture qu'elle ne compose pas (CLAUDE.md, « Ce qui doit être tout
-- ou rien vit dans une fonction SQL ») : `enregistrer_devis` le fait déjà, au centime, par `centimes_ligne_facture`.
-- Éprouvé sur une réplique à 277 : un appel direct valide une facture de lignes à 100 € sous un en-tête de 1 € ; et deux
-- avoirs d'en-tête -0,01 € et de lignes -100 € passent le plafond (qui lit l'en-tête) et créditent 200 € une facture de
-- 100 € pour tout ce qui lit les lignes (le registre des encaissements, la vente facturée, la CA3). Une telle facture ne
-- reçoit ensuite aucun encaissement (`enregistrer_encaissement` refuse « Les montants enregistrés de la facture ne se
-- retrouvent pas dans ses lignes »), ne part pas en CII, et ne se corrige que par un avoir.
-- De même, l'écran refuse la validation d'une ligne taxée d'un dossier en franchise ou exonéré (`refusTauxPositif`,
-- src/lib/statutTva.ts : la TVA facturée est due du seul fait de sa mention, CGI, art. 283, 3) ; la base, non — un appel
-- direct valide, sous la mention « Exonération de TVA, art. 261, 4, 1° du CGI. », une ligne à 20 % et sa TVA.
--
-- LA RÈGLE, à la validation d'une FACTURE (le passage à « validée », quel que soit l'auteur) :
--   1. aucune ligne au taux positif quand la facture fige le statut « franchise » ou « exonéré » — la première dans l'ordre
--      des lignes, sous les mots de `refusTauxPositif` (le taux écrit comme l'écran l'écrit : la virgule, une espace
--      insécable, « % ») ;
--   2. puis, d'une facture comme d'un AVOIR, l'en-tête égal à la somme de ses lignes, au centime : le HT et la TVA ligne
--      par ligne par `centimes_ligne_facture` (le calcul que `montants_par_taux_facture` et `enregistrer_encaissement`
--      font, celui de `calculerLigne`), dans le sens du document — l'en-tête d'un avoir est négatif.
-- Un avoir n'est pas jugé sur ses taux : il défait une facture telle qu'elle a été faite, taxée à tort comprise.
-- La restauration n'y passe pas (elle INSÈRE des factures validées) ; une facture reprise non plus (`importee`).
--
-- Elle suit la garde des factures (`factures_emises_figees`) et celle des mentions (`factures_emises_figees_mentions`) dans
-- l'ordre des noms, et précède la source de la vente : les refus d'hier parlent les premiers. Ses mots sont ceux que
-- src/lib/montantsEtTauxALaValidation.test.ts confronte à `refusTauxPositif`.
--
-- RETOUR : supabase/preparees/retour/20261202100100_retour_montants_et_taux_a_la_validation.sql (le déclencheur et sa
-- fonction retirés, rien d'autre).

do $garde$
begin
  if to_regprocedure('public.garder_montants_a_la_validation()') is not null
     or exists (select 1 from pg_trigger t where t.tgrelid = 'public.factures_emises'::regclass
                 and t.tgname = 'factures_emises_figees_montants') then
    raise exception 'La migration montants_et_taux_a_la_validation est déjà en base (sa fonction ou son déclencheur) : elle ne se rejoue pas.';
  end if;
  -- Le calcul d'une ligne, tel que la base le porte (supabase/schema, `centimes_ligne_facture`, md5 de son corps).
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.centimes_ligne_facture(numeric,numeric,numeric,boolean)')) is distinct from 'c693e49939a5732b0fef1b2ba4e6abd1' then
    raise exception 'centimes_ligne_facture n''est pas en base telle que cette migration la suppose : la relire avant de coller.';
  end if;
  if (select count(*) from information_schema.columns c
       where c.table_schema = 'public' and c.table_name = 'factures_emises'
         and c.column_name in ('type', 'statut', 'statut_tva', 'montant_ht', 'montant_tva', 'montant_ttc')) <> 6
     or (select count(*) from information_schema.columns c
          where c.table_schema = 'public' and c.table_name = 'facture_lignes'
            and c.column_name in ('facture_id', 'ordre', 'quantite', 'prix_unitaire_ht', 'taux_tva')) <> 5 then
    raise exception 'La base n''a pas les montants et les lignes des factures que cette migration suppose.';
  end if;
  -- Les deux gardes qu'elle suit, ligne, avant la mise à jour.
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.factures_emises'::regclass and t.tgname = 'factures_emises_figees'
                    and t.tgfoid = 'public.garder_factures_validees()'::regprocedure and t.tgenabled = 'O'
                    and (t.tgtype & 1) <> 0 and (t.tgtype & 2) <> 0 and (t.tgtype & 16) <> 0)
     or not exists (select 1 from pg_trigger t
                     where t.tgrelid = 'public.factures_emises'::regclass and t.tgname = 'factures_emises_figees_mentions'
                       and t.tgfoid = 'public.garder_mentions_a_la_validation()'::regprocedure and t.tgenabled = 'O') then
    raise exception 'La garde des factures et celle des mentions (factures_emises_figees, factures_emises_figees_mentions) ne sont pas en base telles que cette migration les suppose.';
  end if;
end
$garde$;

create function public.garder_montants_a_la_validation() returns trigger
language plpgsql
security definer
set search_path = public
as $$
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
  -- 2. L'en-tête, somme de ses lignes au centime, dans le sens du document.
  select coalesce(sum(c.ht_centimes), 0), coalesce(sum(c.tva_centimes), 0) into v_ht, v_tva
    from public.facture_lignes l
   cross join lateral public.centimes_ligne_facture(l.quantite, l.prix_unitaire_ht, l.taux_tva, new.type = 'avoir') c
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
$$;

create trigger factures_emises_figees_montants
  before update on public.factures_emises
  for each row
  when (new.statut = 'validee' and old.statut is distinct from 'validee')
  execute function public.garder_montants_a_la_validation();

revoke execute on function public.garder_montants_a_la_validation() from public, anon, authenticated;

comment on function public.garder_montants_a_la_validation() is
  'FACT2-Q1 et FACT2-Q2 (02/12/2026) : la validation d''une facture se refuse, en 22023, après la garde des factures et celle des mentions, sur une ligne au taux positif quand elle fige la franchise ou l''exonération (CGI, art. 283, 3 ; les mots de refusTauxPositif) ; puis celle d''une facture ou d''un avoir dont l''en-tête n''est pas la somme de ses lignes au centime (centimes_ligne_facture).';
comment on trigger factures_emises_figees_montants on public.factures_emises is
  'FACT2-Q1 et FACT2-Q2 : suit la garde des factures et celle des mentions (dans l''ordre des noms), précède la source de la vente ; ne juge que le passage à « validée ».';

-- CAISSE-NUM (A) — LE NUMÉRO D'UNE FACTURE NE SE DIT QU'À QUI LA LIT (préparée n° 49 ; décision du cabinet, fiche CAISSE-NUM,
-- « (A) Préparer une migration qui tait le numéro pour un client sans « Ventes » ; le refus reste dit, sans le numéro »).
-- PRÉPARÉE le 14/12/2026, PAS APPLIQUÉE. Le retour :
-- supabase/preparees/retour/20261214160300_retour_numero_de_la_facture_tu_au_client.sql ; l'essai : supabase/essais/caisse.sql,
-- étapes 290 à 290e (genre « …7 », EN ATTENTE sans elle ; « …7h », l'étape d'hier qu'elle remplace) ; le module qui redit ses
-- mots : src/lib/paiementParLaCaisse.ts (`exemplaire_d_une_source_sans_ventes`, `ordreDuReglementSelon`, le drapeau
-- `NUMERO_TU_AU_CLIENT_SANS_VENTES_PREVU`, baissé jusqu'à l'application).
--
-- CE QU'ELLE CORRIGE. Le refus n° 5 de `regler_piece_par_la_caisse` (l'exemplaire d'une facture source ne se paie pas par la
-- caisse : ses espèces s'enregistrent sur la facture) cite le NUMÉRO de la facture, à tout appelant. Le client « Caisse » sans
-- « Ventes », qui paie en espèces une pièce de « Mes pièces », le lisait donc : un numéro de facture que la base ne lui ouvre
-- nulle part ailleurs (la lecture des factures émises est au cabinet et au client « Ventes » seuls, la policy
-- `factures_emises_lecture_ventes`, `client_du_dossier(dossier_id, 'ventes')`). Relevé par la relecture de la migration 233
-- (`especes_du_client_hors_des_reprises`, A8Q5Q3Q2Q2-Q1), qui taisait déjà tout d'une facture reprise au même client.
--
-- CE QU'ELLE POSE, rien d'autre : `regler_piece_par_la_caisse` remplacée, son corps celui de la migration
-- `paiement_par_la_caisse` (165, md5 c8b8e39e…, jamais remplacé depuis) au caractère près, sauf le refus n° 5 : quand
-- l'appelant écrit la caisse comme CLIENT (`qui_ecrit_la_caisse` rend « client ») et ne porte pas « Ventes » sur ce dossier
-- (le prédicat même de la policy), le refus se dit sans le numéro — « Cette pièce est l'exemplaire d'une facture, qui compte sa
-- vente : son encaissement en espèces s'enregistre sur la facture, par ton cabinet. » —, sous le même code (22023), au même
-- rang (avant la date, le montant et le sens). Le remède change avec lui : ce client ne saisit pas l'encaissement d'une facture
-- (il faut « Ventes »), son cabinet le fait. Au cabinet et au client « Ventes », le refus d'hier, sous le numéro, à l'octet.
-- Le commentaire de la fonction le dit. Les droits d'exécution, le propriétaire, `security definer` et le chemin de recherche
-- restent ceux d'hier (`create or replace`), la garde de fin les relit.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune colonne, aucune donnée, aucune policy ; aucun autre refus. Le paiement qu'elle
-- accepte est celui d'hier. `remplacer_paiement_par_la_caisse` (C12B-Q1), qui la rappelle pour juger le paiement corrigé,
-- hérite du refus sans le numéro. La lecture que la caisse du client fait d'une facture source (`caisse_du_client`) et les
-- refus de la recette du jour (C10, déjà sans le numéro au client) restent tels quels.
--
-- COMMENT ELLE S'APPLIQUE : PAR L'OUTIL — aucune instruction de retrait ni de vidage, aucune barre oblique inverse ; une
-- fonction remplacée à l'empreinte de son corps (la garde de tête). Indépendante des n° 44, 45, 47 et 48. Le jour de son
-- application, `NUMERO_TU_AU_CLIENT_SANS_VENTES_PREVU` se lève et le fichier entre dans supabase/schema/ sous la version que
-- porte sa ligne d'historique, texte inchangé ; le registre des refus (registreDesRefusDeLaBase.test.ts) reçoit alors la phrase
-- neuve, « client seul » (elle ne tourne que pour un accès client) ; puis caisse.sql se rejoue en production.
--
-- SON RETOUR rend le corps d'hier (le numéro dit à tout appelant), par l'outil aussi ; le drapeau se baisse d'abord.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)'))
     = '3987a4b258357279f6c6204dcd822188' then
    raise exception 'La migration numero_de_la_facture_tu_au_client est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Le corps qu'elle remplace, à l'empreinte de son corps (les retours chariot écartés), relevé le 14/12/2026 en production et
  -- sur la copie de réplique : celui de la migration `paiement_par_la_caisse` (165).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)', 'c8b8e39eb6fac46f386673e2d4e775e0')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'numero_de_la_facture_tu_au_client : une fonction qu''elle remplace n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
  -- Ce que le corps neuf appelle : le prédicat de la policy des factures, et qui écrit la caisse.
  if to_regprocedure('public.client_du_dossier(uuid, text)') is null or to_regprocedure('public.qui_ecrit_la_caisse(uuid)') is null then
    raise exception 'numero_de_la_facture_tu_au_client : un prédicat d''accès qu''elle appelle manque : rien n''est appliqué.';
  end if;
end
$garde$;

-- ══ 1. Le paiement d'une pièce par la caisse : le refus n° 5 sans le numéro, au client sans « Ventes » ══════════
create or replace function public.regler_piece_par_la_caisse(p_dossier_id uuid, p_piece_id uuid, p_date date, p_montant numeric)
returns public.operations_caisse
language plpgsql
security definer
set search_path = public
as $$
declare
  v_origine text;
  v_mode text;
  v_aujourd_hui date := (now() at time zone 'Europe/Paris')::date;
  v_ouverture date;
  v_frontiere date;
  v_type text;
  v_statut text;
  v_ttc numeric;
  v_devise text;
  v_net numeric;
  v_reste numeric;
  v_exact numeric;
  v_facture uuid;
  v_numero text;
  v_entree boolean;
  v_deja numeric;
  v_id uuid := gen_random_uuid();
  v_operation public.operations_caisse;
  v_jour date;
  v_solde numeric;
begin
  -- 1. L'accès, avant toute lecture ; puis les verrous : celui de la validation, partagé (la frontière lue ici est
  --    celle que les gardes liront), et celui de la caisse du dossier, exclusif (le solde et les paiements de la pièce
  --    lus ici ne changent pas sous le paiement).
  v_origine := public.qui_ecrit_la_caisse(p_dossier_id);
  perform pg_advisory_xact_lock_shared(public.cle_validation(p_dossier_id));
  perform pg_advisory_xact_lock(hashtextextended('jd.caisse:' || p_dossier_id::text, 0));
  select d.mode_comptable into v_mode from public.dossiers d where d.id = p_dossier_id;

  -- 2. Le dossier en trésorerie.
  if v_mode is distinct from 'tresorerie' then
    raise exception 'La caisse ne se tient que dans un dossier en comptabilité de trésorerie.' using errcode = '22023';
  end if;

  -- 3. La pièce, de ce dossier, verrouillée.
  select p.type_piece, p.statut, p.montant_ttc, p.devise, p.facture_id into v_type, v_statut, v_ttc, v_devise, v_facture
    from public.pieces p
   where p.id = p_piece_id and p.dossier_id = p_dossier_id
   for share;
  if not found then
    raise exception 'Cette pièce n''est pas une pièce de ce dossier : relis ses pièces.' using errcode = 'P0002';
  end if;

  -- 4. Le type : une pièce d'achat ou de vente ; une note de frais est payée de la poche de l'exploitant.
  if v_type = 'note_frais' then
    raise exception 'Une note de frais est payée de ta poche ; payée par la caisse, c''est un achat : change d''abord son type.'
      using errcode = '22023';
  end if;
  if v_type is distinct from 'achat' and v_type is distinct from 'vente' then
    raise exception 'Seule une pièce d''achat ou de vente se paie par la caisse.' using errcode = '22023';
  end if;

  -- 5. L'exemplaire d'une facture source : sa vente, et ses espèces, viennent de la facture. Son numéro ne se dit qu'à qui
  --    lit la facture (CAISSE-NUM (A), la préparée 49) : le cabinet, ou le client « Ventes », comme la policy
  --    `factures_emises_lecture_ventes` le lui ouvre ; au client sans « Ventes », le même refus, sans le numéro, et son
  --    cabinet pour remède — l'encaissement d'une facture ne se saisit qu'avec « Ventes ».
  if v_facture is not null then
    select f.numero into v_numero from public.factures_emises f where f.id = v_facture and f.source_de_la_vente;
    if found then
      if v_origine = 'client' and not public.client_du_dossier(p_dossier_id, 'ventes') then
        raise exception 'Cette pièce est l''exemplaire d''une facture, qui compte sa vente : son encaissement en espèces s''enregistre sur la facture, par ton cabinet.'
          using errcode = '22023';
      end if;
      raise exception 'Cette pièce est l''exemplaire de la facture %, qui compte sa vente : enregistre l''encaissement en espèces de la facture.',
        coalesce(v_numero, '(sans numéro)') using errcode = '22023';
    end if;
  end if;

  -- 6. La date, comme celle d'une opération.
  if p_date is null then
    raise exception 'La date de l''opération de caisse est à renseigner.' using errcode = '22023';
  end if;
  if p_date < date '2000-01-01' then
    raise exception 'Une opération de caisse ne se date pas avant l''an 2000.' using errcode = '22023';
  end if;
  if p_date > v_aujourd_hui then
    raise exception 'Une opération de caisse ne se date pas dans l''avenir : nous sommes le %.',
      to_char(v_aujourd_hui, 'DD/MM/YYYY') using errcode = '22023';
  end if;
  select min(a.date) into v_ouverture from public.a_nouveaux a where a.dossier_id = p_dossier_id;
  if v_ouverture is not null and p_date < v_ouverture then
    raise exception 'Cette opération précède l''ouverture du dossier, le % : elle est dans les comptes repris.',
      to_char(v_ouverture, 'DD/MM/YYYY') using errcode = '22023';
  end if;
  v_frontiere := public.frontiere_validation(p_dossier_id);
  if v_frontiere is not null and p_date <= v_frontiere then
    raise exception '% : sa caisse ne change plus.',
      public.exercice_fige(p_dossier_id, extract(year from p_date)::integer) using errcode = '23514';
  end if;

  -- 7. Le montant, comme celui d'une opération.
  if p_montant is null then
    raise exception 'Le montant de l''opération de caisse est à renseigner.' using errcode = '22023';
  end if;
  if p_montant <> round(p_montant, 2) then
    raise exception 'Le montant d''une opération de caisse est au centime.' using errcode = '22023';
  end if;
  if p_montant = 0 then
    raise exception 'Une opération de caisse de zéro euro n''a rien à écrire.' using errcode = '22023';
  end if;
  if abs(p_montant) >= 10000000000000 then
    raise exception 'Le montant d''une opération de caisse dépasse ce que l''application compte.' using errcode = '22023';
  end if;

  -- 8. Le sens : des espèces qui entrent pour une vente, qui sortent pour un achat — l'inverse pour un avoir.
  v_entree := (v_type = 'vente') <> coalesce(v_ttc < 0, false);
  if (p_montant > 0) <> v_entree then
    raise exception 'Ce paiement ne va pas dans le sens de sa pièce : une pièce d''achat fait sortir des espèces (un montant négatif), une pièce de vente en fait entrer (positif) — l''inverse pour un avoir.'
      using errcode = '22023';
  end if;

  -- 9. Une pièce validée : ses paiements par la caisse non retirés ne dépassent pas son montant.
  if v_statut = 'validee' and v_ttc is not null then
    select coalesce(sum(abs(o.montant)), 0) into v_deja from public.operations_caisse o
     where o.dossier_id = p_dossier_id and o.piece_id = p_piece_id and o.genre = 'paiement' and o.retire_le is null;
    if v_deja + abs(p_montant) > abs(v_ttc) then
      raise exception 'Les paiements de cette pièce par la caisse dépasseraient son montant : relis ses paiements.' using errcode = '22023';
    end if;
  end if;

  -- 9 bis. Le reste au centime : sur tous ses paiements, signés comme le relevé, ce paiement compris.
  if v_ttc is not null and v_devise = 'EUR' then
    select coalesce(sum(x.montant), 0) into v_net from (
      -- Un mouvement rapproché d'elle.
      select l.montant from public.lignes_bancaires l
       where l.dossier_id = p_dossier_id and l.piece_id = p_piece_id and l.statut = 'rapprochee'
      union all
      -- La part d'un virement qui règle plusieurs pièces, sur un mouvement rapproché et réglé en groupe.
      select r.montant from public.reglements_groupes r
        join public.lignes_bancaires l on l.id = r.ligne_bancaire_id
       where r.piece_id = p_piece_id and l.dossier_id = p_dossier_id and l.statut = 'rapprochee' and l.reglement_groupe
      union all
      -- L'encaissement d'une facture qui n'est pas source, cité sur un mouvement classé par ses encaissements (le virement
      -- mixte) : il paie l'exemplaire unique et validé de sa facture — cette pièce, si c'est elle.
      select e.montant from public.encaissements_factures e
        join public.lignes_bancaires l on l.id = e.ligne_bancaire_id
        join public.factures_emises f on f.id = e.facture_id
       where v_facture is not null and e.facture_id = v_facture and v_statut = 'validee' and v_type = 'vente'
         and e.dossier_id = p_dossier_id and l.dossier_id = p_dossier_id and l.statut = 'rapprochee'
         and l.encaissements_de_factures and e.retire_le is null and e.annule_id is null and not f.source_de_la_vente
         and public.encaissement_justifie_son_mouvement(e.id)
         and (select count(*) from public.pieces q
               where q.facture_id = v_facture and q.dossier_id = p_dossier_id and q.statut = 'validee' and q.type_piece = 'vente') = 1
      union all
      -- Ses paiements par la caisse non retirés.
      select o.montant from public.operations_caisse o
       where o.dossier_id = p_dossier_id and o.piece_id = p_piece_id and o.genre = 'paiement' and o.retire_le is null
    ) x;
    v_reste := abs(v_ttc) - abs(v_net + p_montant);
    if v_reste <> 0 and abs(v_reste) <= least(abs(v_ttc) * 0.02, 5) then
      if v_origine = 'client' then
        raise exception 'Ce paiement ne règle pas exactement cette pièce : à quelques centimes près, son écriture ne s''équilibrerait pas. Vérifie le montant de tes espèces, ou demande à ton cabinet.'
          using errcode = '22023';
      end if;
      -- Le paiement qui règle exactement : celui qui porte la somme, dans son sens, au montant de la pièce.
      v_exact := sign(p_montant) * abs(v_ttc) - v_net;
      if sign(v_exact) is distinct from sign(p_montant) then
        raise exception 'Cette pièce est déjà réglée par ses autres paiements : ce paiement la paierait de % € en trop, sous l''écart où une pièce se dit réglée, et son écriture ne s''équilibrerait pas.',
          replace(to_char(abs(v_reste), 'FM999999999990.00'), '.', ',') using errcode = '22023';
      end if;
      raise exception 'Ce paiement laisserait % € % sur cette pièce : sous l''écart où une pièce se dit réglée, son écriture ne s''équilibrerait pas. Le montant exact qui la règle est % de % € — ou corrige d''abord le montant de la pièce.',
        replace(to_char(abs(v_reste), 'FM999999999990.00'), '.', ','),
        case when v_reste > 0 then 'à régler' else 'payés en trop' end,
        case when p_montant > 0 then 'une entrée' else 'une sortie' end,
        replace(to_char(abs(v_exact), 'FM999999999990.00'), '.', ',') using errcode = '22023';
    end if;
  end if;

  -- Le paiement, sous le réglage de CETTE opération (la garde de la table l'exige), retiré aussitôt. Aucune ligne du
  -- brouillon : la contrepartie s'écrit avec les écritures de la pièce (§ 5).
  perform set_config('jd.caisse', v_id::text, true);
  insert into public.operations_caisse (id, dossier_id, genre, date, montant, categorie_id, taux_tva, encaissements_du_jour,
                                        piece_id, origine, remplace_id, cree_par)
  values (v_id, p_dossier_id, 'paiement', p_date, p_montant, null, null, null, p_piece_id, v_origine, null, auth.uid())
  returning * into v_operation;
  perform set_config('jd.caisse', '', true);

  -- 10. La caisse jamais négative, quand le paiement fait sortir des espèces ; les déclencheurs de la migration `caisse`
  --     la jugent encore à la fin de la transaction.
  if p_montant < 0 then
    select n.jour, n.solde into v_jour, v_solde from public.premier_jour_negatif_de_la_caisse(p_dossier_id) n;
    if v_jour is not null then
      raise exception '%', public.texte_caisse_negative('paiement', p_montant, v_jour, v_solde) using errcode = '23514';
    end if;
  end if;
  return v_operation;
end
$$;

comment on function public.regler_piece_par_la_caisse(uuid, uuid, date, numeric) is
  'Le paiement d''une pièce par la caisse (ligne 26.6, étape C8 ; CAISSE-Q4) : une opération de genre paiement qui cite sa pièce, à sa date, d''un montant signé comme le relevé, sans écriture — la contrepartie s''écrit avec celles de la pièce. Ses refus, dans l''ordre : l''accès (42501), la trésorerie, la pièce du dossier (P0002), le type, l''exemplaire d''une facture source (sans son numéro au client sans « Ventes », CAISSE-NUM), la date, le montant, le sens, le plafond d''une pièce validée, le reste au centime sur tous ses paiements (22023 ; la frontière, 23514), la caisse jamais négative (23514).';

-- ══ La garde de fin ══════════
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) || '|' || p.prosecdef::text || '|' || array_to_string(p.proconfig, ',') || '|'
             || has_function_privilege('anon', p.oid, 'execute')::text || '|'
             || has_function_privilege('authenticated', p.oid, 'execute')::text
        from pg_proc p where p.oid = 'public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)'::regprocedure)
     is distinct from '3987a4b258357279f6c6204dcd822188|true|search_path=public|false|true'
     or exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                 where p.oid = 'public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)'::regprocedure
                   and a.grantee = 0 and a.privilege_type = 'EXECUTE') then
    raise exception 'Garde de fin : la migration numero_de_la_facture_tu_au_client n''est pas en place comme écrite.';
  end if;
end
$fin$;

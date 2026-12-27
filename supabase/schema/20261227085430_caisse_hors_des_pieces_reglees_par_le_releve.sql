-- LA CAISSE NE RÈGLE PAS UNE PIÈCE QUE LE RELEVÉ RÈGLE DÉJÀ (préparée n° 74 ; COURSES2-Q1, l'établissement du 25/12/2026 sur une
-- réplique : supabase/essais/coursesADeuxSessions.sql, scénarios b et b2). PRÉPARÉE le 25/12/2026, PAS APPLIQUÉE. Son retour :
-- supabase/preparees/retour/20261225100100_retour_caisse_hors_des_pieces_reglees_par_le_releve.sql ; son essai :
-- supabase/essais/caisseHorsDesPiecesRegleesParLeReleve.sql (une réplique, une transaction), puis caisse.sql,
-- validationDesPaiementsParLaCaisse.sql et coursesADeuxSessions.sql, qui dit sous elle b, b2, b3 et b4 (« Générer » pendant le
-- paiement : aucun interblocage, la relecture adverse du 25/12/2026). L'écran : « Mes
-- pièces » taisait déjà le geste sur une facture d'achat que `achats_regles_par_le_releve` dit réglée, à l'accès « Achats » et
-- « Dossier » (src/lib/especesSurUnePieceRegleeParLeReleve.ts) ; aucun drapeau ne l'attend, ses mots y sont redits et confrontés
-- au texte de ce fichier (src/lib/especesSurUnePieceRegleeParLeReleve.test.ts).
--
-- LE DÉFAUT. Le praticien « Caisse » paie en espèces, depuis « Mes pièces », une pièce que son cabinet a déjà rapprochée d'un
-- mouvement du relevé : la base l'accepte (son contrôle 9 bis ne refuse qu'un reste sous l'écart d'alignement), et la pièce est
-- payée deux fois. Ce n'est pas silencieux (le préalable `pieces-payees-en-trop` retient la validation), mais c'est une erreur
-- faite de bonne foi, sans course, que le cabinet doit défaire. En course (le rapprochement pas encore validé), le paiement ne
-- l'attendait même pas : les deux ne prenaient sur la pièce qu'un verrou PARTAGÉ.
--
-- CE QU'ELLE POSE, et rien d'autre : `regler_piece_par_la_caisse` remplacée, son corps celui de la n° 49
-- (`numero_de_la_facture_tu_au_client`, 318, md5 3987a4b2…) au caractère près, sauf trois choses :
--   1. la pièce lue `for no key update` au lieu de `for share` (section 3), APRÈS le verrou de la caisse, comme aujourd'hui ;
--   2. la section 8 bis : une pièce que le relevé règle déjà — ses mouvements rapprochés, les parts des virements groupés
--      rapprochés et l'encaissement d'un virement mixte qui paie son exemplaire, leur somme signée non nulle, le reste au plus
--      l'écart d'alignement (la règle de `partsDesPaiements` et de `achats_regles_par_le_releve`) — se refuse (23514), au client
--      sans un mot de la banque, au cabinet avec le remède ; au même rang pour tout auteur, après le sens, avant le plafond ;
--   3. la section 9 ter : une pièce VALIDÉE que le relevé règle EN PARTIE se paie pour son reste, pas au-delà de l'écart
--      d'alignement (22023) ; une pièce à valider, dont le montant lu peut être faux, reste jugée comme hier (le 9 ne juge
--      lui aussi que les pièces validées).
-- `remplacer_paiement_par_la_caisse` (C12B-Q1) la rappelle pour le paiement corrigé : la correction d'un paiement d'une pièce que le
-- relevé règle se refuse sous les mêmes mots — « Mes pièces » ne l'offre pas, le retrait de l'ancien reste. Une pièce dont le
-- montant n'est pas lu, ou en devise, n'est pas jugée par 8 bis (les montants du relevé ne s'y comparent pas) : le préalable
-- `pieces-payees-en-trop` reste son filet. Le commentaire de la fonction le dit.
--
-- LES VERROUS. L'ordre de la fonction : la validation (partagé), la caisse (`jd.caisse`, exclusif), puis la pièce — celui de
-- `remplacer_paiement_par_la_caisse`, qui tient la caisse et la pièce en partage avant de la rappeler. Le verrou de la pièce
-- (`for no key update`) heurte le verrou partagé que la n° 57 prend sur elle quand le relevé la règle : un rapprochement engagé
-- avant le paiement le fait attendre, puis 8 bis lit le rapprochement validé et refuse (le scénario b de coursesADeuxSessions.sql,
-- établi à deux sessions) ; un rapprochement engagé APRÈS attend la fin du paiement, puis passe : le relevé ne juge pas la caisse,
-- et la fiche du mouvement dit « Payée en espèces » — c'est le geste du cabinet, le préalable `pieces-payees-en-trop` reste son
-- filet. Aucun interblocage avec le relevé : aucune écriture du relevé ne prend le verrou de la caisse après celui d'une pièce
-- (`garder_la_caisse` ne le demande, différé, que pour un mouvement porté au compte de la caisse, qui ne règle pas de pièce : la
-- contrainte `lignes_bancaires_un_seul_rapprochement` interdit d'y passer d'un seul geste). PAS `for update` (relecture adverse du
-- 25/12/2026) : il heurterait aussi le `for key share` qu'une écriture qui cite la pièce pose — la garde des règlements d'une pièce
-- reprise, à chaque ligne du brouillon qui la cite, puis la clé étrangère. « Générer » insère d'un seul tenant la ligne d'une pièce,
-- puis la contrepartie d'un paiement de caisse, qui demande `jd.caisse` : le paiement attendait la première, « Générer » le
-- paiement, et PostgreSQL en annulait l'un (40P01, le scénario b4 de coursesADeuxSessions.sql, établi à deux sessions). Sous
-- `for no key update`, une écriture qui cite la pièce n'attend pas le paiement, ni lui elle ; « Générer » attend la caisse, puis
-- passe.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune colonne, aucune donnée, aucune policy, aucun droit, aucune lecture du client ;
-- aucun autre refus, ni ses mots ni son ordre ; ce que le relevé accepte.
--
-- COMMENT ELLE S'APPLIQUE : PAR L'OUTIL — aucune instruction de retrait ni de vidage, aucune barre oblique inverse ; une fonction
-- remplacée à l'empreinte de son corps (la garde de tête). Indépendante des autres préparées. Le jour de son application, le fichier
-- entre dans supabase/schema/ sous la version que porte sa ligne d'historique, texte inchangé ; le registre des refus
-- (registreDesRefusDeLaBase.test.ts) reçoit ses phrases neuves (« client seul » pour les deux du client) ; coursesADeuxSessions.sql,
-- caisse.sql et son essai se rejouent en production.
--
-- SON RETOUR rend le corps de la n° 49, par l'outil aussi.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  if exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)')
               and position('réglerait deux fois' in p.prosrc) > 0) then
    raise exception 'La migration caisse_hors_des_pieces_reglees_par_le_releve est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Le corps qu'elle remplace, à l'empreinte de son corps (les retours chariot écartés), relevé le 25/12/2026 sur une copie de la
  -- réplique égale à la production (334) : celui de la n° 49.
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)', '3987a4b258357279f6c6204dcd822188')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'caisse_hors_des_pieces_reglees_par_le_releve : une fonction qu''elle remplace n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
  -- Ce que le corps neuf lit de plus : les colonnes du relevé, des virements groupés et des encaissements que 9 bis lisait déjà.
  if (select count(*) from pg_attribute a
       where not a.attisdropped and a.attnum > 0
         and ((a.attrelid = to_regclass('public.lignes_bancaires') and a.attname in ('dossier_id', 'piece_id', 'statut', 'montant', 'reglement_groupe', 'encaissements_de_factures'))
           or (a.attrelid = to_regclass('public.reglements_groupes') and a.attname in ('ligne_bancaire_id', 'piece_id', 'montant')))) <> 9
     or to_regprocedure('public.encaissement_justifie_son_mouvement(uuid)') is null then
    raise exception 'caisse_hors_des_pieces_reglees_par_le_releve : une colonne ou une fonction qu''elle lit manque : relire la base.';
  end if;
end
$garde$;

-- ══ 1. Le paiement d'une pièce par la caisse : la pièce verrouillée contre le relevé, 8 bis et 9 ter ══════════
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
  v_releve numeric := 0;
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
  --    lus ici ne changent pas sous le paiement). L'ordre : la validation, la caisse, puis la pièce (section 3) — celui de
  --    `remplacer_paiement_par_la_caisse`, qui la rappelle ; jamais la pièce avant la caisse.
  v_origine := public.qui_ecrit_la_caisse(p_dossier_id);
  perform pg_advisory_xact_lock_shared(public.cle_validation(p_dossier_id));
  perform pg_advisory_xact_lock(hashtextextended('jd.caisse:' || p_dossier_id::text, 0));
  select d.mode_comptable into v_mode from public.dossiers d where d.id = p_dossier_id;

  -- 2. Le dossier en trésorerie.
  if v_mode is distinct from 'tresorerie' then
    raise exception 'La caisse ne se tient que dans un dossier en comptabilité de trésorerie.' using errcode = '22023';
  end if;

  -- 3. La pièce, de ce dossier, verrouillée `for no key update` (la préparée 74) : ce verrou heurte le verrou partagé que la
  --    n° 57 (`verrou_de_la_piece_reglee`) prend sur la pièce quand le relevé la règle — un rapprochement, une part de virement
  --    groupé. Engagé avant le paiement, le paiement l'attend, puis la section 8 bis, d'une requête neuve, lit le règlement
  --    validé et refuse ; engagé après, le règlement attend la fin du paiement. Aucun interblocage avec le relevé : il ne prend
  --    pas le verrou de la caisse après celui de la pièce (`garder_la_caisse` ne le demande que pour un mouvement porté au
  --    compte de la caisse, qui ne règle pas de pièce). Jamais `for update` : il heurterait le `for key share` que pose une
  --    ligne du brouillon qui cite la pièce, et « Générer », qui demande ensuite la caisse, s'interbloquerait avec lui.
  select p.type_piece, p.statut, p.montant_ttc, p.devise, p.facture_id into v_type, v_statut, v_ttc, v_devise, v_facture
    from public.pieces p
   where p.id = p_piece_id and p.dossier_id = p_dossier_id
   for no key update;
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

  -- 8 bis. Une pièce que le relevé règle déjà (la préparée 74) : un paiement par la caisse la réglerait deux fois. Réglée par
  --    le relevé : la règle de l'application (`partsDesPaiements`, src/lib/rattachement.ts) et de `achats_regles_par_le_releve`
  --    (303) — les mouvements rapprochés qui la citent, les parts des virements groupés rapprochés, et l'encaissement d'un
  --    virement mixte qui paie son exemplaire (les trois premières sources de 9 bis, la caisse exclue) ; leur somme signée non
  --    nulle (un rejet défait le paiement qu'il suit), le reste au plus l'écart d'alignement (2 % du montant, 5 € au plus). Une
  --    pièce payée EN PARTIE par le relevé reste payable par la caisse pour son reste. Au client, des mots sans la banque : un
  --    accès sans « Banque » ne la lit pas.
  if v_ttc is not null and v_ttc <> 0 and v_devise = 'EUR' then
    select coalesce(sum(x.montant), 0) into v_releve from (
      select l.montant from public.lignes_bancaires l
       where l.dossier_id = p_dossier_id and l.piece_id = p_piece_id and l.statut = 'rapprochee'
      union all
      select r.montant from public.reglements_groupes r
        join public.lignes_bancaires l on l.id = r.ligne_bancaire_id
       where r.piece_id = p_piece_id and l.dossier_id = p_dossier_id and l.statut = 'rapprochee' and l.reglement_groupe
      union all
      select e.montant from public.encaissements_factures e
        join public.lignes_bancaires l on l.id = e.ligne_bancaire_id
        join public.factures_emises f on f.id = e.facture_id
       where v_facture is not null and e.facture_id = v_facture and v_statut = 'validee' and v_type = 'vente'
         and e.dossier_id = p_dossier_id and l.dossier_id = p_dossier_id and l.statut = 'rapprochee'
         and l.encaissements_de_factures and e.retire_le is null and e.annule_id is null and not f.source_de_la_vente
         and public.encaissement_justifie_son_mouvement(e.id)
         and (select count(*) from public.pieces q
               where q.facture_id = v_facture and q.dossier_id = p_dossier_id and q.statut = 'validee' and q.type_piece = 'vente') = 1
    ) x;
    if round(v_releve, 2) <> 0 and round(abs(v_ttc) - abs(v_releve), 2) <= least(abs(v_ttc) * 0.02, 5) then
      if v_origine = 'client' then
        raise exception 'Ton cabinet a déjà enregistré le règlement de cette pièce : un paiement en espèces la réglerait deux fois. Si tu l''as vraiment réglée en espèces, dis-le à ton cabinet.'
          using errcode = '23514';
      end if;
      raise exception 'Cette pièce est déjà réglée par le relevé (un mouvement rapproché, la part d''un virement groupé ou d''un virement mixte) : un paiement par la caisse la réglerait deux fois. Si ce rapprochement se trompe, annulez-le d''abord.'
        using errcode = '23514';
    end if;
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
    -- 9 ter. Une pièce validée que le relevé règle en partie (la préparée 74) : la caisse règle son reste, pas au-delà de
    --    l'écart d'alignement — sinon, avec le relevé, elle serait payée en trop.
    if v_statut = 'validee' and round(v_releve, 2) <> 0 and v_reste < -least(abs(v_ttc) * 0.02, 5) then
      if v_origine = 'client' then
        raise exception 'Avec ce que ton cabinet a déjà enregistré pour cette pièce, ce paiement la réglerait au-delà de son montant : vérifie le montant de tes espèces, ou demande à ton cabinet.'
          using errcode = '22023';
      end if;
      raise exception 'Avec ce que le relevé et la caisse règlent déjà de cette pièce, ce paiement la réglerait de % € au-delà de son montant : saisissez au plus ce qui reste à régler.',
        replace(to_char(abs(v_reste), 'FM999999999990.00'), '.', ',') using errcode = '22023';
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
  'Le paiement d''une pièce par la caisse (ligne 26.6, étape C8 ; CAISSE-Q4) : une opération de genre paiement qui cite sa pièce, à sa date, d''un montant signé comme le relevé, sans écriture — la contrepartie s''écrit avec celles de la pièce. La pièce verrouillée contre le relevé (for no key update), après la caisse. Ses refus, dans l''ordre : l''accès (42501), la trésorerie, la pièce du dossier (P0002), le type, l''exemplaire d''une facture source (sans son numéro au client sans « Ventes », CAISSE-NUM), la date, le montant, le sens, une pièce que le relevé règle déjà (23514, la préparée 74), le plafond d''une pièce validée, le reste au centime sur tous ses paiements, une pièce validée payée au-delà de son montant avec le relevé (22023 ; la frontière, 23514), la caisse jamais négative (23514).';

-- ══ La garde de fin ══════════
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) || '|' || p.prosecdef::text || '|' || array_to_string(p.proconfig, ',') || '|'
             || has_function_privilege('anon', p.oid, 'execute')::text || '|'
             || has_function_privilege('authenticated', p.oid, 'execute')::text
        from pg_proc p where p.oid = 'public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)'::regprocedure)
     is distinct from '5b8c02cceccaf3e1c21d8deddee1bd36|true|search_path=public|false|true'
     or exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                 where p.oid = 'public.regler_piece_par_la_caisse(uuid, uuid, date, numeric)'::regprocedure
                   and a.grantee = 0 and a.privilege_type = 'EXECUTE') then
    raise exception 'Garde de fin : la migration caisse_hors_des_pieces_reglees_par_le_releve n''est pas en place comme écrite.';
  end if;
end
$fin$;

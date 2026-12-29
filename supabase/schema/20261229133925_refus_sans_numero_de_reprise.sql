-- PATIENTSQL-Q3 (A) — LES REFUS DE LA BASE NE NOMMENT PLUS UNE FACTURE REPRISE PAR SON NUMÉRO (la préparée n° 205,
-- `refus_sans_numero_de_reprise`). PRÉPARÉE le 28/12/2026, PAS APPLIQUÉE : la réponse du cabinet (PATIENTSQL-Q3 (A), « nommer la
-- facture reprise par sa date et son montant TTC, comme la pièce, dans une migration de la même famille que la 141 ») l'appelle,
-- son application attend le oui du cabinet sur sa fiche (REFUSSANSREPRISE-migration). Le retour :
-- supabase/preparees/retour/20261228205100_retour_refus_sans_numero_de_reprise.sql ; l'essai :
-- supabase/essais/refusSansNumeroDeReprise.sql (réplique seule) ; le module qui nomme la facture reprise à l'écran comme la base :
-- src/lib/factureRepriseSansSonNumero.ts (le drapeau `REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE`, baissé jusqu'à l'application), que
-- les modules qui redisent ces refus avant le clic (lib/pieceDUneFactureReprise.ts, lib/recuParLaPieceCitee.ts) emploient ; le
-- texte confronté à l'export, à la n° 141, à l'essai et à l'écran : src/lib/refusSansNumeroDeReprise.test.ts.
--
-- CE QU'ELLE CORRIGE. Le numéro d'une facture REPRISE est le texte libre que l'ancien logiciel lui donnait (l'import le garde
-- tel quel, trente-cinq caractères au plus) : chez un praticien, il peut porter le nom d'un patient (« DUPONT Jean 1 », établi sur
-- une copie de la réplique). Huit refus de trois fonctions le citent ; un refus part à l'appelant, et aussi au journal de la
-- base : une ERROR, son message entier, que Supabase garde et que l'outil des journaux relit (`query_logs`) (code pénal,
-- art. 226-13 ; RGPD, art. 5, 1, c, la minimisation ; le FEC le tait déjà). Une facture faite dans l'application garde son
-- numéro (la série du dossier, que la base pose) : les refus qui la citent ne changent pas.
--
-- CE QU'ELLE SUPPOSE : LA PRÉPARÉE N° 141 (`refus_sans_nom_de_fichier`), en base avant elle. Les trois fonctions qu'elle remplace
-- sont trois des six que la 141 remplace ; elle part des corps que la 141 pose (sa garde de tête les exige à leur empreinte),
-- jamais de ceux de la production, dont les refus nomment encore la pièce par son fichier : posée seule sur la production, elle
-- rendrait ces noms de fichiers. Sa garde de tête se refuse donc tant que la 141 n'est pas en base, et le retour de la 141 se
-- refuse tant qu'elle y est (il exige les corps qu'il a posés). La 140 (`refus_sans_tiers`) ne touche aucune de ces trois
-- fonctions : l'ordre des deux est libre ; la 128, la 131, la 142, la 191, la 192 et la 204 non plus.
--
-- CE QU'ELLE POSE, rien d'autre : trois fonctions remplacées, chacune au corps que pose la 141 au caractère près, sauf la
-- sélection qui lisait le numéro de la facture reprise :
--   - `citer_piece_de_facture_reprise` (la citation de l'original d'une facture reprise (cinq refus : la facture qui cite déjà une
--     pièce, la pièce déjà l'original d'une autre facture reprise, réglée à la reprise ou après, le reçu à plusieurs taux, le reçu
--     qui dépasse)) : la n° 141, md5 7cc303cf… (la production, 77a922ef…, sous elle) ;
--   - `garder_reglement_d_une_piece_reprise` (la garde des règlements de cet original (un refus)) : la n° 141, md5 e7f1a5a6… (la
--     production, 60d15a7b…) ;
--   - `garder_piece_d_une_facture_reprise` (la garde de cet original (deux refus : sa suppression, son changement)) : la n° 141, md5
--     95c91bf6… (la production, cacad8a4…) ;
-- La facture reprise s'y nomme comme la 141 nomme la pièce : par sa DATE D'ÉMISSION (« du JJ/MM/AAAA » ; la colonne est non
-- nulle, « sans date » ne se dit jamais), suivie de son MONTANT TTC entre parenthèses quand il n'est pas zéro (« (1200,00 €) »,
-- précédé du moins typographique s'il était négatif) — « La facture reprise du 01/02/2026 (120,00 €) cite déjà la pièce du
-- 20/02/2026 (120,00 €) ». Le nom se compose dans la sélection qui lisait le numéro, rien de plus sur le chemin d'une écriture
-- acceptée ; aucun message ne change de mots : seule la valeur qui suit « facture reprise ». Mêmes codes (23514), même ordre.
-- Le refus de la citation qui nomme l'exemplaire d'une facture DE L'APPLICATION garde son numéro. Les droits d'exécution,
-- `security definer`, le chemin de recherche, le propriétaire et le commentaire de chaque fonction restent (`create or
-- replace`) ; la garde de fin les relit.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune colonne, aucune donnée, aucune policy, aucun droit, aucun déclencheur ; aucun
-- autre refus ; ce que chaque fonction accepte et écrit est ce qu'elle acceptait et écrivait hier. Hors d'elle, d'autres refus
-- citent le numéro d'une facture reprise (l'import et son retrait, les gardes des factures reprises et de leurs lignes,
-- l'encaissement d'une reprise, la numérotation…) : une autre famille, que PATIENTSQL-Q3 ne nomme pas (une question au cabinet).
--
-- COMMENT ELLE S'APPLIQUE : PAR L'OUTIL — aucune instruction ne retire rien ; le mot de la suppression n'y paraît que dans
-- `tg_op = 'DELETE'`, que le détecteur laisse passer (mesuré le 09/10/2026, la 141 le dit aussi). APRÈS LA 141, JAMAIS AVANT : au
-- banc, son « Après » est la 141. VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique, après
-- celle de la 141. Le jour du oui, dans le même commit : le drapeau `REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE` se lève et le fichier
-- entre dans supabase/schema/ (après celui de la 141) ; puis son essai, et les essais qui suivent les mots que la base porte
-- (refusSansNomDeFichier, pieceDUneFactureReprise, recuParLaPieceCitee, plancherALEcartDAlignement, reglementsDeLaPieceCitee) se
-- rejouent, et les trois contrôles de l'export ; `rls.sql` n'est pas touché (aucune policy).
--
-- SON RETOUR rend les trois corps de la 141 (le numéro de la facture reprise), par l'outil aussi ; le drapeau se baisse d'abord.
-- Le retour de la 141 ne se joue qu'après lui.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  -- Déjà en base : une des trois fonctions porte le corps que cette migration pose.
  if exists (select 1 from (values
    ('citer_piece_de_facture_reprise(uuid, uuid, uuid)', 'ff5a50d77c85d740f8dc683b6c7e26dc'),
    ('garder_reglement_d_une_piece_reprise()', '3497c53b5f8ac79e325d6510d2a39fc2'),
    ('garder_piece_d_une_facture_reprise()', 'c94a41b062a08e3775157d59b0235058')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) = c.empreinte) then
    raise exception 'La migration refus_sans_numero_de_reprise est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les colonnes que les corps neufs lisent : la date d'émission et le montant TTC d'une facture.
  select string_agg(c.tab || '.' || c.col, ', ') into v_f from (values
    ('public.factures_emises', 'date_emission'), ('public.factures_emises', 'montant_ttc')
  ) as c(tab, col)
  where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass(c.tab) and a.attname = c.col and not a.attisdropped);
  if v_f is not null then
    raise exception 'refus_sans_numero_de_reprise : une colonne qu''elle lit manque (%) : relire la base.', v_f;
  end if;
  -- La 141 d'abord : une des trois fonctions porte encore le corps de la production (REPET-Q2), celui d'avant la 141, dont les
  -- refus nomment la pièce par son fichier.
  select string_agg(c.f, ', ' order by c.f) into v_f from (values
    ('citer_piece_de_facture_reprise(uuid, uuid, uuid)', '77a922ef4f1ab85dfe523f892debea98'),
    ('garder_reglement_d_une_piece_reprise()', '60d15a7bc182bd7f9422d708e617ddd7'),
    ('garder_piece_d_une_facture_reprise()', 'cacad8a40eed2d998eee2f48ac5aa806')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) = c.empreinte;
  if v_f is not null then
    raise exception 'refus_sans_numero_de_reprise suppose la préparée n° 141 (refus_sans_nom_de_fichier), pas encore en base (les corps d''avant elle : %). Coller la 141 d''abord.', v_f;
  end if;
  -- Les trois fonctions qu'elle remplace, aux corps que la 141 pose, les retours chariot écartés. Un autre remplaçant collé
  -- avant elle se reprend.
  select string_agg(c.f, ', ' order by c.f) into v_f from (values
    ('citer_piece_de_facture_reprise(uuid, uuid, uuid)', '7cc303cf321e972a978e1c12caa6db17'),
    ('garder_reglement_d_une_piece_reprise()', 'e7f1a5a6c3743839e0922ab9d46245ac'),
    ('garder_piece_d_une_facture_reprise()', '95c91bf6e7d79ba795b9d3cb6790ad8a')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) is distinct from c.empreinte;
  if v_f is not null then
    raise exception 'refus_sans_numero_de_reprise : % n''est plus ce que cette migration remplace (le corps que pose la n° 141) : relire la migration avant de la coller.', v_f;
  end if;
end
$garde$;

-- ══ 1. La citation de l'original d'une facture reprise, nommée par sa date et son montant ══════════
-- Le corps que pose la n° 141 (7cc303cf…, supabase/preparees/20261226141000_…), la facture reprise nommée autrement.
create or replace function public.citer_piece_de_facture_reprise(p_dossier_id uuid, p_facture_id uuid, p_piece_id uuid) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_numero text;
  v_reprise date;
  v_piece public.pieces;
  v_autre text;
  v_date date;
  v_id uuid;
  -- A8Q5Q3-Q2 : ce que la pièce a reçu (en centimes), ce que l'import déclare encaissé avant la reprise, ce que le registre
  -- a déjà reçu, et ce que la facture porte, nette de ses avoirs (en centimes).
  v_recu bigint;
  v_avant numeric;
  v_deja numeric;
  v_net bigint;
begin
  -- 1. L'accès, avant toute lecture : le cabinet du dossier ; un dossier qui n'existe pas se refuse comme un dossier interdit.
  if p_dossier_id is null or not public.admin_du_dossier(p_dossier_id)
     or not exists (select 1 from public.dossiers d where d.id = p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  -- La validation d'un exercice attend ce geste, ou il l'attend (comme la désignation d'un exemplaire).
  perform pg_advisory_xact_lock_shared(public.cle_validation(p_dossier_id));
  -- 2. La facture reprise, de ce dossier, verrouillée : deux citations de la même facture se suivent.
  -- La facture reprise se nomme dans ses refus par sa date d'émission et son montant TTC, comme la pièce, jamais par son
  -- numéro (refus_sans_numero_de_reprise, la préparée n° 205, PATIENTSQL-Q3) : ce numéro est un texte libre de l'ancien
  -- logiciel, qui peut porter le nom d'un patient, et un refus part aussi au journal de la base. `v_numero` la porte.
  select case when f.date_emission is null then 'sans date' else 'du ' || to_char(f.date_emission, 'DD/MM/YYYY') end
         || case when coalesce(f.montant_ttc, 0) = 0 then '' else ' (' || case when f.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end into v_numero
    from public.factures_importees i
    join public.factures_emises f on f.id = i.facture_id
   where i.facture_id = p_facture_id and i.dossier_id = p_dossier_id
     for update of i;
  if not found then
    raise exception 'Cette facture n''est pas une facture reprise de ce dossier.' using errcode = '22023';
  end if;
  -- A8Q5Q3-Q2 : la facture, verrouillée comme `enregistrer_encaissement` la verrouille — une citation et un encaissement
  -- se suivent, et le second voit le premier.
  perform 1 from public.factures_emises f where f.id = p_facture_id for no key update;
  -- Ses refus nomment la pièce par sa date, et par son montant TTC quand elle en a un, jamais par le nom de son fichier
  -- (refus_sans_nom_de_fichier, la préparée n° 141, PATIENTSQL-Q2) : un refus part aussi au journal de la base, et le
  -- nom d'un fichier déposé par un praticien peut nommer un patient.
  select case when p.date_piece is null then 'sans date' else 'du ' || to_char(p.date_piece, 'DD/MM/YYYY') end
         || case when coalesce(p.montant_ttc, 0) = 0 then '' else ' (' || case when p.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(p.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end into v_autre
    from public.pieces_des_factures_reprises r
    join public.pieces p on p.id = r.piece_id
   where r.facture_id = p_facture_id and r.retire_le is null;
  if found then
    raise exception 'La facture reprise % cite déjà la pièce % : retirer ce lien d''abord.', v_numero, v_autre
      using errcode = '23514';
  end if;
  -- 3. La pièce, de ce dossier seulement (un compte qui n'y a pas droit n'apprend pas qu'elle existe), verrouillée : un
  -- règlement qui la cite en même temps attend ce geste, ou ce geste le voit.
  select * into v_piece from public.pieces p where p.id = p_piece_id and p.dossier_id = p_dossier_id for update;
  if not found then
    raise exception 'Pièce introuvable dans ce dossier.' using errcode = 'P0002';
  end if;
  if v_piece.type_piece is distinct from 'vente' then
    raise exception 'Seule une pièce de vente est l''original d''une facture reprise.' using errcode = '22023';
  end if;
  if v_piece.facture_id is not null then
    raise exception 'La pièce % est l''exemplaire de la facture % de l''application : elle n''est pas l''original d''une facture reprise.',
      case when v_piece.date_piece is null then 'sans date' else 'du ' || to_char(v_piece.date_piece, 'DD/MM/YYYY') end
        || case when coalesce(v_piece.montant_ttc, 0) = 0 then '' else ' (' || case when v_piece.montant_ttc < 0 then '−' else '' end
        || replace(to_char(abs(v_piece.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
      coalesce((select f.numero from public.factures_emises f where f.id = v_piece.facture_id), '(sans numéro)')
      using errcode = '23514';
  end if;
  -- L'autre facture reprise qui la cite, nommée de même (refus_sans_numero_de_reprise, la préparée n° 205).
  select case when f.date_emission is null then 'sans date' else 'du ' || to_char(f.date_emission, 'DD/MM/YYYY') end
         || case when coalesce(f.montant_ttc, 0) = 0 then '' else ' (' || case when f.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end into v_autre
    from public.pieces_des_factures_reprises r
    join public.factures_emises f on f.id = r.facture_id
   where r.piece_id = p_piece_id and r.retire_le is null;
  if found then
    raise exception 'La pièce % est déjà l''original de la facture reprise % : une pièce n''est l''original que d''une facture reprise.',
      case when v_piece.date_piece is null then 'sans date' else 'du ' || to_char(v_piece.date_piece, 'DD/MM/YYYY') end
        || case when coalesce(v_piece.montant_ttc, 0) = 0 then '' else ' (' || case when v_piece.montant_ttc < 0 then '−' else '' end
        || replace(to_char(abs(v_piece.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
      v_autre using errcode = '23514';
  end if;
  -- Une pièce que la validation d'un exercice a figée se cite aussi (A8Q5-Q1) : le lien ne touche ni sa ligne ni ses
  -- écritures, et ne ferme que ses rapprochements d'après la reprise, qu'aucun exercice validé ne porte.
  -- 4. Un règlement de la pièce daté de la reprise ou d'après se défait d'abord : il passera par le registre.
  select d.reprise_des_factures_le into v_reprise from public.dossiers d where d.id = p_dossier_id;
  select min(x.jour) into v_date
    from (select l.date as jour from public.lignes_bancaires l where l.piece_id = p_piece_id and l.date >= v_reprise
          union all
          select l.date from public.reglements_groupes g join public.lignes_bancaires l on l.id = g.ligne_bancaire_id
           where g.piece_id = p_piece_id and l.date >= v_reprise
          union all
          select o.date from public.operations_caisse o
           where o.piece_id = p_piece_id and o.retire_le is null and o.date >= v_reprise
          union all
          select e.date from public.ecritures_brouillon e where e.piece_id = p_piece_id and e.date >= v_reprise) x;
  if v_date is not null then
    raise exception 'La pièce % est réglée le %, à la date de reprise des factures (le %) ou après : ce règlement passe par le registre de la facture reprise %. Défaire d''abord ce rapprochement.',
      case when v_piece.date_piece is null then 'sans date' else 'du ' || to_char(v_piece.date_piece, 'DD/MM/YYYY') end
        || case when coalesce(v_piece.montant_ttc, 0) = 0 then '' else ' (' || case when v_piece.montant_ttc < 0 then '−' else '' end
        || replace(to_char(abs(v_piece.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
      to_char(v_date, 'DD/MM/YYYY'), to_char(v_reprise, 'DD/MM/YYYY'), v_numero using errcode = '23514';
  end if;
  -- 4 bis. A8Q5Q3-Q2 : ce que la pièce a reçu avant la reprise est déjà compté, et le registre de la facture part du plus
  --    grand du déclaré et de ce reçu (`enregistrer_encaissement`). Quand ce reçu dépasse le déclaré alors que le registre a
  --    déjà des encaissements : d'une facture à plusieurs taux, il ne saurait plus sur lesquels ce paiement a porté ; à un
  --    taux, quand ils dépassent ensemble ce qu'elle porte, nette de ses avoirs, la même vente compterait deux fois.
  v_recu := public.recu_par_la_piece(p_piece_id);
  select coalesce(sum(fi.encaisse_avant_reprise), 0) into v_avant
    from public.factures_importees fi where fi.facture_id = p_facture_id;
  select coalesce(sum(e.montant), 0) into v_deja
    from public.encaissements_factures e where e.facture_id = p_facture_id and e.retire_le is null;
  if v_recu > v_avant * 100 and v_deja <> 0 then
    if (select count(*) from public.montants_par_taux_du_document(p_facture_id)) > 1 then
      raise exception 'La pièce % a reçu, avant la reprise, plus que l''import de la facture reprise % n''en déclare encaissé, et la facture porte plusieurs taux de TVA : son registre, qui a déjà reçu des encaissements, ne saurait plus sur lesquels ce paiement a porté. Retirer d''abord ces encaissements, ou reprendre l''import en y déclarant, taux par taux, ce que la pièce a reçu.',
        case when v_piece.date_piece is null then 'sans date' else 'du ' || to_char(v_piece.date_piece, 'DD/MM/YYYY') end
          || case when coalesce(v_piece.montant_ttc, 0) = 0 then '' else ' (' || case when v_piece.montant_ttc < 0 then '−' else '' end
          || replace(to_char(abs(v_piece.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
        v_numero using errcode = '23514';
    end if;
    select (f.montant_ttc * 100)::bigint
           - coalesce((select sum(m.ttc_centimes) from public.factures_emises a
                        cross join lateral public.montants_par_taux_facture(a.id) m
                        where a.facture_origine_id = p_facture_id and a.type = 'avoir' and a.statut = 'validee'), 0)::bigint
           - coalesce((select sum(-a.montant_ttc) * 100 from public.factures_importees ai
                        join public.factures_emises a on a.id = ai.facture_id
                        where ai.origine_id = p_facture_id and a.type = 'avoir' and a.statut = 'importee'), 0)::bigint
      into v_net from public.factures_emises f where f.id = p_facture_id;
    if v_deja * 100 + v_recu > v_net then
      raise exception 'La pièce % a reçu % € avant la reprise, et le registre de la facture reprise % en a déjà reçu % € : ensemble, ils dépassent ce qu''elle porte (% €, nette de ses avoirs), et la même vente compterait deux fois. Retirer d''abord ces encaissements, ou citer une autre pièce.',
        case when v_piece.date_piece is null then 'sans date' else 'du ' || to_char(v_piece.date_piece, 'DD/MM/YYYY') end
          || case when coalesce(v_piece.montant_ttc, 0) = 0 then '' else ' (' || case when v_piece.montant_ttc < 0 then '−' else '' end
          || replace(to_char(abs(v_piece.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
        replace(to_char(v_recu / 100.0, 'FM999999999990.00'), '.', ','), v_numero,
        replace(to_char(v_deja, 'FM999999999990.00'), '.', ','), replace(to_char(v_net / 100.0, 'FM999999999990.00'), '.', ',')
        using errcode = '23514';
    end if;
  end if;
  -- 5. Le lien.
  perform set_config('jd.piece_de_reprise', p_facture_id::text, true);
  insert into public.pieces_des_factures_reprises (dossier_id, facture_id, piece_id, cite_par)
    values (p_dossier_id, p_facture_id, p_piece_id, auth.uid())
    returning id into v_id;
  perform set_config('jd.piece_de_reprise', '', true);
  return v_id;
end
$$;

-- ══ 2. Les règlements de l'original d'une facture reprise, nommée par sa date et son montant ══════════
-- Le corps que pose la n° 141 (e7f1a5a6…, supabase/preparees/20261226141000_…), la facture reprise nommée autrement.
create or replace function public.garder_reglement_d_une_piece_reprise() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date;
  v_numero text;
  v_reprise date;
  v_nom text;
begin
  if new.piece_id is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and new.piece_id is not distinct from old.piece_id
     and (to_jsonb(new)->>'date') is not distinct from (to_jsonb(old)->>'date')
     and (to_jsonb(new)->>'ligne_bancaire_id') is not distinct from (to_jsonb(old)->>'ligne_bancaire_id') then
    return new;
  end if;
  -- La pièce verrouillée en partage AVANT de lire le lien : un lien qui se cite en même temps (il la verrouille) attend ce
  -- règlement, ou ce règlement l'attend et le voit.
  perform 1 from public.pieces p where p.id = new.piece_id for key share;
  -- Ses refus nomment la pièce par sa date, et par son montant TTC quand elle en a un, jamais par le nom de son fichier
  -- (refus_sans_nom_de_fichier, la préparée n° 141, PATIENTSQL-Q2) : un refus part aussi au journal de la base, et le
  -- nom d'un fichier déposé par un praticien peut nommer un patient.
  -- La facture reprise se nomme dans ses refus par sa date d'émission et son montant TTC, comme la pièce, jamais par son
  -- numéro (refus_sans_numero_de_reprise, la préparée n° 205, PATIENTSQL-Q3) : ce numéro est un texte libre de l'ancien
  -- logiciel, qui peut porter le nom d'un patient, et un refus part aussi au journal de la base. `v_numero` la porte.
  select case when f.date_emission is null then 'sans date' else 'du ' || to_char(f.date_emission, 'DD/MM/YYYY') end
         || case when coalesce(f.montant_ttc, 0) = 0 then '' else ' (' || case when f.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
         d.reprise_des_factures_le,
         case when p.date_piece is null then 'sans date' else 'du ' || to_char(p.date_piece, 'DD/MM/YYYY') end
         || case when coalesce(p.montant_ttc, 0) = 0 then '' else ' (' || case when p.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(p.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end into v_numero, v_reprise, v_nom
    from public.pieces_des_factures_reprises r
    join public.factures_emises f on f.id = r.facture_id
    join public.dossiers d on d.id = r.dossier_id
    join public.pieces p on p.id = r.piece_id
   where r.piece_id = new.piece_id and r.retire_le is null;
  if not found then
    return new;
  end if;
  -- La date du règlement : celle de son mouvement pour une part d'un virement groupé, la sienne sinon.
  if tg_table_name = 'reglements_groupes' then
    select l.date into v_date from public.lignes_bancaires l where l.id = (to_jsonb(new)->>'ligne_bancaire_id')::uuid;
  else
    v_date := (to_jsonb(new)->>'date')::date;
  end if;
  if v_date >= v_reprise then
    raise exception 'La pièce % est l''original de la facture reprise % : ses règlements datés de la reprise des factures (le %) ou d''après passent par le registre de la facture, et le règlement du % ne la cite pas.',
      v_nom, v_numero, to_char(v_reprise, 'DD/MM/YYYY'), to_char(v_date, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  return new;
end
$$;

-- ══ 3. L'original d'une facture reprise, nommée par sa date et son montant ══════════
-- Le corps que pose la n° 141 (95c91bf6…, supabase/preparees/20261226141000_…), la facture reprise nommée autrement.
create or replace function public.garder_piece_d_une_facture_reprise() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_numero text;
begin
  -- La facture reprise se nomme dans ses refus par sa date d'émission et son montant TTC, comme la pièce, jamais par son
  -- numéro (refus_sans_numero_de_reprise, la préparée n° 205, PATIENTSQL-Q3) : ce numéro est un texte libre de l'ancien
  -- logiciel, qui peut porter le nom d'un patient, et un refus part aussi au journal de la base. `v_numero` la porte.
  select case when f.date_emission is null then 'sans date' else 'du ' || to_char(f.date_emission, 'DD/MM/YYYY') end
         || case when coalesce(f.montant_ttc, 0) = 0 then '' else ' (' || case when f.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(f.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end into v_numero
    from public.pieces_des_factures_reprises r
    join public.factures_emises f on f.id = r.facture_id
   where r.piece_id = old.id and r.retire_le is null;
  if not found then
    return public.retour_declencheur(tg_op, old, new);
  end if;
  -- Ses refus nomment la pièce par sa date, et par son montant TTC quand elle en a un, jamais par le nom de son fichier
  -- (refus_sans_nom_de_fichier, la préparée n° 141, PATIENTSQL-Q2) : un refus part aussi au journal de la base, et le
  -- nom d'un fichier déposé par un praticien peut nommer un patient.
  if tg_op = 'DELETE' then
    -- Avec son dossier, elle part ; seule, pas tant que le lien vit.
    if not exists (select 1 from public.dossiers d where d.id = old.dossier_id) then
      return old;
    end if;
    raise exception 'La pièce % est l''original de la facture reprise % : retirer ce lien avant de la supprimer.',
      case when old.date_piece is null then 'sans date' else 'du ' || to_char(old.date_piece, 'DD/MM/YYYY') end
        || case when coalesce(old.montant_ttc, 0) = 0 then '' else ' (' || case when old.montant_ttc < 0 then '−' else '' end
        || replace(to_char(abs(old.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
      v_numero using errcode = '23514';
  end if;
  if new.dossier_id is distinct from old.dossier_id or new.type_piece is distinct from 'vente'
     or (new.facture_id is not null and new.facture_id is distinct from old.facture_id) then
    raise exception 'La pièce % est l''original de la facture reprise % : elle reste une pièce de vente de son dossier, exemplaire d''aucune facture de l''application. Retirer ce lien d''abord.',
      case when old.date_piece is null then 'sans date' else 'du ' || to_char(old.date_piece, 'DD/MM/YYYY') end
        || case when coalesce(old.montant_ttc, 0) = 0 then '' else ' (' || case when old.montant_ttc < 0 then '−' else '' end
        || replace(to_char(abs(old.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
      v_numero using errcode = '23514';
  end if;
  return new;
end
$$;

-- ══ 4. La garde de fin ══════════
do $fin$
declare
  v_f text;
begin
  select string_agg(c.f, ', ' order by c.f) into v_f from (values
    ('citer_piece_de_facture_reprise(uuid, uuid, uuid)', 'ff5a50d77c85d740f8dc683b6c7e26dc', true, false),
    ('garder_reglement_d_une_piece_reprise()', '3497c53b5f8ac79e325d6510d2a39fc2', false, false),
    ('garder_piece_d_une_facture_reprise()', 'c94a41b062a08e3775157d59b0235058', false, false)
  ) as c(f, empreinte, connecte, anonyme)
  where not exists (select 1 from pg_proc p
                     where p.oid = to_regprocedure('public.' || c.f)
                       and p.prosecdef and p.proconfig @> array['search_path=public']
                       and md5(replace(p.prosrc, chr(13), '')) = c.empreinte)
     or has_function_privilege('authenticated', to_regprocedure('public.' || c.f), 'execute') is distinct from c.connecte
     or has_function_privilege('anon', to_regprocedure('public.' || c.f), 'execute') is distinct from c.anonyme;
  if v_f is not null then
    raise exception 'Garde de fin : % n''est pas ce que la migration refus_sans_numero_de_reprise pose.', v_f;
  end if;
end
$fin$;

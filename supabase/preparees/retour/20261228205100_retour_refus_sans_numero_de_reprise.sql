-- LE RETOUR DE LA N° 205 (`refus_sans_numero_de_reprise`, PATIENTSQL-Q3 ; en production depuis le 29/12/2026, 346 :
-- supabase/schema/20261229133925_refus_sans_numero_de_reprise.sql) : les trois fonctions rendues aux corps que
-- pose la n° 141 (`refus_sans_nom_de_fichier`), où leurs refus nomment la facture reprise par son numéro. PAR L'OUTIL : aucune
-- instruction ne retire rien (le mot de la suppression n'y paraît que dans `tg_op = 'DELETE'`). Le drapeau
-- `REFUS_SANS_NUMERO_DE_REPRISE_EN_BASE` se baisse d'abord (son état d'avant : le numéro), puis ce retour se joue ; son essai et
-- ceux des fonctions se rejouent après, et les trois contrôles de l'export. Le retour de la 141, s'il doit suivre, ne se joue
-- qu'après celui-ci (il exige les corps qu'il a posés, que ce retour rend).
--
-- Sa garde de tête : rien à défaire quand les trois corps sont ceux de la 141, ou ceux de la production (ni elle ni la 141 en
-- base) ; un refus quand l'un d'eux n'est ni celui de la 141 ni celui que la migration a posé (une migration d'après l'a repris :
-- son retour se joue d'abord) — rien ne s'écrase en silence ; les corps qu'elle rend : ceux de la n° 141, à l'octet.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  -- Rien à défaire : les trois corps sont ceux de la n° 141.
  if not exists (select 1 from (values
    ('citer_piece_de_facture_reprise(uuid, uuid, uuid)', '7cc303cf321e972a978e1c12caa6db17'),
    ('garder_reglement_d_une_piece_reprise()', 'e7f1a5a6c3743839e0922ab9d46245ac'),
    ('garder_piece_d_une_facture_reprise()', '95c91bf6e7d79ba795b9d3cb6790ad8a')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) is distinct from c.empreinte) then
    raise exception 'Le retour de refus_sans_numero_de_reprise n''a rien à défaire : les trois fonctions portent déjà les corps de la n° 141.';
  end if;
  -- Rien à défaire non plus : les trois corps sont ceux de la production, d'avant la 141 (ni elle ni la 141 en base).
  if not exists (select 1 from (values
    ('citer_piece_de_facture_reprise(uuid, uuid, uuid)', '77a922ef4f1ab85dfe523f892debea98'),
    ('garder_reglement_d_une_piece_reprise()', '60d15a7bc182bd7f9422d708e617ddd7'),
    ('garder_piece_d_une_facture_reprise()', 'cacad8a40eed2d998eee2f48ac5aa806')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) is distinct from c.empreinte) then
    raise exception 'Le retour de refus_sans_numero_de_reprise n''a rien à défaire : ni elle ni la n° 141 ne sont en base (les trois fonctions portent les corps de la production).';
  end if;
  -- Chaque fonction au corps que la migration a posé, et à nul autre.
  select string_agg(c.f, ', ' order by c.f) into v_f from (values
    ('citer_piece_de_facture_reprise(uuid, uuid, uuid)', 'ff5a50d77c85d740f8dc683b6c7e26dc'),
    ('garder_reglement_d_une_piece_reprise()', '3497c53b5f8ac79e325d6510d2a39fc2'),
    ('garder_piece_d_une_facture_reprise()', 'c94a41b062a08e3775157d59b0235058')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) is distinct from c.empreinte;
  if v_f is not null then
    raise exception 'Retour de refus_sans_numero_de_reprise : % ne porte pas le corps que la migration a posé : une migration d''après l''a reprise, son retour d''abord.', v_f;
  end if;
end
$garde$;

-- ══ 1. La citation de l'original d'une facture reprise : le corps de la n° 141 ══════════
-- supabase/schema/20261229133746_refus_sans_nom_de_fichier.sql, md5 7cc303cf….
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
  select f.numero into v_numero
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
  select f.numero into v_autre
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

-- ══ 2. Les règlements de l'original d'une facture reprise : le corps de la n° 141 ══════════
-- supabase/schema/20261229133746_refus_sans_nom_de_fichier.sql, md5 e7f1a5a6….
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
  select f.numero, d.reprise_des_factures_le,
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

-- ══ 3. L'original d'une facture reprise : le corps de la n° 141 ══════════
-- supabase/schema/20261229133746_refus_sans_nom_de_fichier.sql, md5 95c91bf6….
create or replace function public.garder_piece_d_une_facture_reprise() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_numero text;
begin
  select f.numero into v_numero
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
    ('citer_piece_de_facture_reprise(uuid, uuid, uuid)', '7cc303cf321e972a978e1c12caa6db17', true, false),
    ('garder_reglement_d_une_piece_reprise()', 'e7f1a5a6c3743839e0922ab9d46245ac', false, false),
    ('garder_piece_d_une_facture_reprise()', '95c91bf6e7d79ba795b9d3cb6790ad8a', false, false)
  ) as c(f, empreinte, connecte, anonyme)
  where not exists (select 1 from pg_proc p
                     where p.oid = to_regprocedure('public.' || c.f)
                       and p.prosecdef and p.proconfig @> array['search_path=public']
                       and md5(replace(p.prosrc, chr(13), '')) = c.empreinte)
     or has_function_privilege('authenticated', to_regprocedure('public.' || c.f), 'execute') is distinct from c.connecte
     or has_function_privilege('anon', to_regprocedure('public.' || c.f), 'execute') is distinct from c.anonyme;
  if v_f is not null then
    raise exception 'Garde de fin : % n''est pas ce que le retour de refus_sans_numero_de_reprise rend.', v_f;
  end if;
end
$fin$;

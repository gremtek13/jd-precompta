-- PATIENTSQL-Q2 — LES REFUS DE LA BASE NE NOMMENT PLUS LE FICHIER D'UNE PIÈCE (la préparée n° 141, `refus_sans_nom_de_fichier`).
-- PRÉPARÉE le 25/12/2026, PAS APPLIQUÉE : la question est posée au cabinet (PATIENTSQL-Q2, recommandation : oui, une préparée
-- par famille, les fichiers des pièces d'abord), pas tranchée. Le retour :
-- supabase/preparees/retour/20261226141100_retour_refus_sans_nom_de_fichier.sql ; l'essai : supabase/essais/refusSansNomDeFichier.sql
-- (réplique seule) ; le module qui nomme la pièce à l'écran comme la base : src/lib/pieceSansNomDeFichier.ts (le drapeau
-- `REFUS_SANS_NOM_DE_FICHIER_EN_BASE`, baissé jusqu'à l'application), et ceux qui redisent ces refus avant le clic
-- (lib/exemplairesDesFactures.ts, lib/pieceDUneFactureReprise.ts, lib/recuParLaPieceCitee.ts) ; le texte confronté à
-- l'export, à l'essai et à l'écran : src/lib/refusSansNomDeFichier.test.ts.
--
-- CE QU'ELLE CORRIGE. La suite de la n° 140 (`refus_sans_tiers`, PATIENT-SQL-Q1 (A)). Quatorze refus de six fonctions nomment
-- une pièce par le nom de son fichier, entre guillemets (« La pièce « … » est l'exemplaire de la facture … »). Un refus part à
-- l'appelant, et aussi au journal de la base : une ERROR, son message entier, que Supabase garde et que l'outil des journaux
-- relit (`query_logs`). Chez un praticien de santé, le nom du fichier qu'il dépose peut nommer un patient (code pénal,
-- art. 226-13, le secret professionnel ; RGPD, art. 5, 1, c, la minimisation ; le FEC les tait déjà, PATIENT-FEC-Q1 (A)).
-- L'inventaire de tous les refus de l'export qui citent un tiers, un libellé, un client ou un fichier : HISTORIQUE.md,
-- « 25/12/2026 — PATIENT-FEC-Q2 ET PATIENT-SQL-Q1, PRÉPARÉS », revérifié le 25/12/2026 sur l'export et sur une copie de la
-- réplique à 337 (« 25/12/2026 — PATIENTSQL-Q2 : LA PRÉPARÉE 141 »).
--
-- CE QU'ELLE POSE, rien d'autre : six fonctions remplacées, chacune au corps de la production (337) au caractère près, sauf
-- ses refus qui nommaient le fichier :
--   - `garder_vente_d_un_dossier_bascule` (G3, la pièce de vente d'un dossier basculé (trois refus, la pièce telle qu'elle serait)) : supabase/schema/20261024052424_jumelle_inversee.sql, md5 aee77275… ;
--   - `garder_exemplaire_d_une_source` (G4, l'exemplaire d'une facture source (un refus)) : supabase/schema/20261024052424_jumelle_inversee.sql, md5 c02bc9ba… ;
--   - `citer_piece_de_facture_reprise` (la citation de l'original d'une facture reprise (six refus)) : supabase/schema/20261115075201_recu_par_la_piece_citee.sql, md5 77a922ef… ;
--   - `retirer_piece_de_facture_reprise` (le retrait de ce lien (un refus)) : supabase/schema/20261110143243_piece_d_une_facture_reprise.sql, md5 d02594c4… ;
--   - `garder_reglement_d_une_piece_reprise` (la garde des règlements de cet original (un refus)) : supabase/schema/20261110143243_piece_d_une_facture_reprise.sql, md5 60d15a7b… ;
--   - `garder_piece_d_une_facture_reprise` (la garde de cet original (deux refus, la pièce telle qu'elle était)) : supabase/schema/20261110143243_piece_d_une_facture_reprise.sql, md5 cacad8a4… ;
-- La pièce s'y nomme par sa DATE (« du JJ/MM/AAAA », sinon « sans date »), suivie de son MONTANT TTC entre parenthèses quand
-- elle en a un (« (1200,00 €) », précédé du signe moins typographique pour un avoir ; rien quand il n'est pas lu, nul ou zéro,
-- la règle de la n° 140) — l'écriture des dates et des montants des autres refus de la base, que l'écran remet à son format
-- (`lib/montantsDesRefus.ts`). Sans guillemets, comme la 140. Le nom se compose dans le refus même, ou dans la sélection qui
-- lisait le fichier : rien ne s'ajoute au chemin d'une écriture acceptée. Mêmes codes (23514), même ordre, chaque phrase
-- finie comme hier. Les droits d'exécution, `security definer`, le chemin de recherche, le propriétaire et le commentaire de
-- chaque fonction restent (`create or replace`) ; la garde de fin les relit.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune colonne, aucune donnée, aucune policy, aucun droit, aucun déclencheur ; aucun
-- autre refus ; ce que chaque fonction accepte et écrit est ce qu'elle acceptait et écrivait hier. Hors d'elle : la n° 140 (le
-- virement groupé) ; les refus qui nomment un client (`enregistrer_contact`, `delier_fiche_liee`, `importer_contacts`, une
-- autre famille de PATIENTSQL-Q2) ; les deux refus de `poser_compte_bancaire` qui nomment le fichier d'un RELEVÉ (un export
-- de la banque, que le cabinet importe, jamais un document d'un patient ; la préparée 128 en garde le corps à son empreinte,
-- 037c9a10…, et lib/importParCompte.ts le redit) : laissés tels quels.
--
-- COMMENT ELLE S'APPLIQUE : PAR L'OUTIL — aucune instruction ne retire rien ; le mot de la suppression n'y paraît que dans
-- `tg_op = 'DELETE'`, que le détecteur laisse passer (mesuré le 09/10/2026). Indépendante des autres préparées : aucune ne
-- remplace ces six fonctions (e7a, la 74, la 128, la 131 et la 140 comprises) ; au banc, après la 140. VERSION PROVISOIRE :
-- le fichier prendra la version que portera sa ligne d'historique. Le jour du oui, dans le même commit : le drapeau
-- `REFUS_SANS_NOM_DE_FICHIER_EN_BASE` se lève et le fichier entre dans supabase/schema/ ; puis son essai, et les essais qui
-- suivent les mots que la base porte (exemplairesDesFactures, pieceDUneFactureReprise, recuParLaPieceCitee,
-- plancherALEcartDAlignement, reglementsDeLaPieceCitee) se rejouent, et les trois contrôles de l'export ; `rls.sql` n'est pas
-- touché (aucune policy).
--
-- SON RETOUR rend les six corps de la production (le fichier nommé), par l'outil aussi ; le drapeau se baisse d'abord.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  -- Déjà en base : une des six fonctions porte le corps que cette migration pose.
  if exists (select 1 from (values
    ('garder_vente_d_un_dossier_bascule()', '5e276c103fe3cdf9cae365c1477cf759'),
    ('garder_exemplaire_d_une_source()', 'a3b3d9eff065c070704a7a9312809392'),
    ('citer_piece_de_facture_reprise(uuid, uuid, uuid)', '7cc303cf321e972a978e1c12caa6db17'),
    ('retirer_piece_de_facture_reprise(uuid, uuid)', 'c6d773f1915d172f00c473340d08e0cb'),
    ('garder_reglement_d_une_piece_reprise()', 'e7f1a5a6c3743839e0922ab9d46245ac'),
    ('garder_piece_d_une_facture_reprise()', '95c91bf6e7d79ba795b9d3cb6790ad8a')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) = c.empreinte) then
    raise exception 'La migration refus_sans_nom_de_fichier est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les colonnes que les corps neufs lisent : la date et le montant TTC d'une pièce.
  select string_agg(c.tab || '.' || c.col, ', ') into v_f from (values
    ('public.pieces', 'date_piece'), ('public.pieces', 'montant_ttc')
  ) as c(tab, col)
  where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass(c.tab) and a.attname = c.col and not a.attisdropped);
  if v_f is not null then
    raise exception 'refus_sans_nom_de_fichier : une colonne qu''elle lit manque (%) : relire la base.', v_f;
  end if;
  -- Les six fonctions qu'elle remplace, aux corps que la production porte (REPET-Q2), les retours chariot écartés. Un autre
  -- remplaçant collé avant elle se reprend.
  select string_agg(c.f, ', ' order by c.f) into v_f from (values
    ('garder_vente_d_un_dossier_bascule()', 'aee772754508c00344647007eab311aa'),
    ('garder_exemplaire_d_une_source()', 'c02bc9ba2fa4a2c8f887fd88c6b93f71'),
    ('citer_piece_de_facture_reprise(uuid, uuid, uuid)', '77a922ef4f1ab85dfe523f892debea98'),
    ('retirer_piece_de_facture_reprise(uuid, uuid)', 'd02594c4582ce1f7228f43027b752da5'),
    ('garder_reglement_d_une_piece_reprise()', '60d15a7bc182bd7f9422d708e617ddd7'),
    ('garder_piece_d_une_facture_reprise()', 'cacad8a40eed2d998eee2f48ac5aa806')
  ) as c(f, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || c.f)) is distinct from c.empreinte;
  if v_f is not null then
    raise exception 'refus_sans_nom_de_fichier : % n''est plus ce que cette migration remplace : relire la migration avant de la coller.', v_f;
  end if;
end
$garde$;

-- ══ 1. G3 : la pièce de vente d'un dossier basculé, nommée par sa date et son montant ══════════
-- Le corps de production (aee77275…, supabase/schema/20261024052424_jumelle_inversee.sql), ses refus nommés autrement.
create or replace function public.garder_vente_d_un_dossier_bascule() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bascule boolean;
  v_pont uuid;
  v_contraire boolean;
  v_nombre integer;
  v_numero text;
begin
  if new.type_piece <> 'vente' or new.statut <> 'validee' then
    return new;
  end if;
  -- Au passage seulement : une pièce validée avant la bascule reste ce qu'elle est (EC3-Q1).
  if tg_op = 'UPDATE' and old.statut = 'validee' and old.type_piece = 'vente' and old.dossier_id = new.dossier_id
     and old.facture_id is not distinct from new.facture_id and old.vente_hors_des_factures = new.vente_hors_des_factures then
    return new;
  end if;
  -- La restauration réinsère un état déjà gardé : ses transmissions peuvent venir après ses pièces.
  if tg_op = 'INSERT' and public.is_super_admin() then
    return new;
  end if;
  select d.ventes_par_les_factures into v_bascule from public.dossiers d where d.id = new.dossier_id for share;
  if not coalesce(v_bascule, false) then
    return new;
  end if;
  -- 1. Insérée validée.
  if tg_op = 'INSERT' then
    raise exception 'Une pièce de vente naît à valider dans un dossier dont les factures sont la source de leurs ventes.'
      using errcode = '23514';
  end if;
  select count(*), bool_or(x.nature_contraire), min(x.facture_id::text)::uuid into v_nombre, v_contraire, v_pont
    from public.factures_du_pont(new) x;
  -- Ses refus nomment la pièce par sa date, et par son montant TTC quand elle en a un, jamais par le nom de son fichier
  -- (refus_sans_nom_de_fichier, la préparée n° 141, PATIENTSQL-Q2) : un refus part aussi au journal de la base, et le
  -- nom d'un fichier déposé par un praticien peut nommer un patient.
  -- 2. Le pont la rattache à une facture qu'elle ne désigne pas.
  if v_nombre = 1 and not v_contraire and new.facture_id is distinct from v_pont then
    select f.numero into v_numero from public.factures_emises f where f.id = v_pont;
    raise exception 'La pièce % est la facture % émise dans l''application, revenue comme pièce : désignez-la exemplaire de cette facture avant de la valider.',
      case when new.date_piece is null then 'sans date' else 'du ' || to_char(new.date_piece, 'DD/MM/YYYY') end
        || case when coalesce(new.montant_ttc, 0) = 0 then '' else ' (' || case when new.montant_ttc < 0 then '−' else '' end
        || replace(to_char(abs(new.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
      coalesce(v_numero, '(sans numéro)') using errcode = '23514';
  end if;
  -- 3. Ses preuves se contredisent (VF6-Q5).
  if v_nombre > 1 or v_contraire then
    raise exception 'Les preuves de la pièce % se contredisent — elle porte plusieurs factures émises, ou une autre nature que la facture que son numéro désigne : vérifiez-la sur la plateforme avant de la valider.',
      case when new.date_piece is null then 'sans date' else 'du ' || to_char(new.date_piece, 'DD/MM/YYYY') end
        || case when coalesce(new.montant_ttc, 0) = 0 then '' else ' (' || case when new.montant_ttc < 0 then '−' else '' end
        || replace(to_char(abs(new.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end
      using errcode = '23514';
  end if;
  -- 4. Ni désignée ni déclarée.
  if new.facture_id is null and not new.vente_hors_des_factures then
    raise exception 'Désignez la pièce % exemplaire de sa facture, ou déclarez-la vente hors des factures de l''application, avant de la valider : les factures de ce dossier sont la source de leurs ventes.',
      case when new.date_piece is null then 'sans date' else 'du ' || to_char(new.date_piece, 'DD/MM/YYYY') end
        || case when coalesce(new.montant_ttc, 0) = 0 then '' else ' (' || case when new.montant_ttc < 0 then '−' else '' end
        || replace(to_char(abs(new.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end
      using errcode = '23514';
  end if;
  return new;
end
$$;

-- ══ 2. G4 : l'exemplaire d'une facture source ══════════
-- Le corps de production (c02bc9ba…, supabase/schema/20261024052424_jumelle_inversee.sql), ses refus nommés autrement.
create or replace function public.garder_exemplaire_d_une_source() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_nom text;
  v_numero text;
begin
  if new.piece_id is null or (tg_op = 'UPDATE' and new.piece_id is not distinct from old.piece_id) then
    return new;
  end if;
  -- Ses refus nomment la pièce par sa date, et par son montant TTC quand elle en a un, jamais par le nom de son fichier
  -- (refus_sans_nom_de_fichier, la préparée n° 141, PATIENTSQL-Q2) : un refus part aussi au journal de la base, et le
  -- nom d'un fichier déposé par un praticien peut nommer un patient.
  select case when p.date_piece is null then 'sans date' else 'du ' || to_char(p.date_piece, 'DD/MM/YYYY') end
         || case when coalesce(p.montant_ttc, 0) = 0 then '' else ' (' || case when p.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(p.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end,
         f.numero into v_nom, v_numero
    from public.pieces p join public.factures_emises f on f.id = p.facture_id
   where p.id = new.piece_id and f.source_de_la_vente;
  if found then
    raise exception 'La pièce % est l''exemplaire de la facture %, source de sa vente : la vente se règle et s''écrit par sa facture et ses encaissements.',
      v_nom, coalesce(v_numero, '(sans numéro)') using errcode = '23514';
  end if;
  return new;
end
$$;

-- ══ 3. La citation de l'original d'une facture reprise ══════════
-- Le corps de production (77a922ef…, supabase/schema/20261115075201_recu_par_la_piece_citee.sql), ses refus nommés autrement.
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

-- ══ 4. Le retrait de ce lien ══════════
-- Le corps de production (d02594c4…, supabase/schema/20261110143243_piece_d_une_facture_reprise.sql), ses refus nommés autrement.
create or replace function public.retirer_piece_de_facture_reprise(p_dossier_id uuid, p_facture_id uuid) returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_piece uuid;
  v_nom text;
  v_annee integer;
begin
  if p_dossier_id is null or not public.admin_du_dossier(p_dossier_id)
     or not exists (select 1 from public.dossiers d where d.id = p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  perform pg_advisory_xact_lock_shared(public.cle_validation(p_dossier_id));
  -- Ses refus nomment la pièce par sa date, et par son montant TTC quand elle en a un, jamais par le nom de son fichier
  -- (refus_sans_nom_de_fichier, la préparée n° 141, PATIENTSQL-Q2) : un refus part aussi au journal de la base, et le
  -- nom d'un fichier déposé par un praticien peut nommer un patient.
  select r.id, r.piece_id,
         case when p.date_piece is null then 'sans date' else 'du ' || to_char(p.date_piece, 'DD/MM/YYYY') end
         || case when coalesce(p.montant_ttc, 0) = 0 then '' else ' (' || case when p.montant_ttc < 0 then '−' else '' end
         || replace(to_char(abs(p.montant_ttc), 'FM999999999990.00'), '.', ',') || ' €)' end into v_id, v_piece, v_nom
    from public.pieces_des_factures_reprises r
    join public.pieces p on p.id = r.piece_id
   where r.facture_id = p_facture_id and r.dossier_id = p_dossier_id and r.retire_le is null
     for update of r;
  if not found then
    raise exception 'Cette facture reprise ne cite aucune pièce de ce dossier.' using errcode = '22023';
  end if;
  v_annee := public.exercice_figeant_la_piece(v_piece);
  if v_annee is not null then
    raise exception 'La pièce % justifie une écriture validée de l''exercice % : le lien qui la cite ne se retire plus.',
      v_nom, v_annee using errcode = '23514';
  end if;
  perform set_config('jd.piece_de_reprise_retiree', v_id::text, true);
  update public.pieces_des_factures_reprises set retire_le = now(), retire_par = auth.uid() where id = v_id;
  perform set_config('jd.piece_de_reprise_retiree', '', true);
  return v_piece;
end
$$;

-- ══ 5. Les règlements de l'original d'une facture reprise ══════════
-- Le corps de production (60d15a7b…, supabase/schema/20261110143243_piece_d_une_facture_reprise.sql), ses refus nommés autrement.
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

-- ══ 6. L'original d'une facture reprise ══════════
-- Le corps de production (cacad8a4…, supabase/schema/20261110143243_piece_d_une_facture_reprise.sql), ses refus nommés autrement.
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

-- ══ 7. La garde de fin ══════════
do $fin$
declare
  v_f text;
begin
  select string_agg(c.f, ', ' order by c.f) into v_f from (values
    ('garder_vente_d_un_dossier_bascule()', '5e276c103fe3cdf9cae365c1477cf759', false, false),
    ('garder_exemplaire_d_une_source()', 'a3b3d9eff065c070704a7a9312809392', false, false),
    ('citer_piece_de_facture_reprise(uuid, uuid, uuid)', '7cc303cf321e972a978e1c12caa6db17', true, false),
    ('retirer_piece_de_facture_reprise(uuid, uuid)', 'c6d773f1915d172f00c473340d08e0cb', true, false),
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
    raise exception 'Garde de fin : % n''est pas ce que la migration refus_sans_nom_de_fichier pose.', v_f;
  end if;
end
$fin$;

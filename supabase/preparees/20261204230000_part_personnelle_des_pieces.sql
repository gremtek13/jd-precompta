-- LA PART PERSONNELLE D'UNE PIÈCE DE DÉPENSE, EN BASE (conception 64, PARTND) — PRÉPARÉE le 04/12/2026, PAS APPLIQUÉE. Par
-- l'outil : elle ne contient aucune suppression. Neuf colonnes NULLES de `pieces`, une contrainte, une garde, trois fonctions
-- s'ajoutent ; aucune ligne, aucune colonne ni aucun objet existant ne se retire ni ne change, et une pièce d'hier se lit comme
-- hier (toutes ses colonnes neuves nulles). Son retour : supabase/preparees/retour/20261204230100_retour_part_personnelle_des_pieces.sql.
-- Son essai : supabase/essais/partPersonnelleDesPieces.sql (une réplique, une transaction) ; puis rls.sql. Le module qu'elle
-- sert : src/lib/partNonDeductible.ts (la règle, en centimes entiers ; partNonDeductible.test.ts confronte ses refus et ses
-- bornes à ce texte). Le drapeau du branchement (les moteurs, l'écran, la sauvegarde) : `PART_NON_DEDUCTIBLE_PREVUE`, à poser
-- BAISSÉ avec ce lot (conception 64, § 8).
--
-- POURQUOI DES COLONNES DE LA PIÈCE, ET NON UNE TABLE À PART (conception 64, § 4) : la part vit et meurt avec la pièce. Le
-- figement est déjà celui de la pièce — `garder_piece_validee` compare la LIGNE ENTIÈRE dès qu'une écriture validée la cite —,
-- la cohérence avec le TTC se tient par une contrainte de LIGNE (une table à part demanderait une garde de chaque côté), la
-- sauvegarde et la restauration portent les colonnes avec la ligne, et chaque moteur, qui reçoit déjà la pièce, reçoit sa part
-- sans lecture de plus. Le précédent : `facture_id` et `date_echeance`, colonnes de la pièce écrites par leurs fonctions seules,
-- gardées par une garde security invoker qui lit un réglage local (`jd.exemplaire_facture`, `jd.echeance_piece`).
--
-- CE QU'ELLE POSE :
--   1. Les colonnes : la raison (liste fermée : `repas`, `usage_mixte`), la part personnelle en centimes TTC (signée comme la
--      pièce), la TRACE du calcul — pour un repas, le nombre de repas et les deux montants appliqués (la valeur du repas pris au
--      domicile, la limite du repas normal : BOI-BNC-BASE-40-60-60, § 130 et § 170), pour un usage mixte la fraction
--      professionnelle (BOI-BNC-BASE-40-10, § 240) —, qui l'a posée et quand.
--   2. La contrainte `pieces_part_personnelle` : tout ou rien ; une dépense (achat ou note de frais) ; la part RECALCULÉE de la
--      trace et du TTC, en entiers, comme src/lib/partNonDeductible.ts la calcule. Elle tient aussi la restauration.
--   3. La garde `garder_part_personnelle` (security invoker, comme `garder_exemplaire_facture`) : la part ne se pose, ne change
--      et ne se retire que par les deux fonctions (le réglage local `jd.part_personnelle`), une pièce ne naît avec une part que
--      réinsérée par le super-administrateur (la restauration) ; le montant, le type d'une pièce qui porte une part, et la date
--      d'une part de repas, ne changent qu'après son retrait — dit à ses mots, avant la contrainte.
--   4. `poser_part_des_repas`, `poser_part_d_usage_mixte`, `retirer_part_personnelle` (security invoker : la mise à jour passe
--      la RLS de `pieces`, le cabinet du dossier) : la part composée par l'application est VÉRIFIÉE (le même calcul, en entiers) ;
--      une pièce qu'une écriture validée cite, ou une pièce au registre des immobilisations, se refuse.
--
-- CE QU'ELLE NE FAIT PAS (conception 64, § 8) : les montants des repas par millésime ne vivent PAS en base (un seul endroit,
-- `MONTANTS_DES_REPAS`) ; la base vérifie l'arithmétique et garde les montants appliqués. Aucun moteur ne lit encore la part :
-- la 2035, la CA3, l'estimation, les écritures et le FEC attendent le branchement, derrière son drapeau. Aucune branche client :
-- le client lit ses pièces (`pieces_select`), donc ces colonnes ; elles ne portent ni texte ni nom.

do $garde$
declare
  v_f text;
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.pieces'::regclass and a.attname = 'part_personnelle_raison'
               and not a.attisdropped) then
    raise exception 'La migration part_personnelle_des_pieces est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.ecritures_brouillon') is null or to_regclass('public.immobilisations') is null
     or (select format_type(a.atttypid, a.atttypmod) from pg_attribute a
          where a.attrelid = 'public.pieces'::regclass and a.attname = 'montant_ttc' and not a.attisdropped) is distinct from 'numeric(12,2)'
     or exists (select 1 from (values ('date_piece'), ('type_piece'), ('dossier_id')) c(n)
                where not exists (select 1 from pg_attribute a where a.attrelid = 'public.pieces'::regclass
                                    and a.attname = c.n and not a.attisdropped))
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.immobilisations'::regclass
                      and a.attname = 'piece_id' and not a.attisdropped) then
    raise exception 'part_personnelle_des_pieces : une table ou une colonne dont elle dépend manque, ou le TTC d''une pièce n''est plus en numeric(12,2) : relire la base.';
  end if;
  -- Les fonctions qu'elle appelle ou dont elle suppose le comportement (la garde du figement compare la ligne entière), à
  -- l'empreinte de leur corps (les retours chariot écartés), relevées le 04/12/2026 sur une copie de réplique égale à la
  -- production (294).
  for v_f in select x.f from (values
      ('admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
      ('is_super_admin()', 'a9159138778422a43ba8d8c21240c9bb'),
      ('garder_piece_validee()', 'dd346c293980604655f8bcb8d212614e')) as x(f, empreinte)
    where (select md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) from pg_proc p where p.oid = to_regprocedure('public.' || x.f))
          is distinct from x.empreinte
  loop
    raise exception 'La fonction % n''est plus celle que cette migration suppose : relire la migration contre la base avant de l''appliquer.', v_f;
  end loop;
end
$garde$;

-- ══ 1. Les colonnes et leur contrainte ══
alter table public.pieces
  add column part_personnelle_raison text,
  add column part_personnelle_centimes bigint,
  add column repas_nombre integer,
  add column repas_valeur_domicile_centimes integer,
  add column repas_limite_centimes integer,
  add column usage_pro_numerateur integer,
  add column usage_pro_denominateur integer,
  add column part_personnelle_posee_par uuid,
  add column part_personnelle_posee_le timestamptz;

-- Chaque branche rend vrai ou faux, jamais nul (une contrainte nulle passe) : `coalesce(…, false)`.
alter table public.pieces add constraint pieces_part_personnelle check (
  case part_personnelle_raison
    when 'repas' then coalesce(
      type_piece in ('achat', 'note_frais') and montant_ttc > 0
      and repas_nombre between 1 and 1000
      and repas_valeur_domicile_centimes > 0 and repas_limite_centimes > repas_valeur_domicile_centimes
      and repas_limite_centimes <= 100000
      and usage_pro_numerateur is null and usage_pro_denominateur is null
      and part_personnelle_posee_par is not null and part_personnelle_posee_le is not null
      and part_personnelle_centimes = round(montant_ttc * 100)::bigint - greatest(0::bigint,
            least(round(montant_ttc * 100)::bigint, repas_nombre::bigint * repas_limite_centimes)
            - repas_nombre::bigint * repas_valeur_domicile_centimes), false)
    when 'usage_mixte' then coalesce(
      type_piece in ('achat', 'note_frais') and montant_ttc <> 0
      and usage_pro_numerateur >= 1 and usage_pro_denominateur > usage_pro_numerateur and usage_pro_denominateur <= 10000
      and repas_nombre is null and repas_valeur_domicile_centimes is null and repas_limite_centimes is null
      and part_personnelle_posee_par is not null and part_personnelle_posee_le is not null
      and part_personnelle_centimes = round(montant_ttc * 100)::bigint - sign(montant_ttc)::bigint * (
            (abs(round(montant_ttc * 100)::bigint) * usage_pro_numerateur) / usage_pro_denominateur
            + case when 2 * ((abs(round(montant_ttc * 100)::bigint) * usage_pro_numerateur) % usage_pro_denominateur)
                        > usage_pro_denominateur then 1 else 0 end), false)
    else part_personnelle_raison is null and part_personnelle_centimes is null and repas_nombre is null
      and repas_valeur_domicile_centimes is null and repas_limite_centimes is null and usage_pro_numerateur is null
      and usage_pro_denominateur is null and part_personnelle_posee_par is null and part_personnelle_posee_le is null
  end);

comment on column public.pieces.part_personnelle_raison is
  'Conception 64 : pourquoi une part de la dépense ne se déduit pas — repas (BOI-BNC-BASE-40-60-60, § 120 à § 170) ou usage_mixte (BOI-BNC-BASE-40-10, § 240). Nulle : la pièce entière compte, comme hier.';
comment on column public.pieces.part_personnelle_centimes is
  'La part personnelle, en centimes TTC, signée comme la pièce : un prélèvement de l''exploitant, hors de la 2035. Recalculée par la contrainte pieces_part_personnelle de la trace et du TTC.';
comment on column public.pieces.repas_valeur_domicile_centimes is
  'La valeur du repas pris au domicile APPLIQUÉE (centimes TTC, l''année du repas) : la trace du calcul ; les montants par millésime vivent dans src/lib/partNonDeductible.ts seul.';
comment on column public.pieces.repas_limite_centimes is
  'La limite du repas normal APPLIQUÉE (centimes TTC, l''année du repas) : la trace du calcul.';
comment on column public.pieces.usage_pro_numerateur is
  'La part professionnelle d''une dépense mixte, en fraction exacte (70/100, 173/441) : la part déductible au centime le plus proche, un demi-centime laissé à la part personnelle.';

-- ══ 2. La garde ══
create function public.garder_part_personnelle() returns trigger
language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    if new.part_personnelle_raison is null and new.part_personnelle_centimes is null and new.repas_nombre is null
       and new.repas_valeur_domicile_centimes is null and new.repas_limite_centimes is null and new.usage_pro_numerateur is null
       and new.usage_pro_denominateur is null and new.part_personnelle_posee_par is null and new.part_personnelle_posee_le is null then
      return new;
    end if;
    -- Une pièce ne naît avec sa part que réinsérée par la restauration d'une sauvegarde : le super-administrateur ; la
    -- contrainte juge alors la part.
    if public.is_super_admin() then
      return new;
    end if;
    raise exception 'La part personnelle d''une pièce ne se pose que par l''application, après son dépôt.' using errcode = '42501';
  end if;
  if (new.part_personnelle_raison, new.part_personnelle_centimes, new.repas_nombre, new.repas_valeur_domicile_centimes,
      new.repas_limite_centimes, new.usage_pro_numerateur, new.usage_pro_denominateur, new.part_personnelle_posee_par,
      new.part_personnelle_posee_le)
     is distinct from
     (old.part_personnelle_raison, old.part_personnelle_centimes, old.repas_nombre, old.repas_valeur_domicile_centimes,
      old.repas_limite_centimes, old.usage_pro_numerateur, old.usage_pro_denominateur, old.part_personnelle_posee_par,
      old.part_personnelle_posee_le) then
    -- Les fonctions annoncent la pièce qu'elles écrivent ; toute autre écriture de la part est refusée.
    if coalesce(current_setting('jd.part_personnelle', true), '') is distinct from old.id::text then
      raise exception 'La part personnelle d''une pièce ne se pose, ne change et ne se retire que par l''application.' using errcode = '42501';
    end if;
    return new;
  end if;
  -- La part reste : ce dont elle se calcule ne change pas sous elle (la contrainte le refuserait, sans ces mots).
  if old.part_personnelle_raison is not null
     and (new.montant_ttc is distinct from old.montant_ttc or new.type_piece is distinct from old.type_piece
          or (old.part_personnelle_raison = 'repas' and new.date_piece is distinct from old.date_piece)) then
    raise exception 'Cette pièce porte une part personnelle : retirez-la avant de changer son montant, son type ou la date d''un repas, puis posez-la de nouveau.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger pieces_part_personnelle before insert or update on public.pieces
  for each row execute function public.garder_part_personnelle();
revoke execute on function public.garder_part_personnelle() from public, anon, authenticated;
comment on function public.garder_part_personnelle() is
  'Conception 64 : la part personnelle d''une pièce ne s''écrit que par poser_part_des_repas, poser_part_d_usage_mixte et retirer_part_personnelle (ou la restauration, au super-administrateur) ; ce dont elle se calcule ne change pas sous elle.';

-- ══ 3. Les fonctions ══
-- Ce que les trois fonctions jugent d'abord, dans cet ordre : la pièce est d'un dossier que l'appelant suit ; aucune écriture
-- validée ne la cite (la règle de `garder_piece_validee`, à ses mots) ; elle n'est pas au registre des immobilisations (un bien
-- ne compte pas en charge : sa part se réglerait sur lui).
create function public.poser_part_des_repas(p_piece_id uuid, p_nombre integer, p_millesime integer,
  p_valeur_domicile_centimes integer, p_limite_centimes integer, p_part_centimes bigint) returns void
language plpgsql set search_path = public as $$
declare
  v_piece record;
  v_annee integer;
  v_ttc bigint;
  v_part bigint;
  v_lignes integer;
begin
  select p.id, p.dossier_id, p.type_piece, p.montant_ttc, p.date_piece into v_piece from public.pieces p where p.id = p_piece_id;
  if not found or not public.admin_du_dossier(v_piece.dossier_id) then
    raise exception 'Cette pièce n''est pas d''un dossier que vous suivez.' using errcode = '42501';
  end if;
  select min(extract(year from e.date))::integer into v_annee from public.ecritures_brouillon e
   where e.statut = 'validee'
     and (e.piece_id = p_piece_id or e.immobilisation_id in (select i.id from public.immobilisations i where i.piece_id = p_piece_id));
  if v_annee is not null then
    raise exception 'Cette pièce porte une écriture validée de l''exercice % : sa part personnelle ne change plus.', v_annee
      using errcode = '23514';
  end if;
  if exists (select 1 from public.immobilisations i where i.piece_id = p_piece_id) then
    raise exception 'Cette pièce est au registre des immobilisations : elle ne compte pas en charge, aucune part personnelle ne s''y pose.'
      using errcode = '23514';
  end if;
  if v_piece.type_piece not in ('achat', 'note_frais') then
    raise exception 'Une part personnelle ne se pose que sur une dépense : un achat ou une note de frais.' using errcode = '23514';
  end if;
  v_ttc := round(v_piece.montant_ttc * 100)::bigint;
  if v_ttc is null or v_ttc <= 0 then
    raise exception 'Une note de repas a un montant TTC positif : un avoir ne porte pas de part de repas.' using errcode = '23514';
  end if;
  if p_nombre is null or p_nombre < 1 or p_nombre > 1000 then
    raise exception 'Le nombre de repas de la note va de 1 à 1000.' using errcode = '23514';
  end if;
  if v_piece.date_piece is null or p_millesime is distinct from extract(year from v_piece.date_piece)::integer then
    raise exception 'Les montants des repas sont ceux de l''année du repas, la date de la pièce (%) : relisez la date ou l''année.',
      coalesce(to_char(v_piece.date_piece, 'DD/MM/YYYY'), 'sans date') using errcode = '23514';
  end if;
  if p_valeur_domicile_centimes is null or p_limite_centimes is null or p_valeur_domicile_centimes <= 0
     or p_limite_centimes <= p_valeur_domicile_centimes or p_limite_centimes > 100000 then
    raise exception 'Les montants des repas se donnent en centimes : une valeur du domicile positive, une limite plus haute, d''au plus 1 000 €.'
      using errcode = '23514';
  end if;
  -- Le déductible : la dépense, au plus la limite, moins la valeur du domicile, jamais moins que rien (§ 170) ; la part est le
  -- reste. Le calcul de `partDesRepas`, en entiers.
  v_part := v_ttc - greatest(0::bigint, least(v_ttc, p_nombre::bigint * p_limite_centimes) - p_nombre::bigint * p_valeur_domicile_centimes);
  if p_part_centimes is distinct from v_part then
    raise exception 'La part composée par l''application (% centimes) n''est pas celle que la base calcule (% centimes) : relisez la pièce.',
      coalesce(p_part_centimes::text, 'aucune'), v_part using errcode = '23514';
  end if;
  perform set_config('jd.part_personnelle', p_piece_id::text, true);
  update public.pieces
     set part_personnelle_raison = 'repas', part_personnelle_centimes = v_part, repas_nombre = p_nombre,
         repas_valeur_domicile_centimes = p_valeur_domicile_centimes, repas_limite_centimes = p_limite_centimes,
         usage_pro_numerateur = null, usage_pro_denominateur = null,
         part_personnelle_posee_par = auth.uid(), part_personnelle_posee_le = now()
   where id = p_piece_id;
  get diagnostics v_lignes = row_count;
  perform set_config('jd.part_personnelle', '', true);
  if v_lignes <> 1 then
    raise exception 'Cette pièce n''est pas d''un dossier que vous suivez.' using errcode = '42501';
  end if;
end;
$$;

create function public.poser_part_d_usage_mixte(p_piece_id uuid, p_numerateur integer, p_denominateur integer,
  p_part_centimes bigint) returns void
language plpgsql set search_path = public as $$
declare
  v_piece record;
  v_annee integer;
  v_ttc bigint;
  v_produit bigint;
  v_part bigint;
  v_lignes integer;
begin
  select p.id, p.dossier_id, p.type_piece, p.montant_ttc into v_piece from public.pieces p where p.id = p_piece_id;
  if not found or not public.admin_du_dossier(v_piece.dossier_id) then
    raise exception 'Cette pièce n''est pas d''un dossier que vous suivez.' using errcode = '42501';
  end if;
  select min(extract(year from e.date))::integer into v_annee from public.ecritures_brouillon e
   where e.statut = 'validee'
     and (e.piece_id = p_piece_id or e.immobilisation_id in (select i.id from public.immobilisations i where i.piece_id = p_piece_id));
  if v_annee is not null then
    raise exception 'Cette pièce porte une écriture validée de l''exercice % : sa part personnelle ne change plus.', v_annee
      using errcode = '23514';
  end if;
  if exists (select 1 from public.immobilisations i where i.piece_id = p_piece_id) then
    raise exception 'Cette pièce est au registre des immobilisations : elle ne compte pas en charge, aucune part personnelle ne s''y pose.'
      using errcode = '23514';
  end if;
  if v_piece.type_piece not in ('achat', 'note_frais') then
    raise exception 'Une part personnelle ne se pose que sur une dépense : un achat ou une note de frais.' using errcode = '23514';
  end if;
  v_ttc := round(v_piece.montant_ttc * 100)::bigint;
  if v_ttc is null or v_ttc = 0 then
    raise exception 'Une pièce de zéro euro n''a rien à partager.' using errcode = '23514';
  end if;
  if p_numerateur is null or p_denominateur is null or p_denominateur < 2 or p_denominateur > 10000
     or p_numerateur < 1 or p_numerateur >= p_denominateur then
    raise exception 'La part professionnelle est une fraction strictement entre 0 et 1, d''un dénominateur d''au plus 10000.'
      using errcode = '23514';
  end if;
  -- La part professionnelle au centime le plus proche, la moitié laissée à la part personnelle ; le signe suit la pièce. Le
  -- calcul de `partAuCentime`, en entiers.
  v_produit := abs(v_ttc) * p_numerateur;
  v_part := v_ttc - sign(v_ttc) * (v_produit / p_denominateur
                                   + case when 2 * (v_produit % p_denominateur) > p_denominateur then 1 else 0 end);
  if p_part_centimes is distinct from v_part then
    raise exception 'La part composée par l''application (% centimes) n''est pas celle que la base calcule (% centimes) : relisez la pièce.',
      coalesce(p_part_centimes::text, 'aucune'), v_part using errcode = '23514';
  end if;
  perform set_config('jd.part_personnelle', p_piece_id::text, true);
  update public.pieces
     set part_personnelle_raison = 'usage_mixte', part_personnelle_centimes = v_part, repas_nombre = null,
         repas_valeur_domicile_centimes = null, repas_limite_centimes = null,
         usage_pro_numerateur = p_numerateur, usage_pro_denominateur = p_denominateur,
         part_personnelle_posee_par = auth.uid(), part_personnelle_posee_le = now()
   where id = p_piece_id;
  get diagnostics v_lignes = row_count;
  perform set_config('jd.part_personnelle', '', true);
  if v_lignes <> 1 then
    raise exception 'Cette pièce n''est pas d''un dossier que vous suivez.' using errcode = '42501';
  end if;
end;
$$;

create function public.retirer_part_personnelle(p_piece_id uuid) returns void
language plpgsql set search_path = public as $$
declare
  v_piece record;
  v_annee integer;
  v_lignes integer;
begin
  select p.id, p.dossier_id, p.part_personnelle_raison into v_piece from public.pieces p where p.id = p_piece_id;
  if not found or not public.admin_du_dossier(v_piece.dossier_id) then
    raise exception 'Cette pièce n''est pas d''un dossier que vous suivez.' using errcode = '42501';
  end if;
  select min(extract(year from e.date))::integer into v_annee from public.ecritures_brouillon e
   where e.statut = 'validee'
     and (e.piece_id = p_piece_id or e.immobilisation_id in (select i.id from public.immobilisations i where i.piece_id = p_piece_id));
  if v_annee is not null then
    raise exception 'Cette pièce porte une écriture validée de l''exercice % : sa part personnelle ne change plus.', v_annee
      using errcode = '23514';
  end if;
  if v_piece.part_personnelle_raison is null then
    raise exception 'Cette pièce ne porte aucune part personnelle à retirer.' using errcode = '23514';
  end if;
  perform set_config('jd.part_personnelle', p_piece_id::text, true);
  update public.pieces
     set part_personnelle_raison = null, part_personnelle_centimes = null, repas_nombre = null,
         repas_valeur_domicile_centimes = null, repas_limite_centimes = null, usage_pro_numerateur = null,
         usage_pro_denominateur = null, part_personnelle_posee_par = null, part_personnelle_posee_le = null
   where id = p_piece_id;
  get diagnostics v_lignes = row_count;
  perform set_config('jd.part_personnelle', '', true);
  if v_lignes <> 1 then
    raise exception 'Cette pièce n''est pas d''un dossier que vous suivez.' using errcode = '42501';
  end if;
end;
$$;

revoke execute on function public.poser_part_des_repas(uuid, integer, integer, integer, integer, bigint) from public, anon;
revoke execute on function public.poser_part_d_usage_mixte(uuid, integer, integer, bigint) from public, anon;
revoke execute on function public.retirer_part_personnelle(uuid) from public, anon;
grant execute on function public.poser_part_des_repas(uuid, integer, integer, integer, integer, bigint) to authenticated;
grant execute on function public.poser_part_d_usage_mixte(uuid, integer, integer, bigint) to authenticated;
grant execute on function public.retirer_part_personnelle(uuid) to authenticated;
comment on function public.poser_part_des_repas(uuid, integer, integer, integer, integer, bigint) is
  'Conception 64 : pose la part personnelle d''une note de repas (BOI-BNC-BASE-40-60-60, § 170), la part composée par l''application vérifiée en entiers ; l''année des montants est celle du repas.';
comment on function public.poser_part_d_usage_mixte(uuid, integer, integer, bigint) is
  'Conception 64 : pose la part personnelle d''une dépense mixte (BOI-BNC-BASE-40-10, § 240) d''après sa fraction professionnelle exacte, vérifiée en entiers.';
comment on function public.retirer_part_personnelle(uuid) is
  'Conception 64 : retire la part personnelle d''une pièce qu''aucune écriture validée ne cite.';

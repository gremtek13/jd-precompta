-- RETOUR DE 20261224140000_acquisition_avant_les_parts_des_biens (conception 71, MIXTE5-Q1 (A), la préparée 73) — À COLLER (il
-- retire une fonction et son déclencheur), et seulement sur l'accord du cabinet. Il retire la garde de la date d'acquisition (le
-- déclencheur `immobilisations_tient_l_acquisition_avant_ses_parts` sur `immobilisations`, sa fonction) et rend la garde des parts
-- de la 65 à son corps d'avant (94f65129…, sans la relecture de la date sous le verrou du bien) ; son déclencheur, ses droits et son
-- commentaire n'ont pas changé. Aucune ligne ne se perd. Ce qu'il rend : la base de la 65 seule, où la date d'acquisition d'un bien
-- peut passer après une de ses parts. Il se joue AVANT le retour de la 65, qui se refuse tant que celle-ci est en base ; sa garde se
-- refuse si une migration d'après a repris l'une des deux gardes (leurs corps, ceux que la 73 pose). Le drapeau
-- `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` levé, l'écran dirait encore le refus avant le clic : sans conséquence (le refus d'un geste
-- que la base accepterait), à baisser avec le retour de la 65. Le retrait du déclencheur prend `immobilisations` en ACCESS EXCLUSIVE
-- (mesuré sur une copie, relecture adverse du 24/12/2026) : toute lecture du registre (l'onglet, Clôture, la 2035) attendrait
-- derrière lui. Sa garde pose d'abord un délai d'attente de trois secondes par verrou (`lock_timeout`, la règle des n° 58 et 60) :
-- sous un verrou qu'on ne lui cède pas, il échoue entier et se recolle à un moment calme.

do $garde$
begin
  perform set_config('lock_timeout', '3s', true);
  if to_regprocedure('public.garder_acquisition_avant_les_parts_des_biens()') is null then
    raise exception 'retour_acquisition_avant_les_parts_des_biens : la migration acquisition_avant_les_parts_des_biens n''est pas en base.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = 'public.garder_acquisition_avant_les_parts_des_biens()'::regprocedure)
       is distinct from 'f08d1ac2fbbfe4eb8b88d38aa2ab0172'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.garder_parts_professionnelles_des_biens()'))
       is distinct from '4c7163c1166f21ba92324c5fd3f8d3e8' then
    raise exception 'retour_acquisition_avant_les_parts_des_biens : une des deux gardes n''est plus celle que la migration a posée (une migration d''après l''a reprise) : jouer d''abord son retour.';
  end if;
end
$garde$;

drop trigger immobilisations_tient_l_acquisition_avant_ses_parts on public.immobilisations;
drop function public.garder_acquisition_avant_les_parts_des_biens();
create or replace function public.garder_parts_professionnelles_des_biens() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_frontiere date;
  v_bien record;
  v_sortie date;
begin
  if tg_op <> 'INSERT' then
    -- La suppression du dossier emporte tout (la cascade) : rien à juger.
    if not exists (select 1 from public.dossiers where id = old.dossier_id) then
      return public.retour_declencheur(tg_op, old, new);
    end if;
    perform pg_advisory_xact_lock_shared(public.cle_validation(old.dossier_id));
    v_frontiere := public.frontiere_validation(old.dossier_id);
    if v_frontiere is not null and old.annee <= extract(year from v_frontiere) then
      if tg_op = 'DELETE' then
        raise exception '% : la part professionnelle de ce bien pour cette année ne se retire plus.',
          public.exercice_fige(old.dossier_id, old.annee) using errcode = '23514';
      end if;
      raise exception '% : la part professionnelle de ce bien pour cette année ne change plus.',
        public.exercice_fige(old.dossier_id, old.annee) using errcode = '23514';
    end if;
    if tg_op = 'DELETE' then
      return old;
    end if;
    if new.dossier_id is distinct from old.dossier_id or new.immobilisation_id is distinct from old.immobilisation_id then
      raise exception 'Une part ne change ni de dossier ni de bien : retirez-la, puis saisissez celle de l''autre bien.' using errcode = '23514';
    end if;
  end if;
  perform pg_advisory_xact_lock_shared(public.cle_validation(new.dossier_id));
  v_frontiere := public.frontiere_validation(new.dossier_id);
  if v_frontiere is not null and new.annee <= extract(year from v_frontiere) then
    raise exception '% : la part professionnelle d''un bien ne s''y pose plus.',
      public.exercice_fige(new.dossier_id, new.annee) using errcode = '23514';
  end if;
  select i.dossier_id, i.date_acquisition into v_bien from public.immobilisations i where i.id = new.immobilisation_id;
  if not found or v_bien.dossier_id is distinct from new.dossier_id then
    raise exception 'Ce bien n''est pas au registre de ce dossier.' using errcode = '23514';
  end if;
  if new.annee < extract(year from v_bien.date_acquisition) then
    raise exception 'L''année précède l''acquisition du bien.' using errcode = '23514';
  end if;
  -- Le verrou du bien, EXCLUSIF, que les gardes inverses sur `vehicules_au_reel` et `sorties_d_immobilisations` prennent aussi avant
  -- de lire cette table-ci : une part et une ligne aux frais réels, ou une part et une sortie, posées en même temps pour le même bien
  -- ne passent pas toutes deux — la seconde attend la fin de la première, et sa requête, celle d'une fonction volatile en lecture
  -- validée, voit ce que la première a validé. Une clé à deux entiers : un espace à part de celui des clés `bigint` de la validation
  -- (`cle_validation`) ; son nom, d'avant la seconde garde inverse, n'est qu'un espace de clés.
  perform pg_advisory_xact_lock(hashtext('parts_des_biens_et_vehicules_au_reel'), hashtext(new.immobilisation_id::text));
  if exists (select 1 from public.vehicules_au_reel v where v.immobilisation_id = new.immobilisation_id) then
    raise exception 'Ce bien est suivi aux frais réels comme véhicule, où sa part professionnelle se dit année par année : elle ne se dit pas ici.' using errcode = '23514';
  end if;
  -- MIXTE3-Q2 (A), tranchée le 21/12/2026 : une année qui suit l'année de la sortie du bien n'a pas de dotation (R5), sa part ne se
  -- dit pas ; l'année même de la sortie garde la sienne (sa dotation court jusqu'à la veille, et la sortie compte ses déduits à elle).
  -- Une sortie par bien (`sorties_d_immobilisations_un_bien`).
  select s.date_sortie into v_sortie from public.sorties_d_immobilisations s where s.immobilisation_id = new.immobilisation_id;
  if v_sortie is not null and new.annee > extract(year from v_sortie) then
    raise exception 'Le bien est sorti du registre le % : une année qui suit sa sortie n''a aucune dotation, sa part ne se dit pas.',
      to_char(v_sortie, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  -- MEDS2-Q4 (B) : l'auteur, la création et la dernière modification sont tenus par la base pour tout auteur ; seule l'insertion
  -- du super-administrateur (la restauration) redonne ceux qu'elle a lus. Une modification ne déplace ni l'auteur ni la création.
  if tg_op = 'UPDATE' then
    new.cree_par := old.cree_par;
    new.cree_le := old.cree_le;
    new.modifiee_le := now();
  elsif not public.is_super_admin() then
    new.cree_par := auth.uid();
    new.cree_le := now();
    new.modifiee_le := now();
  end if;
  return new;
end;
$$;

-- LA DATE D'ACQUISITION D'UN BIEN NE PASSE PAS APRÈS SES PARTS PROFESSIONNELLES, EN BASE (conception 71 ; MIXTE5-Q1 (A), tranchée
-- le 24/12/2026 : « une migration à part après la 65 ») — la préparée 73, PRÉPARÉE le 24/12/2026, PAS APPLIQUÉE. Elle vient APRÈS
-- la 65 (`part_professionnelle_des_biens`), dont elle lit la table et reprend la garde : seule, sa garde de tête se refuse en le
-- disant. Son retour : supabase/preparees/retour/20261224140100_retour_acquisition_avant_les_parts_des_biens.sql (le retour de la 65
-- se refuse tant qu'elle est en base). Son essai : supabase/essais/acquisitionAvantLesPartsDesBiens.sql (une réplique, une
-- transaction), puis partProfessionnelleDesBiens.sql, inchangé, cumulReprisDesBiens.sql et rls.sql. Le drapeau :
-- `PART_PROFESSIONNELLE_DES_BIENS_PREVUE` (src/lib/partProfessionnelleDesBiens.ts), baissé — celui de la 65 : les deux s'appliquent
-- la 65 d'abord, celle-ci ensuite, avant qu'il se lève ; l'écran dit déjà le refus avant le clic, derrière lui
-- (src/lib/acquisitionAvantLesPartsDesBiens.ts).
--
-- LE DÉFAUT. La 65 refuse la part d'une année d'avant l'acquisition du bien, à sa pose comme à sa mise à jour ; rien ne retenait
-- ensuite la date d'acquisition portée APRÈS une part : un ordinateur acquis le 01/06/2024, sa part de 2024 dite, puis sa date
-- changée au 01/02/2025 — la part de 2024 restait, d'une année où le bien n'était pas acquis. Une ligne que la garde de la 65 refuse
-- de poser, dont l'année ne porte aucune dotation, et que la section du registre ne montre plus (elle ne liste un bien qu'à partir
-- de son année d'acquisition), donc ne laisse plus retirer. La mise en service n'est pas jugée : la 65 ne la lit pas (une part
-- d'une année d'avant la mise en service porte une dotation nulle, et la 2035 n'en déduit rien).
--
-- CE QU'ELLE POSE, ET RIEN D'AUTRE :
--   1. `immobilisations_tient_l_acquisition_avant_ses_parts` (BEFORE UPDATE OF date_acquisition, sur la seule ligne dont la date
--      change) : une date d'acquisition dont l'année suit une année où le bien porte une part se refuse (23514), la première année
--      en cause nommée ; l'année même de la date nouvelle garde sa part. Pour tout auteur, le super-administrateur et le
--      propriétaire hors de la RLS compris : la restauration n'insère que des lignes, la cascade d'un dossier n'en met aucune à jour —
--      ni l'une ni l'autre n'est jugée, rien à excepter. Une fonction `security definer`, qu'aucun rôle de l'API n'exécute. Un bien
--      sorti du registre ne se juge pas ici : sa date ne change plus, pour tout auteur, et `garder_bien_sorti`, qui tire après,
--      le dit avec le remède qui vaut (retirer d'abord la sortie) — retirer ses parts ne lèverait pas ce refus (relecture adverse du
--      24/12/2026 : avant, cette garde parlait la première, d'un remède sans effet).
--   2. La garde des parts de la 65 (`garder_parts_professionnelles_des_biens`), reprise à un ajout près : la date d'acquisition
--      RELUE sous le verrou du bien. Elle la lisait avant de le prendre : une part posée pendant que la date changeait passait sur la
--      date d'hier (la date validée pendant que la part attendait le verrou). Son déclencheur, ses droits et son commentaire restent
--      ceux de la 65.
--   LE VERROU : celui de la 65, exclusif, par bien (`pg_advisory_xact_lock(hashtext('parts_des_biens_et_vehicules_au_reel'),
--   hashtext(<le bien>))`), que les deux gardes prennent avant de lire l'autre côté : posés en même temps, la seconde attend la fin
--   de la première, et sa requête, celle d'une fonction volatile en lecture validée, voit ce que la première a validé.
-- Ni table, ni colonne, ni policy, ni droit ouvert : `immobilisations` est une des tables de la porte d'accès (GARDES-Q1), aucune
-- restrictive à poser. Le nom range le déclencheur après la porte, les gardes de la validation, du cumul repris et
-- `immobilisations_sortie_figee_par_la_validation`, avant celles des citations, de la pièce sans part et de la sortie, et
-- `immobilisations_vers_un_autre_dossier`, qui reste la dernière.
--
-- UN INTERBLOCAGE, ÉTABLI À DEUX SESSIONS (relecture adverse du 24/12/2026), qu'aucun chemin de l'application n'ouvre : le
-- changement de date tient la ligne du bien AVANT de demander le verrou du bien. Une transaction qui tient ce verrou (une part, un
-- véhicule au réel ou une sortie écrits) puis met à jour le même bien, ou la pose d'une part pendant un changement de date qui nomme
-- aussi `piece_id` (la ligne prise FOR UPDATE : une clé unique), se croisent ; PostgreSQL annule l'une des deux au bout d'une
-- seconde (40P01), rien d'écrit. L'écran n'envoie que des requêtes d'une instruction, sans `piece_id` ; la restauration n'insère
-- que ; aucune fonction SQL ni Edge Function n'écrit le registre ou ces trois tables.
--
-- Aucune instruction de retrait ni de vidage, aucune barre oblique inverse : par l'outil. Une fonction remplacée, la garde des
-- parts de la 65, à l'empreinte de son corps vérifiée en tête. La garde de tête pose d'abord un délai d'attente de trois secondes par
-- verrou (`lock_timeout`, la règle des n° 58 et 60) : la pose du déclencheur prend `immobilisations` en SHARE ROW EXCLUSIVE (mesuré
-- sur une copie), qui fait attendre toute écriture du registre derrière elle ; sous un verrou qu'on ne lui cède pas, elle échoue
-- entière, rien n'est posé, et se rejoue à un moment calme.

do $garde$
declare
  v_f text;
begin
  perform set_config('lock_timeout', '3s', true);
  if to_regprocedure('public.garder_acquisition_avant_les_parts_des_biens()') is not null then
    raise exception 'La migration acquisition_avant_les_parts_des_biens est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.parts_professionnelles_des_biens') is null
     or to_regprocedure('public.garder_parts_professionnelles_des_biens()') is null then
    raise exception 'acquisition_avant_les_parts_des_biens : la migration part_professionnelle_des_biens (la préparée 65) n''est pas en base : l''appliquer d''abord, puis celle-ci.';
  end if;
  if exists (select 1 from (values ('immobilisations', 'id'), ('immobilisations', 'dossier_id'), ('immobilisations', 'date_acquisition'),
                                   ('parts_professionnelles_des_biens', 'immobilisation_id'), ('parts_professionnelles_des_biens', 'annee'),
                                   ('sorties_d_immobilisations', 'immobilisation_id')) c(t, n)
              where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass('public.' || c.t)
                                  and a.attname = c.n and not a.attisdropped)) then
    raise exception 'acquisition_avant_les_parts_des_biens : une colonne dont elle dépend manque (le registre, ses sorties, les parts professionnelles des biens) : relire la base.';
  end if;
  -- `immobilisations` est une des tables de la porte d'accès (GARDES-Q1) : sa porte précède la garde posée ici.
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.immobilisations'::regclass and t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal) then
    raise exception 'acquisition_avant_les_parts_des_biens : la porte d''accès d''immobilisations manque : relire la base.';
  end if;
  -- `parts_professionnelles_des_biens` : la 65 y pose la porte en clair, devant la garde des parts que la section 2 reprend.
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.parts_professionnelles_des_biens'::regclass and t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal) then
    raise exception 'acquisition_avant_les_parts_des_biens : la porte d''accès des parts professionnelles des biens manque : relire la base.';
  end if;
  -- La garde des parts de la 65, que la section 2 reprend, au corps que la 65 pose (sa garde de fin) ; les fonctions que ce corps
  -- appelle et la porte, aux empreintes que la 65 vérifie, relevées de nouveau le 24/12/2026 sur une copie de réplique à 334.
  for v_f in select x.f from (values
      ('garder_parts_professionnelles_des_biens()', '94f651290bee1cb429961e23c7a4d3c6'),
      ('cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
      ('frontiere_validation(uuid)', '24a04846471ec5e8cdbae6f3b9f4a2e8'),
      ('exercice_fige(uuid, integer)', 'b70cbdd4a870f5e17e8e4c6851506bdc'),
      ('retour_declencheur(text, anyelement, anyelement)', 'bc80cac6efe46d15f86d1820eb56c47e'),
      ('is_super_admin()', 'a9159138778422a43ba8d8c21240c9bb'),
      ('acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8')) as x(f, empreinte)
    where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || x.f))
          is distinct from x.empreinte
  loop
    raise exception 'La fonction % n''est plus celle que cette migration suppose : relire la migration contre la base avant de l''appliquer.', v_f;
  end loop;
  -- Le déclencheur de la garde des parts, tel que la 65 le pose : la reprise de son corps le garde tel quel.
  if (select string_agg(pg_get_triggerdef(t.oid) || ' ' || t.tgenabled::text, ' ; ') from pg_trigger t
       where t.tgfoid = 'public.garder_parts_professionnelles_des_biens()'::regprocedure and not t.tgisinternal)
     is distinct from 'CREATE TRIGGER parts_professionnelles_des_biens_garde BEFORE INSERT OR DELETE OR UPDATE ON public.parts_professionnelles_des_biens FOR EACH ROW EXECUTE FUNCTION garder_parts_professionnelles_des_biens() O' then
    raise exception 'acquisition_avant_les_parts_des_biens : le déclencheur de la garde des parts n''est pas celui que la 65 pose : relire la base.';
  end if;
end
$garde$;

-- ══ 1. La garde de la date d'acquisition, sur le registre ══
-- Elle tire sur la seule ligne dont la date d'acquisition change (le WHEN) : un libellé, une valeur, une durée, une nature ou une
-- mise en service changés ne la réveillent pas, une date redite à l'identique non plus. Elle juge la date nouvelle contre les
-- parts du bien, la règle de la 65 prise de l'autre côté (`new.annee < extract(year from date_acquisition)` refuse une pose) : la
-- plus ancienne année en cause se nomme.
create function public.garder_acquisition_avant_les_parts_des_biens() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_annee integer;
begin
  -- Le verrou exclusif du bien, celui de la garde des parts et de ses deux gardes inverses (la 65), pris AVANT de lire les parts :
  -- une part dite et une date changée en même temps qui se contredisent ne passent pas toutes deux. La part la première, ce
  -- changement l'attend, puis la voit ; ce changement le premier, la part l'attend, puis relit la date sous le même verrou (la
  -- garde des parts, reprise en section 2).
  perform pg_advisory_xact_lock(hashtext('parts_des_biens_et_vehicules_au_reel'), hashtext(old.id::text));
  -- Un bien sorti ne change plus de date, pour tout auteur : `garder_bien_sorti`, qui tire après celle-ci, le refuse avec le remède
  -- qui vaut (retirer d'abord la sortie). Celle-ci se tait alors, sous le même verrou : retirer les parts ne lèverait pas ce refus.
  if exists (select 1 from public.sorties_d_immobilisations s where s.immobilisation_id = old.id) then
    return new;
  end if;
  select min(p.annee) into v_annee from public.parts_professionnelles_des_biens p
   where p.immobilisation_id = old.id and p.annee < extract(year from new.date_acquisition);
  if v_annee is not null then
    raise exception 'Ce bien porte une part professionnelle en %, une année qui précède cette date d''acquisition : retirez les parts des années d''avant l''acquisition avant de changer sa date.',
      v_annee using errcode = '23514';
  end if;
  return new;
end;
$$;
create trigger immobilisations_tient_l_acquisition_avant_ses_parts before update of date_acquisition on public.immobilisations
  for each row when (old.date_acquisition is distinct from new.date_acquisition)
  execute function public.garder_acquisition_avant_les_parts_des_biens();
revoke execute on function public.garder_acquisition_avant_les_parts_des_biens() from public, anon, authenticated, service_role;
comment on function public.garder_acquisition_avant_les_parts_des_biens() is
  'Conception 71, MIXTE5-Q1 (A) : la date d''acquisition d''un bien du registre ne passe pas après une année où il porte une part professionnelle (parts_professionnelles_des_biens), la première année en cause nommée, pour tout auteur, sous le verrou du bien que la garde des parts prend aussi.';

-- ══ 2. La garde des parts de la 65, reprise : la date d'acquisition relue sous le verrou du bien ══
-- Son corps est celui de la 65 à un ajout près, après le verrou. `create or replace` garde son déclencheur, ses droits (aucun rôle
-- de l'API ne l'exécute) et son commentaire.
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
  -- MIXTE5-Q1 (A), la préparée 73 : la date d'acquisition RELUE sous ce verrou. Lue plus haut, avant lui, elle pouvait être celle
  -- d'avant un changement de date qui le tenait déjà (la garde de la date d'acquisition, sur `immobilisations`, le prend aussi) :
  -- la part attendait, puis passait sur la date d'hier. Relue ici, par une requête neuve d'une fonction volatile en lecture validée,
  -- elle est celle que ce changement a validée ; les mots du refus, ceux de la lecture d'avant le verrou.
  if new.annee < (select extract(year from i.date_acquisition) from public.immobilisations i where i.id = new.immobilisation_id) then
    raise exception 'L''année précède l''acquisition du bien.' using errcode = '23514';
  end if;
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

-- ══ 3. La garde de fin : ce qui est posé, à l'empreinte de son corps, sous ses droits, à son rang ══
do $fin$
begin
  if exists (select 1 from (values ('public.garder_acquisition_avant_les_parts_des_biens()', 'f08d1ac2fbbfe4eb8b88d38aa2ab0172'),
                                   ('public.garder_parts_professionnelles_des_biens()', '4c7163c1166f21ba92324c5fd3f8d3e8')) x(f, empreinte)
              where not exists (select 1 from pg_proc p where p.oid = x.f::regprocedure and p.prosecdef
                                  and p.proconfig @> array['search_path=public']
                                  and md5(replace(p.prosrc, chr(13), '')) = x.empreinte)
                 or has_function_privilege('anon', x.f, 'execute') or has_function_privilege('authenticated', x.f, 'execute')
                 or has_function_privilege('service_role', x.f, 'execute')) then
    raise exception 'Garde de fin : la garde de la date d''acquisition ou celle des parts n''est pas celle que la migration pose.';
  end if;
  if (select string_agg(pg_get_triggerdef(t.oid) || ' ' || t.tgenabled::text, ' ; ') from pg_trigger t
       where t.tgfoid = 'public.garder_acquisition_avant_les_parts_des_biens()'::regprocedure and not t.tgisinternal)
     is distinct from 'CREATE TRIGGER immobilisations_tient_l_acquisition_avant_ses_parts BEFORE UPDATE OF date_acquisition ON public.immobilisations FOR EACH ROW WHEN ((old.date_acquisition IS DISTINCT FROM new.date_acquisition)) EXECUTE FUNCTION garder_acquisition_avant_les_parts_des_biens() O'
     or (select string_agg(pg_get_triggerdef(t.oid) || ' ' || t.tgenabled::text, ' ; ') from pg_trigger t
          where t.tgfoid = 'public.garder_parts_professionnelles_des_biens()'::regprocedure and not t.tgisinternal)
     is distinct from 'CREATE TRIGGER parts_professionnelles_des_biens_garde BEFORE INSERT OR DELETE OR UPDATE ON public.parts_professionnelles_des_biens FOR EACH ROW EXECUTE FUNCTION garder_parts_professionnelles_des_biens() O' then
    raise exception 'Garde de fin : les déclencheurs des deux gardes ne sont pas ceux que la migration pose ou garde.';
  end if;
  -- Son rang parmi les BEFORE du registre (ils tirent dans l'ordre de leurs noms) : après la porte, qui reste la première, avant
  -- `immobilisations_vers_un_autre_dossier`, qui reste la dernière.
  if (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
       where t.tgrelid = 'public.immobilisations'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
     !~ '^_acces_avant_les_gardes,(.*,)?immobilisations_tient_l_acquisition_avant_ses_parts,(.*,)?immobilisations_vers_un_autre_dossier$' then
    raise exception 'Garde de fin : la garde de la date d''acquisition n''est pas à son rang parmi les déclencheurs du registre.';
  end if;
end
$fin$;

-- UN BIEN SORTI DU REGISTRE NE SE MODIFIE NI NE SE RETIRE PLUS, EN BASE (conception 63, § 8 ; SORTIE9). Migration PRÉPARÉE
-- n° 34, pas appliquée : elle vient APRÈS `sorties_d_immobilisations` (n° 26), dont elle lit la table, et ne dépend ni de la
-- n° 30 ni de la n° 33. Le récit : HISTORIQUE.md, « 05/12/2026 — LA SORTIE D'UNE IMMOBILISATION DEVANT LA VALIDATION, EN BASE
-- (SORTIE8, SORTIE9) » ; son essai : supabase/essais/biensSortisFiges.sql (une réplique seulement) ; son retour :
-- supabase/preparees/retour/20261205030100_retour_biens_sortis_figes.sql. L'écran le dit déjà avant le clic (SORTIE5,
-- `refusDuBienSorti`, src/lib/sortieDImmobilisationVue.ts : ni « Modifier » ni « Retirer » sur un bien sorti).
--
-- LE DÉFAUT. Une sortie se juge sur son bien (sa valeur, ses dates, sa durée, sa nature, son cumul repris : la garde de la
-- n° 26, l'écriture de la n° 30, la 2035) ; rien en base ne retient le bien changé ensuite. `garder_bien_valide` ne fige la ligne
-- d'un bien que s'il porte une écriture validée par `immobilisation_id` ou par sa pièce — l'écriture d'une sortie porte
-- `sortie_id`, seule. Un bien repris sans pièce (IMMO-Q2) sorti dans le premier exercice tenu n'a aucune dotation écrite (celle de
-- l'année est DANS l'écriture de la sortie) : son exercice validé, sa valeur, sa durée ou son cumul repris changeaient encore, et
-- la 2035 recalculée ne disait plus la 2035 validée. Et avant la validation, rien que l'écran ne retenait un bien changé sous
-- sa sortie, ni son retrait.
--
-- LA RÈGLE, en deux déclencheurs à part, pour que le second se retire seul (une question au cabinet, SORTIE5-Q3) :
--   (a) `immobilisations_sortie_figee_par_la_validation` — la règle de la validation (la mission SORTIE9) : un bien dont la
--       sortie est datée d'un exercice validé (au plus tard la frontière) ne change plus en rien (la ligne entière, comme
--       `garder_bien_valide`) et ne se retire plus, pour tout auteur, sous le verrou PARTAGÉ de la validation ;
--   (b) `immobilisations_tient_sa_sortie` — écrite derrière la recommandation (A) de SORTIE5-Q3, sans réponse du cabinet : un
--       bien qui a une sortie, de quelque exercice, ne change ni de valeur, ni de dates (acquisition, mise en service), ni de
--       durée, ni de nature, ni de cumul repris (son montant et sa date), et ne se retire plus ; pour le corriger, on retire
--       d'abord sa sortie (l'écran l'offre tant que son exercice n'est pas validé), puis on la ressaisit. Le libellé et la pièce
--       restent libres en base, l'écran plus strict.
-- Toutes deux laissent passer la cascade d'un dossier qu'on supprime (la forme `dossier` du contrôle 141 de
-- validationExercice.sql) ; aucune ne juge l'insertion (un bien neuf n'a pas de sortie), donc ni la restauration. Une sortie
-- d'un exercice validé ne se défait déjà pas (la garde de la n° 26) : rien ici.
--
-- CE QUI CHANGE, ET RIEN D'AUTRE : deux fonctions `security definer`, qu'aucun rôle de l'API n'exécute, et deux déclencheurs
-- BEFORE sur `immobilisations`, table déjà couverte par la porte d'accès devant les gardes (GARDES-Q1). Ni table, ni colonne,
-- ni policy, ni droit ouvert. Leurs noms les rangent après `_acces_avant_les_gardes` et `immobilisations_figees_par_la_validation`,
-- avant `immobilisations_vers_un_autre_dossier`, qui reste la dernière.
--
-- Aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction remplacée : par l'outil.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_f text;
begin
  if to_regclass('public.sorties_d_immobilisations') is null
     or exists (select 1 from (values ('valeur'), ('date_acquisition'), ('date_mise_en_service'), ('duree_annees'), ('nature_id'),
                                       ('cumul_repris'), ('cumul_repris_au'), ('dossier_id')) c(n)
                where not exists (select 1 from pg_attribute a where a.attrelid = 'public.immobilisations'::regclass
                                    and a.attname = c.n and not a.attisdropped)) then
    raise exception 'La migration biens_sortis_figes suit sorties_d_immobilisations (n° 26) : appliquer celle-ci d''abord.';
  end if;
  if to_regprocedure('public.garder_bien_sorti_valide()') is not null or to_regprocedure('public.garder_bien_sorti()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.immobilisations'::regclass
                 and tgname in ('immobilisations_sortie_figee_par_la_validation', 'immobilisations_tient_sa_sortie')) then
    raise exception 'La migration biens_sortis_figes est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if not exists (select 1 from pg_trigger where tgrelid = 'public.immobilisations'::regclass and tgname = '_acces_avant_les_gardes') then
    raise exception 'biens_sortis_figes : la porte d''accès devant les gardes manque sur immobilisations : relire la base.';
  end if;
  -- Les fonctions qu'elle appelle, et la garde qu'elle complète, à l'empreinte de leur corps (les retours chariot écartés),
  -- relevées le 05/12/2026 sur une copie de réplique égale à la production (295).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
    ('public.frontiere_validation(uuid)', '24a04846471ec5e8cdbae6f3b9f4a2e8'),
    ('public.exercice_fige(uuid, integer)', 'b70cbdd4a870f5e17e8e4c6851506bdc'),
    ('public.retour_declencheur(text, anyelement, anyelement)', 'bc80cac6efe46d15f86d1820eb56c47e'),
    ('public.garder_bien_valide()', '2b46434ab930b9f8d5a504acc983e714')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'biens_sortis_figes : une fonction qu''elle appelle ou complète n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. (a) Un bien sorti dans un exercice validé ne change plus en rien et ne se retire plus ══
create function public.garder_bien_sorti_valide() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_frontiere date;
  v_sortie date;
begin
  -- La suppression du dossier emporte tout (la cascade) : rien à juger.
  if not exists (select 1 from public.dossiers where id = old.dossier_id) then
    return public.retour_declencheur(tg_op, old, new);
  end if;
  perform pg_advisory_xact_lock_shared(public.cle_validation(old.dossier_id));
  v_frontiere := public.frontiere_validation(old.dossier_id);
  if v_frontiere is not null then
    select s.date_sortie into v_sortie from public.sorties_d_immobilisations s
     where s.immobilisation_id = old.id and s.date_sortie <= v_frontiere;
    if v_sortie is not null then
      if tg_op = 'DELETE' then
        raise exception '% : ce bien, sorti du registre le %, ne se retire plus.',
          public.exercice_fige(old.dossier_id, extract(year from v_sortie)::integer), to_char(v_sortie, 'DD/MM/YYYY')
          using errcode = '23514';
      end if;
      if to_jsonb(new) is distinct from to_jsonb(old) then
        raise exception '% : ce bien, sorti du registre le %, ne change plus.',
          public.exercice_fige(old.dossier_id, extract(year from v_sortie)::integer), to_char(v_sortie, 'DD/MM/YYYY')
          using errcode = '23514';
      end if;
    end if;
  end if;
  return public.retour_declencheur(tg_op, old, new);
end;
$$;
revoke all on function public.garder_bien_sorti_valide() from public, anon, authenticated, service_role;
comment on function public.garder_bien_sorti_valide() is
  'Conception 63 (SORTIE9) : un bien dont la sortie du registre est datée d''un exercice validé ne change plus en rien et ne se retire plus, pour tout auteur, la cascade d''un dossier qu''on supprime exceptée.';
create trigger immobilisations_sortie_figee_par_la_validation
  before update or delete on public.immobilisations
  for each row execute function public.garder_bien_sorti_valide();

-- ══ 2. (b) Un bien qui a une sortie garde ce sur quoi elle s'est jugée (SORTIE5-Q3, la recommandation (A)) ══
create function public.garder_bien_sorti() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_sortie date;
begin
  -- La suppression du dossier emporte tout (la cascade) : rien à juger.
  if not exists (select 1 from public.dossiers where id = old.dossier_id) then
    return public.retour_declencheur(tg_op, old, new);
  end if;
  select s.date_sortie into v_sortie from public.sorties_d_immobilisations s where s.immobilisation_id = old.id;
  if v_sortie is null then
    return public.retour_declencheur(tg_op, old, new);
  end if;
  if tg_op = 'DELETE' then
    raise exception 'Ce bien est sorti du registre le % : il ne se retire plus. Pour le retirer, retirer d''abord sa sortie.',
      to_char(v_sortie, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  if (new.valeur, new.date_acquisition, new.date_mise_en_service, new.duree_annees, new.nature_id, new.cumul_repris, new.cumul_repris_au)
     is distinct from (old.valeur, old.date_acquisition, old.date_mise_en_service, old.duree_annees, old.nature_id, old.cumul_repris, old.cumul_repris_au) then
    raise exception 'Ce bien est sorti du registre le % : sa valeur, ses dates, sa durée, sa nature et son cumul repris ne changent plus. Pour le corriger, retirer d''abord sa sortie, puis la ressaisir.',
      to_char(v_sortie, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.garder_bien_sorti() from public, anon, authenticated, service_role;
comment on function public.garder_bien_sorti() is
  'Conception 63 (SORTIE9, SORTIE5-Q3 (A)) : un bien qui a une sortie du registre ne change ni de valeur, ni de dates, ni de durée, ni de nature, ni de cumul repris, et ne se retire plus ; la cascade d''un dossier qu''on supprime exceptée. Pour le corriger : retirer sa sortie, puis la ressaisir.';
create trigger immobilisations_tient_sa_sortie
  before update of valeur, date_acquisition, date_mise_en_service, duree_annees, nature_id, cumul_repris, cumul_repris_au or delete
  on public.immobilisations
  for each row execute function public.garder_bien_sorti();

-- ══ 3. La garde de fin ══
do $fin$
begin
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.immobilisations'::regclass and t.tgname = 'immobilisations_sortie_figee_par_la_validation'
                    and t.tgenabled = 'O' and t.tgfoid = 'public.garder_bien_sorti_valide()'::regprocedure
                    and pg_get_triggerdef(t.oid) = 'CREATE TRIGGER immobilisations_sortie_figee_par_la_validation BEFORE DELETE OR UPDATE ON public.immobilisations FOR EACH ROW EXECUTE FUNCTION garder_bien_sorti_valide()')
     or not exists (select 1 from pg_trigger t
                     where t.tgrelid = 'public.immobilisations'::regclass and t.tgname = 'immobilisations_tient_sa_sortie'
                       and t.tgenabled = 'O' and t.tgfoid = 'public.garder_bien_sorti()'::regprocedure
                       and pg_get_triggerdef(t.oid) = 'CREATE TRIGGER immobilisations_tient_sa_sortie BEFORE DELETE OR UPDATE OF valeur, date_acquisition, date_mise_en_service, duree_annees, nature_id, cumul_repris, cumul_repris_au ON public.immobilisations FOR EACH ROW EXECUTE FUNCTION garder_bien_sorti()')
     or exists (select 1 from pg_proc p
                 where p.oid in ('public.garder_bien_sorti_valide()'::regprocedure, 'public.garder_bien_sorti()'::regprocedure)
                   and not (p.prosecdef and p.proconfig @> array['search_path=public']))
     or has_function_privilege('anon', 'public.garder_bien_sorti_valide()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_bien_sorti_valide()', 'execute')
     or has_function_privilege('service_role', 'public.garder_bien_sorti_valide()', 'execute')
     or has_function_privilege('anon', 'public.garder_bien_sorti()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_bien_sorti()', 'execute')
     or has_function_privilege('service_role', 'public.garder_bien_sorti()', 'execute') then
    raise exception 'Garde de fin : les déclencheurs ou les fonctions des biens sortis ne sont pas ceux que la migration pose.';
  end if;
  -- Leur rang parmi les BEFORE de la table : après la porte, avant le dernier, qui juge le dossier d'un bien.
  if (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
       where t.tgrelid = 'public.immobilisations'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
     !~ '^_acces_avant_les_gardes,.*immobilisations_sortie_figee_par_la_validation,.*immobilisations_tient_sa_sortie,immobilisations_vers_un_autre_dossier$' then
    raise exception 'Garde de fin : les déclencheurs des biens sortis ne tirent pas à leur rang (après la porte, avant le dernier).';
  end if;
end
$fin$;

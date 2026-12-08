-- UNE PIÈCE QUI PORTE UNE PART PERSONNELLE N'ENTRE PAS AU REGISTRE DES IMMOBILISATIONS, EN BASE (conception 64, § 8, point 6 ;
-- PARTNDR-Q1 (A), tranchée le 08/12/2026 : « Oui : préparer la garde en base et me la présenter »). Migration PRÉPARÉE n° 40,
-- pas appliquée : elle suit `part_personnelle_des_pieces` (299, en production depuis le 07/12/2026), dont elle lit les colonnes,
-- et ne dépend d'aucune autre préparée. Le récit : HISTORIQUE.md, « 08/12/2026 — PARTNDR : LE REGISTRE SANS PART PERSONNELLE, EN
-- BASE (PRÉPARÉE 40) » ; son essai : supabase/essais/registreSansPartPersonnelle.sql (une réplique seulement) ; son retour :
-- supabase/preparees/retour/20261208100100_retour_registre_sans_part_personnelle.sql. Le module qui redit ses refus et le
-- drapeau qui l'attend : src/lib/registreSansPartPersonnelle.ts (`REGISTRE_SANS_PART_EN_BASE_PREVU`, baissé).
--
-- LA RÈGLE. Une part personnelle se retire de la CHARGE d'une dépense : la valeur du repas pris au domicile et ce qui passe la
-- limite d'un repas normal (BOI-BNC-BASE-40-60-60, § 130 et § 170), la part privée d'une dépense mixte (BOI-BNC-BASE-40-10,
-- § 240). Un bien inscrit au registre ne compte pas en charge : il s'amortit, et sa part se réglerait sur lui. Une pièce au
-- registre qui garderait sa part laisserait la part amortie avec le bien, retranchée d'une charge qui n'existe plus.
--
-- LE DÉFAUT. La 299 refuse un sens seulement : ses deux fonctions de pose ne posent pas de part sur une pièce au registre. L'autre
-- sens, l'écran seul le refuse (ImmobilisationsTab, `refusCandidate` : la pièce reste parmi les candidates, ses boutons éteints,
-- sous la phrase qui dit de retirer la part d'abord) ; un membre du cabinet qui écrit dans `immobilisations` par l'API, sans
-- l'écran, passait. Et la lecture des fonctions de pose se fait SANS verrou : une inscription engagée entre cette lecture et leur
-- écriture passait aussi, des deux côtés (la course).
--
-- CE QU'ELLE POSE, deux gardes `security definer` (elles lisent l'autre table hors de la RLS : une lecture filtrée par une
-- policy rendrait zéro ligne, et la garde laisserait passer), qu'aucun rôle de l'API n'exécute, sur deux tables déjà couvertes
-- par la porte d'accès devant les gardes (GARDES-Q1) — une écriture que la RLS refuse s'arrête à la porte, avant elles :
--   (a) `immobilisations_tient_sa_piece_sans_part` (BEFORE INSERT OR UPDATE OF piece_id, quand le bien cite une pièce) : un bien
--       ne prend pas pour pièce une pièce qui porte une part personnelle, pour tout auteur — le cabinet, le super-administrateur
--       (la restauration), le propriétaire hors de la RLS —, sous les mots de l'écran. Son nom la range après
--       `immobilisations_tient_sa_citation_piece`, qui refuse une pièce d'un autre dossier (ou inconnue) : la garde ne lit et ne
--       verrouille jamais une pièce hors du dossier du bien. Une mise à jour qui garde la même pièce ne se rejuge pas.
--   (b) `pieces_part_personnelle_hors_du_registre` (BEFORE UPDATE, quand la pièce porte une part après l'écriture) : une pièce
--       citée par un bien du registre ne porte pas de part, sous les mots des fonctions de pose. Son nom la range juste après
--       `pieces_part_personnelle` (qui ne laisse écrire la part que par les fonctions), avant `pieces_vers_un_autre_dossier`, qui
--       reste la dernière (SECU4-Q2).
-- LA COURSE SE FERME SOUS LE VERROU DE LA LIGNE DE LA PIÈCE, commun aux deux côtés. La pose d'une part est une mise à jour de
-- la pièce : sa ligne est verrouillée avant que (b) ne tire. (a) prend un verrou PARTAGÉ sur la même ligne (`for share`) avant de
-- lire sa part : une pose engagée attend la fin de l'inscription, et (b) lit alors le bien (une lecture neuve à chaque
-- instruction, au niveau READ COMMITTED de PostgREST et de l'éditeur) ; une inscription engagée après une pose attend sa fin et
-- lit la pièce telle que la pose l'a laissée. Pas de verrou consultatif comme la paire 28/35 des véhicules (deux tables sans
-- ligne commune) : ici la ligne commune existe, et la pose la verrouille déjà. Le prix : une mise à jour de la pièce attend la
-- fin d'une inscription en cours de la même pièce (une instruction). La clé étrangère, elle, ne prend qu'un verrou `for key
-- share`, que la pose ne heurte pas : elle ne fermait rien.
--
-- CE QU'ELLE NE CHANGE PAS : ni table, ni colonne, ni policy, ni droit ouvert ; aucune fonction remplacée (les fonctions de pose
-- gardent leur lecture, qui dit le refus avant d'écrire). La suppression n'est pas jugée : une pièce retirée laisse le bien sans
-- pièce (`on delete set null`, une mise à jour vers une pièce nulle, que (a) ne juge pas), et la cascade d'un dossier qu'on
-- supprime ne passe par aucune des deux (le contrôle 141 de validationExercice.sql ne lit que les gardes de suppression). La
-- restauration n'a pas d'exception : elle réinsère les pièces avant les biens, et une sauvegarde ne porte une paire que si la base
-- en portait une ; la production n'en porte aucune (le 08/12/2026, aucune pièce n'y porte de part), la garde de tête refuse de
-- s'appliquer sur une paire, et la restauration la refuse d'avance, le drapeau levé (`refusDesPairesALaRestauration`).
--
-- Aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction remplacée : par l'outil.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_f text;
  v_paires bigint;
begin
  if to_regprocedure('public.garder_piece_du_registre_sans_part()') is not null
     or to_regprocedure('public.garder_part_hors_du_registre()') is not null
     or exists (select 1 from pg_trigger t where t.tgrelid = 'public.immobilisations'::regclass
                 and t.tgname = 'immobilisations_tient_sa_piece_sans_part')
     or exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass
                 and t.tgname = 'pieces_part_personnelle_hors_du_registre') then
    raise exception 'La migration registre_sans_part_personnelle est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.pieces'::regclass
                   and a.attname = 'part_personnelle_raison' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.immobilisations'::regclass
                      and a.attname = 'piece_id' and not a.attisdropped) then
    raise exception 'La migration registre_sans_part_personnelle suit part_personnelle_des_pieces (299) : appliquer celle-ci d''abord.';
  end if;
  -- Les déclencheurs devant lesquels les gardes se rangent : la porte, sur les deux tables ; la garde des citations, qui écarte
  -- une pièce d'un autre dossier avant (a) ; la garde de la part, qui ne laisse écrire la part que par les fonctions, avant (b).
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.immobilisations'::regclass and t.tgname = '_acces_avant_les_gardes')
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass and t.tgname = '_acces_avant_les_gardes')
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.immobilisations'::regclass
                      and t.tgname = 'immobilisations_tient_sa_citation_piece' and t.tgenabled = 'O'
                      and t.tgfoid = 'public.garder_citation_entre_dossiers()'::regprocedure)
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass
                      and t.tgname = 'pieces_part_personnelle' and t.tgenabled = 'O'
                      and t.tgfoid = 'public.garder_part_personnelle()'::regprocedure) then
    raise exception 'registre_sans_part_personnelle : la porte, la garde des citations du registre ou la garde de la part manque : relire la base.';
  end if;
  -- Les fonctions dont elle suppose le comportement, à l'empreinte de leur corps (les retours chariot écartés), relevées le
  -- 08/12/2026 en production (306) et sur une copie de réplique qui lui est égale : la porte, la garde des citations, la garde de
  -- la part, et les deux fonctions de pose, dont (b) redit le refus et ferme la course.
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8'),
    ('public.garder_citation_entre_dossiers()', 'd867509a970796e384839a7b59d27bbf'),
    ('public.garder_part_personnelle()', '9b6198b5491b13db1a7ca817bc30bafd'),
    ('public.poser_part_des_repas(uuid, integer, integer, integer, integer, bigint)', '529dbfba9c14d7e8ee8135901dcbc0a5'),
    ('public.poser_part_d_usage_mixte(uuid, integer, integer, bigint)', 'c09aca3d93030c43ce73bc0551f489a7')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'registre_sans_part_personnelle : une fonction qu''elle suppose n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
  -- Aucune paire en base : la règle tiendrait sur des lignes qui la violent déjà, et leur prochaine mise à jour se refuserait.
  select count(*) into v_paires from public.immobilisations i join public.pieces p on p.id = i.piece_id
   where p.part_personnelle_raison is not null;
  if v_paires > 0 then
    raise exception 'registre_sans_part_personnelle : des biens du registre citent une pièce qui porte une part personnelle (%) : retirer la part de chaque pièce (sa fiche, « Part non déductible ») ou le bien du registre, puis appliquer.', v_paires;
  end if;
end
$garde$;

-- ══ 1. (a) Un bien ne prend pas pour pièce une pièce qui porte une part personnelle ══
create function public.garder_piece_du_registre_sans_part() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_raison text;
begin
  -- La même pièce réécrite (une mise à jour qui nomme `piece_id` sans le changer) ne se rejuge pas : la règle tient déjà.
  if tg_op = 'UPDATE' and new.piece_id is not distinct from old.piece_id then
    return new;
  end if;
  -- Le verrou partagé de la ligne de la pièce, avant de lire sa part : une pose engagée (une mise à jour de la pièce) se lit
  -- telle qu'elle finit, et une pose qui suit attend la fin de cette inscription.
  select p.part_personnelle_raison into v_raison from public.pieces p where p.id = new.piece_id for share;
  if v_raison is not null then
    raise exception 'Cette pièce porte une part personnelle : retirez-la dans la fiche de la pièce (« Part non déductible ») avant de l’inscrire au registre.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.garder_piece_du_registre_sans_part() from public, anon, authenticated, service_role;
comment on function public.garder_piece_du_registre_sans_part() is
  'Conception 64, § 8, point 6 (PARTNDR-Q1 (A)) : un bien du registre ne prend pas pour pièce une pièce qui porte une part personnelle, pour tout auteur ; la ligne de la pièce verrouillée en partage avant la lecture de sa part, contre une pose concurrente.';
create trigger immobilisations_tient_sa_piece_sans_part
  before insert or update of piece_id on public.immobilisations
  for each row when (new.piece_id is not null) execute function public.garder_piece_du_registre_sans_part();

-- ══ 2. (b) Une pièce citée par un bien du registre ne porte pas de part ══
create function public.garder_part_hors_du_registre() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  -- La ligne de la pièce est déjà verrouillée par cette mise à jour : une inscription engagée a fini, et se lit.
  if exists (select 1 from public.immobilisations i where i.piece_id = new.id) then
    raise exception 'Cette pièce est au registre des immobilisations : elle ne compte pas en charge, aucune part personnelle ne s''y pose.'
      using errcode = '23514';
  end if;
  return new;
end;
$$;
revoke all on function public.garder_part_hors_du_registre() from public, anon, authenticated, service_role;
comment on function public.garder_part_hors_du_registre() is
  'Conception 64, § 8, point 6 (PARTNDR-Q1 (A)) : une pièce citée par un bien du registre ne porte pas de part personnelle, pour tout auteur ; ferme la course entre la lecture des fonctions de pose et leur écriture.';
create trigger pieces_part_personnelle_hors_du_registre
  before update on public.pieces
  for each row when (new.part_personnelle_raison is not null) execute function public.garder_part_hors_du_registre();

-- ══ 3. La garde de fin ══
do $fin$
begin
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.immobilisations'::regclass and t.tgname = 'immobilisations_tient_sa_piece_sans_part'
                    and t.tgenabled = 'O' and t.tgfoid = 'public.garder_piece_du_registre_sans_part()'::regprocedure
                    and pg_get_triggerdef(t.oid) = 'CREATE TRIGGER immobilisations_tient_sa_piece_sans_part BEFORE INSERT OR UPDATE OF piece_id ON public.immobilisations FOR EACH ROW WHEN ((new.piece_id IS NOT NULL)) EXECUTE FUNCTION garder_piece_du_registre_sans_part()')
     or not exists (select 1 from pg_trigger t
                     where t.tgrelid = 'public.pieces'::regclass and t.tgname = 'pieces_part_personnelle_hors_du_registre'
                       and t.tgenabled = 'O' and t.tgfoid = 'public.garder_part_hors_du_registre()'::regprocedure
                       and pg_get_triggerdef(t.oid) = 'CREATE TRIGGER pieces_part_personnelle_hors_du_registre BEFORE UPDATE ON public.pieces FOR EACH ROW WHEN ((new.part_personnelle_raison IS NOT NULL)) EXECUTE FUNCTION garder_part_hors_du_registre()')
     or exists (select 1 from pg_proc p
                 where p.oid in ('public.garder_piece_du_registre_sans_part()'::regprocedure, 'public.garder_part_hors_du_registre()'::regprocedure)
                   and not (p.prosecdef and p.proconfig @> array['search_path=public']))
     or has_function_privilege('anon', 'public.garder_piece_du_registre_sans_part()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_piece_du_registre_sans_part()', 'execute')
     or has_function_privilege('service_role', 'public.garder_piece_du_registre_sans_part()', 'execute')
     or has_function_privilege('anon', 'public.garder_part_hors_du_registre()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_part_hors_du_registre()', 'execute')
     or has_function_privilege('service_role', 'public.garder_part_hors_du_registre()', 'execute') then
    raise exception 'Garde de fin : les déclencheurs ou les fonctions du registre sans part ne sont pas ceux que la migration pose.';
  end if;
  -- Leur rang parmi les BEFORE de chaque table : (a) juste après la garde des citations du registre, avant le dernier, qui juge le
  -- dossier d'un bien ; (b) juste après la garde de la part, avant le dernier, qui juge le dossier d'une pièce.
  if (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
       where t.tgrelid = 'public.immobilisations'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
     !~ '^_acces_avant_les_gardes,(.*,)?immobilisations_tient_sa_citation_piece,immobilisations_tient_sa_piece_sans_part,(.*,)?immobilisations_vers_un_autre_dossier$'
     or (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
          where t.tgrelid = 'public.pieces'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
     !~ '^_acces_avant_les_gardes,(.*,)?pieces_part_personnelle,pieces_part_personnelle_hors_du_registre,(.*,)?pieces_vers_un_autre_dossier$' then
    raise exception 'Garde de fin : les déclencheurs du registre sans part ne tirent pas à leur rang (après la porte et la garde qu''ils suivent, avant le dernier).';
  end if;
end
$fin$;

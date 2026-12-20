-- LA PIÈCE QU'UNE ÉCRITURE LIBRE FIGÉE CITE GARDE SON FICHIER ET SON IDENTITÉ, EN BASE (préparée n° 63 ; fiche P3-INTEG, option
-- A1, la plus étroite, recommandée, pas encore tranchée). PRÉPARÉE le 19/12/2026, PAS APPLIQUÉE.
-- Le retour : supabase/preparees/retour/20261219190100_retour_piece_citee_par_une_ecriture_libre_figee.sql ; l'essai :
-- supabase/essais/pieceCiteeParUneEcritureLibreFigee.sql (sur une réplique seulement : il retire des fichiers du stockage comme
-- l'API et mute la garde) ; le texte confronté aux mots de l'écran (src/lib/pieceCiteeParUneEcritureLibre.ts) par
-- src/lib/pieceCiteeParUneEcritureLibreFigee.test.ts. Aucun drapeau, rien à l'écran : la fiche n'offre ni « Supprimer » ni
-- « Remplacer le fichier » sur une pièce que les écritures libres lues en entier disent citée (ELQ8Q1-Q1 (A), RA253-Q3 (A)) ; lues
-- en partie, « Remplacer le fichier » reste retenu (côté fermé) et « Supprimer » reste offert : la base refuse alors sous les mots
-- que l'écran aurait dits, et la fiche comme la sélection affichent un 23514 tel quel. La fiche réécrit le chemin, le nom et le
-- dossier à leur valeur, ce que la garde laisse passer ; elle n'écrit jamais la version lisible, la date de dépôt ni le déposant.
--
-- LE DÉFAUT (établi le 19/12/2026). Une écriture libre (EL2, 250) cite sa pièce justificative (`ecritures_libres.piece_citee_id`) ;
-- validée avec son exercice, elle est figée (`garder_ecritures_libres`, `contre_passer_ecriture_libre`), et sa citation ne se
-- retire plus. Rien ne fige pour autant la pièce citée : `garder_piece_validee` ne fige que la pièce d'une ligne validée du
-- brouillon qui porte `piece_id` (les lignes d'une écriture libre portent `ecriture_libre_id`) ; `garder_piece_d_une_ecriture_libre`
-- (260) ne juge que le changement de dossier ; `fichier_fige` (254) garde le fichier au CHEMIN que la ligne porte aujourd'hui. Un
-- compte du cabinet change donc le chemin, l'empreinte, le nom, la date de dépôt ou le déposant de la pièce — puis, le chemin
-- changé, `fichier_fige(ancien chemin)` rend faux et l'original se retire du stockage : la 254 contournée en deux temps. Et la
-- suppression d'une telle pièce répond l'anglais de la clé étrangère (23503). L'empreinte de l'exercice ne voit pas la pièce
-- qu'une écriture libre seule cite.
--
-- LA RÈGLE (option A1). Une pièce qu'une écriture libre FIGÉE cite — figée par la règle exacte de `contre_passer_ecriture_libre` :
-- sa date au plus tard à la frontière de la validation de son dossier (`frontiere_validation`), ou une de ses lignes du brouillon
-- validée (`ecriture_libre_id`, un statut autre que « proposee ») — ne se supprime plus et garde ses sept colonnes d'identité :
-- `storage_path`, `storage_hash`, `lisible_path`, `nom_fichier`, `created_at`, `uploaded_by`, `dossier_id`. Ses montants, sa date,
-- son tiers, sa catégorie et son statut restent libres : une pièce « à valider » citée se valide (ELQ8-Q1 (B)), et la pièce que
-- l'exercice validé fige par ses lignes reste jugée par `garder_piece_validee`, qui tire après. Une pièce qu'une écriture OUVERTE
-- cite n'est pas jugée ici (le remède existe : retirer la citation) : sa suppression reste refusée par la clé (23503), son
-- fichier retenu par l'écran (RA253-Q3).
--
-- SES MOTS, en 23514, ceux de l'écran (src/lib/pieceCiteeParUneEcritureLibre.ts), les écritures nommées par leur référence
-- (« EL2024-0001 », `referenceDeLEcritureLibre`), dans l'ordre des exercices puis des numéros, jamais par leur libellé :
--   la suppression : « Cette pièce est citée par l’écriture libre EL… : elle ne se supprime plus, sauf avec son dossier.
--     L’écriture EL… est d’un exercice validé : sa citation ne se retire plus, et la pièce reste au dossier. »
--     (`refusDeSuppressionParLesEcrituresLibres`) ;
--   le fichier (le chemin, l'empreinte ou la version lisible) : « Son fichier ne se remplace plus : l’écriture libre EL… cite ce
--     fichier-là. L’écriture EL… est d’un exercice validé : sa citation ne se retire plus, et le fichier reste celui-ci. »
--     (`remplacementDuFichierRetenu`) ;
--   le reste de l'identité (le nom, la date de dépôt, le déposant, le dossier), que l'écran n'écrit jamais : « Cette pièce est
--     citée par l’écriture libre EL… : le nom de son fichier, sa date de dépôt, son déposant et son dossier ne changent plus.
--     L’écriture EL… est d’un exercice validé : sa citation ne se retire plus, et la pièce reste telle qu’elle a été déposée. »
-- Au pluriel comme l'écran : « les écritures libres A, B et C », « Les écritures A et B sont d’exercices validés : leur citation
-- ne se retire plus ».
--
-- CE QU'ELLE POSE, rien d'autre : une garde `security definer` (elle lit les écritures libres et le brouillon hors de la RLS : une
-- lecture filtrée par une policy rendrait zéro ligne, et la garde laisserait passer), qu'aucun rôle de l'API n'exécute, et son
-- déclencheur `pieces_citees_par_une_ecriture_libre_figee` (BEFORE DELETE OR UPDATE, par ligne, sans liste de colonnes : un
-- déclencheur qui nomme ses colonnes ne tire que si l'écriture les nomme ; la garde compare les valeurs et rend la main sans rien
-- lire quand les sept sont gardées, ce que la fiche d'une pièce fait à chaque enregistrement). UNE FONCTION NEUVE, À CÔTÉ DE
-- `garder_piece_d_une_ecriture_libre` plutôt que dans elle : aucune fonction remplacée (ni empreinte d'un corps d'hier à relire en
-- tête, ni corps d'hier à reposer au retour), le déclencheur et l'essai de la 260 intacts (pieceDUneEcritureLibreDansSonDossier.sql,
-- joué en production, relit ses deux déclencheurs), et un retour qui retire deux objets et rend exactement la base d'avant.
--
-- SES SORTIES. La cascade d'un dossier qu'on supprime passe (la sortie de `garder_piece_validee`, que le contrôle 141 de
-- validationExercice.sql reconnaît : le dossier n'existe plus). L'insertion n'est pas jugée : la restauration réinsère les pièces,
-- puis les écritures libres, et n'écrit jamais une pièce par une mise à jour. Une mise à jour qui garde les sept colonnes passe.
--
-- SON RANG. Après la porte (`_acces_avant_les_gardes`, qui juge l'appelant par les policies d'abord ; le client, qui ne modifie ni
-- ne supprime une pièce, n'atteint jamais la garde) et après la garde de la 260 (`pieces_citees_par_une_ecriture_libre`, dont les
-- mots disent d'abord le changement de dossier d'une pièce citée) ; avant `pieces_figees_par_la_validation`, et avant
-- `pieces_vers_un_autre_dossier`, qui reste la dernière (SECU4-Q2).
--
-- LA COURSE. La garde prend le verrou PARTAGÉ de la validation du dossier (`cle_validation`) avant toute lecture du gel, comme
-- `garder_piece_validee` et `contre_passer_ecriture_libre` : une validation engagée (le verrou exclusif) finit d'abord, et la
-- garde la lit ; une validation qui suit attend la fin de l'écriture de la pièce, et valide la pièce telle qu'écrite.
--
-- CE QU'ELLE NE CHANGE PAS : ni table, ni colonne, ni donnée, ni policy, ni droit ouvert ; aucune fonction remplacée ; ni la
-- pièce qu'une écriture ouverte cite, ni l'empreinte de l'exercice (la question de l'y sceller reste au cabinet).
--
-- COMMENT ELLE S'APPLIQUE : PAR L'OUTIL — aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction
-- remplacée ; le mot de la suppression ne paraît que dans l'évènement du déclencheur et dans `tg_op` (mesuré : le détecteur de
-- l'outil l'accepte, HISTORIQUE.md, « LE DÉTECTEUR D'`apply_migration`, MESURÉ »). Indépendante des préparées de la chaîne. Le
-- jour de son application, le fichier entre dans supabase/schema/ sous la version que porte sa ligne d'historique, texte
-- inchangé ; pieceCiteeParUneEcritureLibreFigee.sql, fichierCiteParUneEcritureLibre.sql, pieceDUneEcritureLibreDansSonDossier.sql,
-- ecrituresLibres.sql, contrePassationDesEcrituresLibres.sql et validationExercice.sql (le contrôle 141 compte alors sa garde) se
-- rejouent ; rls.sql n'est pas touché (aucune policy). SON RETOUR se colle (le mot qui retire retient l'outil) : la pièce citée
-- redevient modifiable par l'API, comme avant elle.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  if to_regprocedure('public.garder_piece_citee_par_une_ecriture_libre_figee()') is not null
     or exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass
                 and t.tgname = 'pieces_citees_par_une_ecriture_libre_figee') then
    raise exception 'La migration piece_citee_par_une_ecriture_libre_figee est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les colonnes qu'elle lit : les sept de l'identité de la pièce ; la citation, la date, la référence et le dossier d'une écriture
  -- libre ; le lien et le statut d'une ligne du brouillon ; le dossier.
  select string_agg(c.tab || '.' || c.col, ', ') into v_f from (values
    ('public.pieces', 'storage_path'), ('public.pieces', 'storage_hash'), ('public.pieces', 'lisible_path'),
    ('public.pieces', 'nom_fichier'), ('public.pieces', 'created_at'), ('public.pieces', 'uploaded_by'),
    ('public.pieces', 'dossier_id'), ('public.ecritures_libres', 'piece_citee_id'), ('public.ecritures_libres', 'dossier_id'),
    ('public.ecritures_libres', 'date'), ('public.ecritures_libres', 'exercice'), ('public.ecritures_libres', 'numero'),
    ('public.ecritures_brouillon', 'ecriture_libre_id'), ('public.ecritures_brouillon', 'statut'), ('public.dossiers', 'id')
  ) as c(tab, col)
  where not exists (select 1 from pg_attribute a where a.attrelid = to_regclass(c.tab) and a.attname = c.col and not a.attisdropped);
  if v_f is not null then
    raise exception 'piece_citee_par_une_ecriture_libre_figee : une colonne qu''elle lit manque (%) : relire la base.', v_f;
  end if;
  -- Les déclencheurs entre lesquels elle se range : la porte ; la garde de la 260, qui dit d'abord le changement de dossier ; la
  -- dernière, qui juge le dossier de la pièce.
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass and t.tgname = '_acces_avant_les_gardes'
                   and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.acces_avant_les_gardes()'))
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass
                      and t.tgname = 'pieces_citees_par_une_ecriture_libre'
                      and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.garder_piece_d_une_ecriture_libre()'))
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.pieces'::regclass and t.tgname = 'pieces_vers_un_autre_dossier'
                      and t.tgenabled = 'O' and t.tgfoid = to_regprocedure('public.garder_dossier_de_depot()')) then
    raise exception 'piece_citee_par_une_ecriture_libre_figee : la porte, la garde de la 260 ou la dernière garde de la pièce manque : relire la base.';
  end if;
  -- Les fonctions dont elle suppose le comportement, à l'empreinte de leur corps (les retours chariot écartés), relevées le
  -- 19/12/2026 sur une copie de réplique égale à la production (329) : la porte ; la garde de la 260 (une pièce citée reste dans
  -- le dossier de son écriture) ; la règle du gel qu'elle recopie (`contre_passer_ecriture_libre`) ; la frontière, la clé du verrou
  -- de la validation et le retour d'un déclencheur, qu'elle appelle.
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8'),
    ('public.garder_piece_d_une_ecriture_libre()', '4a2b0a48cbeb6a6fe85af0c6ac00c571'),
    ('public.contre_passer_ecriture_libre(uuid, integer, jsonb, jsonb)', 'a40658b8b2cfeb3fe77b21214ad96277'),
    ('public.frontiere_validation(uuid)', '24a04846471ec5e8cdbae6f3b9f4a2e8'),
    ('public.cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
    ('public.retour_declencheur(text, anyelement, anyelement)', 'bc80cac6efe46d15f86d1820eb56c47e')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'piece_citee_par_une_ecriture_libre_figee : une fonction qu''elle suppose n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. La garde : la pièce qu'une écriture libre figée cite garde son identité ══════════
create function public.garder_piece_citee_par_une_ecriture_libre_figee() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_toutes text[];
  v_figees text[];
  v_qui text;
  v_validees text;
begin
  -- 0. Une mise à jour qui garde les sept colonnes passe sans rien lire : la fiche d'une pièce réécrit le chemin, le nom et le
  --    dossier à chaque enregistrement, et une pièce « à valider » citée se valide (ELQ8-Q1 (B)).
  if tg_op = 'UPDATE' then
    if (new.storage_path, new.storage_hash, new.lisible_path, new.nom_fichier, new.created_at, new.uploaded_by, new.dossier_id)
       is not distinct from
       (old.storage_path, old.storage_hash, old.lisible_path, old.nom_fichier, old.created_at, old.uploaded_by, old.dossier_id) then
      return new;
    end if;
  end if;
  -- 1. La cascade d'un dossier qu'on supprime passe (la sortie de `garder_piece_validee`).
  if not exists (select 1 from public.dossiers where id = old.dossier_id) then
    return public.retour_declencheur(tg_op, old, new);
  end if;
  -- 2. Le verrou PARTAGÉ de la validation, avant toute lecture du gel.
  perform pg_advisory_xact_lock_shared(public.cle_validation(old.dossier_id));
  -- 3. Les écritures libres qui citent la pièce, sous leur référence, dans l'ordre des exercices puis des numéros ; et celles qui
  --    sont figées, par la règle de `contre_passer_ecriture_libre` : la date au plus tard à la frontière de la validation, ou une
  --    ligne du brouillon validée.
  select array_agg(c.reference order by c.exercice, c.numero),
         array_agg(c.reference order by c.exercice, c.numero) filter (where c.figee)
    into v_toutes, v_figees
    from (select e.exercice, e.numero,
                 'EL' || e.exercice || '-' || case when e.numero < 1000 then lpad(e.numero::text, 4, '0') else e.numero::text end
                   as reference,
                 (public.frontiere_validation(e.dossier_id) is not null and e.date <= public.frontiere_validation(e.dossier_id))
                   or exists (select 1 from public.ecritures_brouillon b where b.ecriture_libre_id = e.id and b.statut <> 'proposee')
                   as figee
            from public.ecritures_libres e
           where e.piece_citee_id = old.id) c;
  if v_figees is null then
    return public.retour_declencheur(tg_op, old, new);
  end if;
  -- 4. Les mots de l'écran (src/lib/pieceCiteeParUneEcritureLibre.ts) : qui cite, puis les écritures figées.
  v_qui := case when cardinality(v_toutes) = 1 then 'l’écriture libre ' || v_toutes[1]
                else 'les écritures libres ' || array_to_string(v_toutes[1:cardinality(v_toutes) - 1], ', ') || ' et '
                       || v_toutes[cardinality(v_toutes)] end;
  v_validees := case when cardinality(v_figees) = 1
                     then 'L’écriture ' || v_figees[1] || ' est d’un exercice validé : sa citation ne se retire plus'
                     else 'Les écritures ' || array_to_string(v_figees[1:cardinality(v_figees) - 1], ', ') || ' et '
                            || v_figees[cardinality(v_figees)] || ' sont d’exercices validés : leur citation ne se retire plus' end;
  if tg_op = 'DELETE' then
    raise exception '%', 'Cette pièce est citée par ' || v_qui || ' : elle ne se supprime plus, sauf avec son dossier. '
      || v_validees || ', et la pièce reste au dossier.' using errcode = '23514';
  end if;
  if (new.storage_path, new.storage_hash, new.lisible_path) is distinct from (old.storage_path, old.storage_hash, old.lisible_path) then
    raise exception '%', 'Son fichier ne se remplace plus : ' || v_qui
      || case when cardinality(v_toutes) = 1 then ' cite' else ' citent' end || ' ce fichier-là. '
      || v_validees || ', et le fichier reste celui-ci.' using errcode = '23514';
  end if;
  raise exception '%', 'Cette pièce est citée par ' || v_qui
    || ' : le nom de son fichier, sa date de dépôt, son déposant et son dossier ne changent plus. '
    || v_validees || ', et la pièce reste telle qu’elle a été déposée.' using errcode = '23514';
end;
$$;
revoke all on function public.garder_piece_citee_par_une_ecriture_libre_figee() from public, anon, authenticated, service_role;
comment on function public.garder_piece_citee_par_une_ecriture_libre_figee() is
  'P3-INTEG (A1), préparée n° 63 : la pièce qu''une écriture libre figée cite ne se supprime plus et garde son chemin, son empreinte, sa version lisible, son nom, sa date de dépôt, son déposant et son dossier, pour tout auteur, sous les mots de l''écran (src/lib/pieceCiteeParUneEcritureLibre.ts).';
create trigger pieces_citees_par_une_ecriture_libre_figee
  before delete or update on public.pieces
  for each row execute function public.garder_piece_citee_par_une_ecriture_libre_figee();

-- ══ 2. La garde de fin ══════════
do $fin$
begin
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.pieces'::regclass and t.tgname = 'pieces_citees_par_une_ecriture_libre_figee'
                    and t.tgenabled = 'O' and t.tgfoid = 'public.garder_piece_citee_par_une_ecriture_libre_figee()'::regprocedure
                    and pg_get_triggerdef(t.oid) = 'CREATE TRIGGER pieces_citees_par_une_ecriture_libre_figee BEFORE DELETE OR UPDATE ON public.pieces FOR EACH ROW EXECUTE FUNCTION garder_piece_citee_par_une_ecriture_libre_figee()')
     or not exists (select 1 from pg_proc p
                     where p.oid = 'public.garder_piece_citee_par_une_ecriture_libre_figee()'::regprocedure
                       and p.prosecdef and p.proconfig @> array['search_path=public']
                       and md5(replace(p.prosrc, chr(13), '')) = 'c6f0caf4cbca581e96cfa0cedb0154cf')
     or has_function_privilege('anon', 'public.garder_piece_citee_par_une_ecriture_libre_figee()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_piece_citee_par_une_ecriture_libre_figee()', 'execute')
     or has_function_privilege('service_role', 'public.garder_piece_citee_par_une_ecriture_libre_figee()', 'execute') then
    raise exception 'Garde de fin : le déclencheur ou la fonction de la pièce citée par une écriture libre figée ne sont pas ceux que la migration pose.';
  end if;
  -- Son rang parmi les BEFORE de la pièce : après la porte et la garde de la 260 ; avant la dernière, qui juge le dossier de la
  -- pièce.
  if (select string_agg(t.tgname, ',' order by t.tgname collate "C") from pg_trigger t
       where t.tgrelid = 'public.pieces'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
     !~ '^_acces_avant_les_gardes,(.*,)?pieces_citees_par_une_ecriture_libre,(.*,)?pieces_citees_par_une_ecriture_libre_figee,(.*,)?pieces_vers_un_autre_dossier$' then
    raise exception 'Garde de fin : la garde de la pièce citée par une écriture libre figée ne tire pas à son rang (après la porte et la garde de la 260, avant la dernière).';
  end if;
end
$fin$;

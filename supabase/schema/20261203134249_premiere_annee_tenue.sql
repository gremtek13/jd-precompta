-- NEUF3-Q3 (A) — LA PREMIÈRE ANNÉE TENUE D'UN DOSSIER, EN BASE (décision du cabinet du 03/12/2026 : « une première année tenue
-- par dossier, en base, aucun exercice antérieur réclamé », la réponse (A)). PRÉPARÉE le 03/12/2026, PAS APPLIQUÉE. Le récit :
-- HISTORIQUE.md, « 03/12/2026 — NEUF3-Q3 (A) : LA PREMIÈRE ANNÉE TENUE D'UN DOSSIER (PRÉPARÉE, PAS APPLIQUÉE) » ; l'essai :
-- supabase/essais/premiereAnneeTenue.sql (EN ATTENTE sans elle) ; le retour :
-- supabase/preparees/retour/20261203120100_retour_premiere_annee_tenue.sql ; le module qui redit sa borne et la règle :
-- src/lib/premiereAnneeTenue.ts (`PREMIERE_ANNEE_TENUE_PREVUE`, baissé jusqu'à l'application).
--
-- LE CAS. Un dossier ouvert en décembre 2026, que le cabinet commence à tenir en 2026, se voit réclamer à la Vue d'ensemble et au
-- tableau de bord les douze relevés de 2025 : la règle (`exercicesAReclamer`, src/lib/resteAEnvoyer.ts) réclame l'exercice
-- précédent tant qu'il n'est ni clôturé ni validé, et un dossier n'a, par construction, ni clôture ni validation d'un exercice qu'il
-- n'a jamais tenu. C'est du bruit — le premier jour d'un cabinet neuf —, et une mise en garde permanente cesse d'être lue. Ce que
-- l'application ne peut pas deviner, le cabinet le dit : la première année qu'il tient, par dossier.
--
-- CE QU'ELLE POSE, rien d'autre :
--   1. `dossiers.premiere_annee_tenue`, un `integer` NULLABLE, SANS valeur par défaut : nul veut dire « non dit », et tout se
--      réclame comme hier — tout dossier d'hier, toute sauvegarde d'avant restaurée. Aucun défaut en base, à dessein : un défaut
--      (l'année en cours) ferait poser par la restauration d'une sauvegarde d'avant l'année du JOUR de la restauration, et
--      tairait des exercices que le cabinet tient depuis longtemps. L'application pose l'année à la création du dossier (jour de
--      Paris), jamais la base. Une colonne nullable sans défaut s'ajoute au catalogue seul, sans réécrire la table.
--   2. `dossiers_premiere_annee_tenue_bornee` : l'année est comprise entre 2000 et 2100. La borne basse est celle de
--      `dossiers_reprise_des_factures_premier_du_mois` (aucun relevé d'avant 2000 ne s'importe), la haute une garde de saisie.
--      Ce qu'elle ferme : une année à deux chiffres (« 26 »), un millésime mal frappé (« 20266 »), un zéro. Un contrôle de
--      PostgreSQL est satisfait quand son expression est vraie OU nulle (documentation, « Check Constraints ») : la colonne
--      nulle passe, sans que la contrainte le dise. L'écran juge la même borne avant le clic (`lireLaSaisieDeLaPremiereAnnee`).
--
-- CE QU'ELLE NE CHANGE PAS : aucune fonction, aucun déclencheur, aucune policy, aucun droit, aucune donnée. Aucun moteur ne lit la
-- colonne avant l'application ; ensuite, la règle ne retire que l'exercice PRÉCÉDENT d'un exercice en cours (jamais l'exercice en
-- cours, qui se réclame toujours), et seulement quand l'année dite est postérieure à lui. Ce qu'un exercice validé fige n'en
-- dépend pas : la colonne n'entre dans aucune empreinte (`empreinte_exercice`, `empreinte_exercice_forme_2` ne lisent pas `dossiers`).
--
-- À QUI LA COLONNE S'OUVRE, lu sur la base le 03/12/2026, sans policy neuve :
--   - LECTURE : `dossiers_select` rend la ligne ENTIÈRE du dossier à son cabinet (`admin_du_dossier`) ET à tout compte rattaché par
--     `memberships` — le client lit donc la colonne avec le reste de la ligne, comme `statut_tva` ou `code_naf`. Aucune colonne de
--     `dossiers` ne porte de droit à elle (zéro ACL par colonne) : on ne peut pas la lui fermer sans changer le modèle de tout le
--     dossier. Une année n'est ni une donnée de patient ni un montant, et le client n'en tire que ce que l'écran en montre ; la
--     question de ce que SES écrans en font est au cabinet (NEUF3Q3-Q1), pas à la base.
--   - ÉCRITURE : `dossiers_update`, `using` et `with check` sur `admin_du_dossier(id)` — le cabinet du dossier seul : le chef, un
--     membre d'équipe assigné à ce dossier, le super-administrateur ; jamais un compte client. `dossiers_write` (insertion) :
--     `est_chef_du_cabinet(cabinet_id)`, le chef seul, qui pose l'année à la création. Aucun droit à part (`authenticated` a déjà
--     les droits de table, que la RLS juge ligne par ligne). La garde de tête relit ces deux policies et refuse si
--     elles ont changé depuis : cette phrase ne serait plus vraie.
--
-- CE QUI EN DÉPEND, À L'APPLICATION : le déclencheur `_version_tenue_par_la_base` (toute mise à jour de `dossiers`, VERS-Q1) fait
-- avancer `updated_at` quand le cabinet change l'année ; la carte de l'onglet Informations retient la version lue (VERS-Q2), comme
-- les autres écritures du dossier, et un autre onglet resté ouvert sur l'ancienne version se voit refuser son enregistrement et le
-- dit. La garde de tête relit ce déclencheur et le corps de sa fonction ; la garde de fin vérifie qu'il couvre toujours toute mise
-- à jour.
--
-- LA SAUVEGARDE ET LA RESTAURATION : la sauvegarde lit `dossiers` par `select('*')` et la restauration réinsère ce qu'elle a lu —
-- une sauvegarde d'avant se restaure colonne nulle (tout se réclame comme hier, le sens sûr), une d'après porte l'année.
--
-- L'EXPORT, LE JOUR DE L'APPLICATION : `dossiers` n'est pas une table du socle (créée par 20260826164649_precompta_core_schema.sql),
-- le socle ne bouge donc pas. Le fichier entre dans supabase/schema/ sous la version que porte sa ligne d'historique, texte
-- inchangé, et les trois contrôles de supabase/schema/README.md se rejouent (dérive, socle, inventaire : deux objets de plus, la
-- colonne et sa contrainte). `PREMIERE_ANNEE_TENUE_PREVUE` se lève le même jour, dans le même commit.
--
-- COMMENT ELLE S'APPLIQUE : aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction remplacée —
-- PAR L'OUTIL. Indépendante des autres migrations préparées : aucune ne pose cette colonne ni cette contrainte, et aucune ne
-- modifie la table `dossiers`.

-- ══ 0. La garde de tête ══════════
do $garde$
begin
  if exists (select 1 from pg_catalog.pg_attribute a
              where a.attrelid = 'public.dossiers'::regclass and a.attname = 'premiere_annee_tenue' and not a.attisdropped)
     or exists (select 1 from pg_catalog.pg_constraint c where c.conname = 'dossiers_premiere_annee_tenue_bornee') then
    raise exception 'NEUF3-Q3 : la première année tenue est déjà en base : cette migration ne se rejoue pas.';
  end if;
  -- La table est sous RLS, sans droit par colonne : la colonne neuve se juge comme le reste de la ligne.
  if not (select c.relrowsecurity from pg_catalog.pg_class c where c.oid = 'public.dossiers'::regclass)
     or exists (select 1 from pg_catalog.pg_attribute a
                 where a.attrelid = 'public.dossiers'::regclass and a.attnum > 0 and not a.attisdropped and a.attacl is not null) then
    raise exception 'NEUF3-Q3 : dossiers n''est plus sous RLS sans droit par colonne : relire à qui la colonne s''ouvre avant d''appliquer.';
  end if;
  -- Le cabinet du dossier écrit seul la colonne (la mise à jour), le chef seul l'insère : les deux policies que l'en-tête décrit.
  if (select string_agg(p.polname || ' ' || p.polcmd::text || ' ' || coalesce(pg_get_expr(p.polqual, p.polrelid), '-')
                        || ' ' || coalesce(pg_get_expr(p.polwithcheck, p.polrelid), '-'), ' ; ' order by p.polname)
        from pg_catalog.pg_policy p
       where p.polrelid = 'public.dossiers'::regclass and p.polname in ('dossiers_update', 'dossiers_write'))
     is distinct from 'dossiers_update w admin_du_dossier(id) admin_du_dossier(id) ; dossiers_write a - est_chef_du_cabinet(cabinet_id)' then
    raise exception 'NEUF3-Q3 : dossiers_update ou dossiers_write n''est plus celle que cette migration décrit : relire qui peut écrire la colonne avant d''appliquer.';
  end if;
  -- La version du dossier avance à toute mise à jour : la carte qui écrira la colonne la retient.
  if (select count(*) from pg_catalog.pg_trigger t
       where t.tgrelid = 'public.dossiers'::regclass and t.tgname = '_version_tenue_par_la_base'
         and t.tgfoid = to_regprocedure('public.tenir_la_version()') and t.tgtype = 19 and t.tgattr = ''::int2vector
         and t.tgenabled = 'O' and not t.tgisinternal) <> 1
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
          where p.oid = to_regprocedure('public.tenir_la_version()')) is distinct from 'cc526ba4faec732cbf77debf0bc2f359' then
    raise exception 'NEUF3-Q3 : la version du dossier n''est plus tenue par la base à toute mise à jour : relire le déclencheur avant d''appliquer.';
  end if;
end
$garde$;

-- ══ 1. La colonne ══════════
alter table public.dossiers add column premiere_annee_tenue integer;

comment on column public.dossiers.premiere_annee_tenue is
  'La première année que le cabinet tient pour ce dossier (NEUF3-Q3) : nulle quand le cabinet ne l''a pas dite — tout exercice précédent se réclame alors comme avant. Posée par l''application à la création du dossier (l''année en cours, au jour de Paris), jamais par la base ; écrite par le cabinet du dossier seul, lue aussi par ses accès clients. Un exercice précédent antérieur à cette année ne se réclame plus à la Vue d''ensemble ni au tableau de bord ; l''exercice en cours se réclame toujours.';

-- ══ 2. La borne ══════════
alter table public.dossiers add constraint dossiers_premiere_annee_tenue_bornee
  check (premiere_annee_tenue between 2000 and 2100);

-- ══ 3. La garde de fin : la colonne, sa borne, et la version qui couvre toute mise à jour ══════════
do $fin$
begin
  if (select format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text
        from pg_catalog.pg_attribute a
       where a.attrelid = 'public.dossiers'::regclass and a.attname = 'premiere_annee_tenue' and not a.attisdropped)
     is distinct from 'integer false false' then
    raise exception 'NEUF3-Q3 : la colonne premiere_annee_tenue n''est pas un entier nullable sans défaut : rien n''est appliqué.';
  end if;
  if (select string_agg(pg_get_constraintdef(c.oid), ' ; ') from pg_catalog.pg_constraint c
       where c.conrelid = 'public.dossiers'::regclass and c.conname = 'dossiers_premiere_annee_tenue_bornee')
     is distinct from 'CHECK (((premiere_annee_tenue >= 2000) AND (premiere_annee_tenue <= 2100)))' then
    raise exception 'NEUF3-Q3 : la borne de la première année tenue n''est pas celle de cette migration : rien n''est appliqué.';
  end if;
  -- Le déclencheur de version tire sur toute mise à jour (aucune liste de colonnes) : changer l'année fait avancer `updated_at`.
  if (select count(*) from pg_catalog.pg_trigger t
       where t.tgrelid = 'public.dossiers'::regclass and t.tgname = '_version_tenue_par_la_base'
         and t.tgfoid = to_regprocedure('public.tenir_la_version()') and t.tgtype = 19 and t.tgattr = ''::int2vector
         and t.tgenabled = 'O' and not t.tgisinternal) <> 1 then
    raise exception 'NEUF3-Q3 : la version du dossier ne couvre plus toute mise à jour : rien n''est appliqué.';
  end if;
end
$fin$;

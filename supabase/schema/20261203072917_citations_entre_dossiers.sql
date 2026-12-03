-- CATDOS2-Q1 — LES ONZE AUTRES CITATIONS D'UNE LIGNE D'UN DOSSIER, TENUES DANS SON DOSSIER : l'immobilisation, le mouvement, la
-- pièce et le véhicule d'une écriture du brouillon ; le devis et la facture d'un e-mail envoyé ; la facture d'un évènement de
-- Super PDP, d'un supplément, et la facture d'origine d'une facture ; la pièce d'un bien ; l'emprunt d'un mouvement. PRÉPARÉE le
-- 02/12/2026 sur la réponse (A) du cabinet à CATDOS2-Q1 (« sur la recommandation, en autonomie »), PAS APPLIQUÉE.
-- Le récit : HISTORIQUE.md, « 02/12/2026 — CATDOS2-Q1 (A) » ; l'essai : supabase/essais/citationsEntreDossiers.sql (réplique
-- seulement : il balaie toutes les clés étrangères entre deux tables d'un dossier) ; le retour :
-- supabase/preparees/retour/20261202140100_retour_citations_entre_dossiers.sql.
--
-- ELLE SUPPOSE `citations_dans_leur_dossier` (CATDOS-Q1, 20261202120000) DÉJÀ APPLIQUÉE : sa garde de tête l'exige, et elle
-- en garde la forme, sur les couples que celle-là ne couvre pas.
--
-- SOURCES. La règle des dossiers de l'application (CLAUDE.md, « RLS multi-cabinets » : toute ligne d'un dossier se juge par son
-- dossier) ; la même règle déjà tenue, côté citant, par A8Q5-Q4 (`garder_piece_dans_son_dossier` : la pièce d'un mouvement),
-- DOCF-Q1-B, SECU4-Q1 et CATDOS-Q1, et côté cité par SECU4-Q2, PC7 et CATDOS-Q1 (`…_vers_un_autre_dossier`). PostgreSQL 17 :
-- CREATE TRIGGER (des déclencheurs BEFORE d'un même évènement tirent dans l'ordre de leur nom ; la clause WHEN ; les arguments
-- d'un déclencheur, TG_ARGV) ; « Triggers on Data Changes » (un déclencheur BEFORE tire avant le WITH CHECK de la policy, d'où
-- la porte d'accès).
--
-- LE CAS, PROUVÉ SUR UNE COPIE DE LA RÉPLIQUE À 277 PAR L'ESSAI NEUF. Il part du catalogue : 99 clés étrangères simples entre
-- deux tables qui portent chacune un `dossier_id`. Pour chacune, le membre d'équipe d'essai (affecté à `test` seul) et le client
-- de `test` tentent d'écrire dans `test` une ligne qui cite l'objet d'un AUTRE dossier, après un témoin accepté qui cite celui
-- de `test`. Dix-neuf couples sont ouverts : les huit de CATDOS-Q1, et ces onze, au membre, à la mise à jour ou à l'insertion
-- directe — l'écriture de `test` (une ligne du brouillon) qui porte le bien, le mouvement, la pièce ou le véhicule d'ailleurs ;
-- l'e-mail ou l'évènement de Super PDP rattaché à la facture ou au devis d'ailleurs ; le supplément « facturé » sur la facture
-- d'ailleurs ; une facture de `test` dont l'origine est une facture d'ailleurs ; un bien de `test` né d'une pièce d'ailleurs ;
-- un mouvement de `test` rattaché à l'emprunt d'ailleurs. Ce qui s'ensuit, comme pour CATDOS-Q1 : le dossier de `test` compte,
-- relance, amortit ou rembourse sur la ligne d'un autre — que le membre ne lit pas et que le chef, qui lit les deux, compte —, et
-- le dossier propriétaire ne supprime plus sa ligne (la clé étrangère la retient) ou la perd en silence. Côté cité, un bien, un
-- véhicule, un devis, un emprunt changeaient de dossier sous ce qui les cite (un compte qui administre les deux dossiers), un
-- mouvement aussi, pourvu que son compte bancaire change avec lui.
--
-- CE QU'ELLE POSE, rien d'autre :
--   1. `garder_citation_entre_dossiers`, une garde `security definer` (son chemin fixé, exécutable par aucun rôle de session),
--      sœur de `garder_citation_dans_son_dossier` (que la migration ne remplace pas : son corps ne connaît que ses cinq
--      colonnes) — sur onze couples (table, colonne) que nomme l'argument de chaque déclencheur : à l'insertion, ou à la mise à
--      jour de la colonne ou du dossier, ce que la ligne cite est du dossier de la ligne. Un refus (23514) dit la table et la
--      colonne, rien de la ligne citée, et ne distingue pas celle d'un autre dossier d'un identifiant inconnu : la garde tire
--      avant la clé étrangère.
--   2. `garder_dossier_d_un_objet_cite_entre_dossiers`, une garde qui ne lit rien (ni `security definer`, ni porte à lui poser),
--      sœur de `garder_dossier_d_un_objet_cite` : un bien, un mouvement, un véhicule, un devis, un emprunt, un e-mail envoyé ne
--      changent pas de dossier. La pièce (SECU4-Q2) et la facture (`garder_factures_validees`) le sont déjà. L'e-mail envoyé est
--      cité par la relance d'une demande (`relances_demandes.email_id`, B2 et B3b, préparées), que sa garde juge à l'écriture :
--      la garde du cité se pose quelle que soit leur présence (REPET5-Q1, 02/12/2026 : sans elle, citationsEntreDossiers.sql
--      disait `emails_envoyes` « hors de la règle » dans la chaîne).
--   3. La porte d'accès, EN CLAIR, sur les trois tables citantes qui ne la portent pas (`emails_envoyes`,
--      `facture_superpdp_events`, `supplements`) : la garde neuve y est la première garde `security definer`.
--   4. Dix-sept déclencheurs BEFORE : onze citants (`<table>_tient_sa_citation_<objet>`) et six cités
--      (`<table>_vers_un_autre_dossier`). Leurs noms les font tirer APRÈS les gardes d'hier de leur table, qui disent pourquoi
--      une ligne ne change pas (l'exercice validé, le bien figé, le compte bancaire du mouvement : leurs mots restent — posé
--      d'abord devant, sous la forme `…_a_<objet>_de_leur_dossier` que CATDOS-Q1 portait alors, le citant volait deux refus de
--      validationExercice.sql, 51 et 85 ; CATDOS-Q1 a pris depuis la même forme), et la garde du cité la dernière des BEFORE (« tient » avant « vers »). Sur
--      `ecritures_brouillon`, la famille de G5 (`ecritures_brouillon_vente_facturee…`, gardes_de_la_validation_allegees)
--      reste la dernière des gardes de la modification. Aucun ne se pose sur `pieces` ni sur `documents_divers` : la garde
--      de SECU4-Q2 y reste la dernière des BEFORE.
--
-- LE RELEVÉ. La garde de tête refuse de s'appliquer tant qu'une ligne cite ce qui appartient à un autre dossier : un tel état se
-- relève et se corrige d'abord (relevé de zéro ligne fautive). Le refus dit les onze comptes, jamais une ligne.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, colonne, contrainte, policy ni donnée ; aucune fonction d'hier, celles de CATDOS-Q1
-- comprises ; le socle. Les clés étrangères simples restent. Une ligne qui ne cite rien, une mise à jour qui ne change ni la
-- citation ni le dossier, passent sans lecture (la clause WHEN, la liste `update of`). Les fonctions `security definer` et les
-- Edge Functions qui posent une citation (le relevé et les écritures du brouillon, `send-email`, `superpdp-emit`,
-- `enregistrer_facture`) la posent dans leur dossier et passent la garde comme tout auteur ; la porte ne juge que sous la RLS
-- (elle laisse passer le rôle des Edge Functions). La restauration réinsère les lignes citées d'un dossier avant ce qui les cite,
-- sous l'identifiant d'origine du dossier : elle passe la garde. Restent hors de la garde, par construction : les couples dont
-- l'écriture directe est fermée (les fonctions qui les écrivent, éprouvées par objetsDAilleurs.sql) et ceux qu'une garde d'hier
-- refuse déjà (l'essai les dit « refusé » ou « non éprouvable » et pourquoi).
--
-- COMMENT ELLE S'APPLIQUE : aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction
-- remplacée — PAR L'OUTIL, APRÈS `citations_dans_leur_dossier`.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_ecr_bien bigint; v_ecr_mouvement bigint; v_ecr_piece bigint; v_ecr_vehicule bigint;
  v_mail_devis bigint; v_mail_facture bigint; v_evenement bigint; v_origine bigint;
  v_bien_piece bigint; v_emprunt bigint; v_supplement bigint;
begin
  if to_regprocedure('public.garder_citation_entre_dossiers()') is not null
     or to_regprocedure('public.garder_dossier_d_un_objet_cite_entre_dossiers()') is not null
     or exists (select 1 from pg_catalog.pg_trigger t
                 where not t.tgisinternal
                   and t.tgname in ('ecritures_brouillon_tient_sa_citation_immobilisation', 'ecritures_brouillon_tient_sa_citation_ligne_bancaire',
                                    'ecritures_brouillon_tient_sa_citation_piece', 'ecritures_brouillon_tient_sa_citation_vehicule',
                                    'emails_envoyes_tient_sa_citation_devis', 'emails_envoyes_tient_sa_citation_facture',
                                    'facture_superpdp_events_tient_sa_citation_facture', 'factures_emises_tient_sa_citation_facture_origine',
                                    'immobilisations_tient_sa_citation_piece', 'lignes_bancaires_tient_sa_citation_emprunt',
                                    'supplements_tient_sa_citation_facture', 'immobilisations_vers_un_autre_dossier',
                                    'lignes_bancaires_vers_un_autre_dossier', 'vehicules_vers_un_autre_dossier',
                                    'devis_vers_un_autre_dossier', 'emprunts_vers_un_autre_dossier', 'emails_envoyes_vers_un_autre_dossier')) then
    raise exception 'CATDOS2-Q1 : la garde des citations entre dossiers est déjà en base : cette migration ne se rejoue pas.';
  end if;
  -- CATDOS-Q1 d'abord : ses deux gardes et ses onze déclencheurs.
  if to_regprocedure('public.garder_citation_dans_son_dossier()') is null
     or to_regprocedure('public.garder_dossier_d_un_objet_cite()') is null
     or (select count(*) from pg_catalog.pg_trigger t
          where not t.tgisinternal
            and t.tgfoid in (to_regprocedure('public.garder_citation_dans_son_dossier()'), to_regprocedure('public.garder_dossier_d_un_objet_cite()'))) <> 11 then
    raise exception 'CATDOS2-Q1 : la migration citations_dans_leur_dossier (CATDOS-Q1) n''est pas en base : elle s''applique d''abord.';
  end if;
  if (select count(*) from information_schema.columns
       where table_schema = 'public'
         and (table_name, column_name) in (('ecritures_brouillon', 'immobilisation_id'), ('ecritures_brouillon', 'ligne_bancaire_id'),
                                           ('ecritures_brouillon', 'piece_id'), ('ecritures_brouillon', 'vehicule_id'),
                                           ('ecritures_brouillon', 'dossier_id'), ('emails_envoyes', 'devis_id'),
                                           ('emails_envoyes', 'facture_id'), ('emails_envoyes', 'dossier_id'),
                                           ('facture_superpdp_events', 'facture_id'), ('facture_superpdp_events', 'dossier_id'),
                                           ('factures_emises', 'facture_origine_id'), ('factures_emises', 'dossier_id'),
                                           ('immobilisations', 'piece_id'), ('immobilisations', 'dossier_id'),
                                           ('lignes_bancaires', 'emprunt_id'), ('lignes_bancaires', 'dossier_id'),
                                           ('supplements', 'facture_id'), ('supplements', 'dossier_id'),
                                           ('pieces', 'id'), ('pieces', 'dossier_id'), ('vehicules', 'id'), ('vehicules', 'dossier_id'),
                                           ('devis', 'id'), ('devis', 'dossier_id'), ('emprunts', 'id'), ('emprunts', 'dossier_id'))) <> 26 then
    raise exception 'CATDOS2-Q1 : une colonne que la garde lit manque (les sept tables citantes, les sept tables citées).';
  end if;
  -- La porte d'accès (GARDES-Q1) : sur les quatre tables citantes qui la portent ; pas encore sur les trois autres.
  if to_regprocedure('public.acces_avant_les_gardes()') is null
     or (select count(*) from pg_catalog.pg_trigger t
          where t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal
            and t.tgrelid in ('public.ecritures_brouillon'::regclass, 'public.factures_emises'::regclass,
                              'public.immobilisations'::regclass, 'public.lignes_bancaires'::regclass)) <> 4
     or exists (select 1 from pg_catalog.pg_trigger t
                 where t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal
                   and t.tgrelid in ('public.emails_envoyes'::regclass, 'public.facture_superpdp_events'::regclass,
                                     'public.supplements'::regclass)) then
    raise exception 'CATDOS2-Q1 : la porte d''accès n''est pas dans l''état attendu (sur quatre tables citantes, pas encore sur emails_envoyes, facture_superpdp_events, supplements).';
  end if;
  -- Aucune ligne ne cite ce qui appartient à un autre dossier (le relevé de zéro ligne fautive).
  select count(*) into v_ecr_bien from public.ecritures_brouillon e join public.immobilisations x on x.id = e.immobilisation_id
   where x.dossier_id is distinct from e.dossier_id;
  select count(*) into v_ecr_mouvement from public.ecritures_brouillon e join public.lignes_bancaires x on x.id = e.ligne_bancaire_id
   where x.dossier_id is distinct from e.dossier_id;
  select count(*) into v_ecr_piece from public.ecritures_brouillon e join public.pieces x on x.id = e.piece_id
   where x.dossier_id is distinct from e.dossier_id;
  select count(*) into v_ecr_vehicule from public.ecritures_brouillon e join public.vehicules x on x.id = e.vehicule_id
   where x.dossier_id is distinct from e.dossier_id;
  select count(*) into v_mail_devis from public.emails_envoyes e join public.devis x on x.id = e.devis_id
   where x.dossier_id is distinct from e.dossier_id;
  select count(*) into v_mail_facture from public.emails_envoyes e join public.factures_emises x on x.id = e.facture_id
   where x.dossier_id is distinct from e.dossier_id;
  select count(*) into v_evenement from public.facture_superpdp_events e join public.factures_emises x on x.id = e.facture_id
   where x.dossier_id is distinct from e.dossier_id;
  select count(*) into v_origine from public.factures_emises e join public.factures_emises x on x.id = e.facture_origine_id
   where x.dossier_id is distinct from e.dossier_id;
  select count(*) into v_bien_piece from public.immobilisations e join public.pieces x on x.id = e.piece_id
   where x.dossier_id is distinct from e.dossier_id;
  select count(*) into v_emprunt from public.lignes_bancaires e join public.emprunts x on x.id = e.emprunt_id
   where x.dossier_id is distinct from e.dossier_id;
  select count(*) into v_supplement from public.supplements e join public.factures_emises x on x.id = e.facture_id
   where x.dossier_id is distinct from e.dossier_id;
  if v_ecr_bien + v_ecr_mouvement + v_ecr_piece + v_ecr_vehicule + v_mail_devis + v_mail_facture + v_evenement + v_origine
     + v_bien_piece + v_emprunt + v_supplement > 0 then
    raise exception 'CATDOS2-Q1 : des lignes citent ce qui appartient à un autre dossier — écriture du brouillon : % bien(s), % mouvement(s), % pièce(s), % véhicule(s) ; e-mail envoyé : % devis, % facture(s) ; évènement de Super PDP : % ; facture d''origine : % ; pièce d''un bien : % ; emprunt d''un mouvement : % ; facture d''un supplément : %. Les relever et les corriger avant d''appliquer cette migration.',
      v_ecr_bien, v_ecr_mouvement, v_ecr_piece, v_ecr_vehicule, v_mail_devis, v_mail_facture, v_evenement, v_origine,
      v_bien_piece, v_emprunt, v_supplement
      using errcode = '23514';
  end if;
end
$garde$;

-- ══ 1. La garde du citant : ce que la ligne cite est de son dossier ══════════
create function public.garder_citation_entre_dossiers() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  -- Le couple, nommé par le déclencheur (TG_ARGV) : la table et la colonne citantes, chacune ses mots.
  v_couple constant text := tg_table_name || '.' || tg_argv[0];
  v_cite uuid;
  v_avant uuid;
begin
  if v_couple = 'ecritures_brouillon.immobilisation_id' then
    v_cite := new.immobilisation_id;
    if tg_op = 'UPDATE' then v_avant := old.immobilisation_id; end if;
  elsif v_couple = 'ecritures_brouillon.ligne_bancaire_id' then
    v_cite := new.ligne_bancaire_id;
    if tg_op = 'UPDATE' then v_avant := old.ligne_bancaire_id; end if;
  elsif v_couple in ('ecritures_brouillon.piece_id', 'immobilisations.piece_id') then
    v_cite := new.piece_id;
    if tg_op = 'UPDATE' then v_avant := old.piece_id; end if;
  elsif v_couple = 'ecritures_brouillon.vehicule_id' then
    v_cite := new.vehicule_id;
    if tg_op = 'UPDATE' then v_avant := old.vehicule_id; end if;
  elsif v_couple = 'emails_envoyes.devis_id' then
    v_cite := new.devis_id;
    if tg_op = 'UPDATE' then v_avant := old.devis_id; end if;
  elsif v_couple in ('emails_envoyes.facture_id', 'facture_superpdp_events.facture_id', 'supplements.facture_id') then
    v_cite := new.facture_id;
    if tg_op = 'UPDATE' then v_avant := old.facture_id; end if;
  elsif v_couple = 'factures_emises.facture_origine_id' then
    v_cite := new.facture_origine_id;
    if tg_op = 'UPDATE' then v_avant := old.facture_origine_id; end if;
  elsif v_couple = 'lignes_bancaires.emprunt_id' then
    v_cite := new.emprunt_id;
    if tg_op = 'UPDATE' then v_avant := old.emprunt_id; end if;
  else
    raise exception 'CATDOS2-Q1 : la garde des citations entre dossiers est posée sur un couple qu''elle ne connaît pas.';
  end if;
  -- Une mise à jour qui ne change ni la citation ni le dossier ne se rejuge pas (la clause WHEN écarte déjà une ligne qui ne
  -- cite rien).
  if tg_op = 'UPDATE' and v_cite is not distinct from v_avant and new.dossier_id is not distinct from old.dossier_id then
    return new;
  end if;
  -- Ce qui est cité est du dossier de la ligne ; il ne change jamais de dossier (la seconde garde ci-dessous, SECU4-Q2 pour la
  -- pièce, `garder_factures_validees` pour la facture). Un identifiant inconnu se refuse sous les mêmes mots : la garde tire
  -- avant la clé étrangère, et ne dit rien de ce qui n'est pas au dossier.
  if tg_argv[0] = 'immobilisation_id' then
    perform 1 from public.immobilisations x where x.id = v_cite and x.dossier_id = new.dossier_id;
  elsif tg_argv[0] = 'ligne_bancaire_id' then
    perform 1 from public.lignes_bancaires x where x.id = v_cite and x.dossier_id = new.dossier_id;
  elsif tg_argv[0] = 'piece_id' then
    perform 1 from public.pieces x where x.id = v_cite and x.dossier_id = new.dossier_id;
  elsif tg_argv[0] = 'vehicule_id' then
    perform 1 from public.vehicules x where x.id = v_cite and x.dossier_id = new.dossier_id;
  elsif tg_argv[0] = 'devis_id' then
    perform 1 from public.devis x where x.id = v_cite and x.dossier_id = new.dossier_id;
  elsif tg_argv[0] = 'emprunt_id' then
    perform 1 from public.emprunts x where x.id = v_cite and x.dossier_id = new.dossier_id;
  else
    perform 1 from public.factures_emises x where x.id = v_cite and x.dossier_id = new.dossier_id;
  end if;
  if found then
    return new;
  end if;
  if v_couple = 'ecritures_brouillon.immobilisation_id' then
    raise exception 'Le bien d''une écriture est un bien de son dossier.' using errcode = '23514';
  elsif v_couple = 'ecritures_brouillon.ligne_bancaire_id' then
    raise exception 'Le mouvement d''une écriture est un mouvement de son dossier.' using errcode = '23514';
  elsif v_couple = 'ecritures_brouillon.piece_id' then
    raise exception 'La pièce d''une écriture est une pièce de son dossier.' using errcode = '23514';
  elsif v_couple = 'ecritures_brouillon.vehicule_id' then
    raise exception 'Le véhicule d''une écriture est un véhicule de son dossier.' using errcode = '23514';
  elsif v_couple = 'emails_envoyes.devis_id' then
    raise exception 'Le devis d''un e-mail envoyé est un devis de son dossier.' using errcode = '23514';
  elsif v_couple = 'emails_envoyes.facture_id' then
    raise exception 'La facture d''un e-mail envoyé est une facture de son dossier.' using errcode = '23514';
  elsif v_couple = 'facture_superpdp_events.facture_id' then
    raise exception 'La facture d''un évènement de Super PDP est une facture de son dossier.' using errcode = '23514';
  elsif v_couple = 'factures_emises.facture_origine_id' then
    raise exception 'La facture d''origine d''une facture est une facture de son dossier.' using errcode = '23514';
  elsif v_couple = 'immobilisations.piece_id' then
    raise exception 'La pièce d''un bien est une pièce de son dossier.' using errcode = '23514';
  elsif v_couple = 'lignes_bancaires.emprunt_id' then
    raise exception 'L''emprunt d''un mouvement est un emprunt de son dossier.' using errcode = '23514';
  end if;
  raise exception 'La facture d''un supplément est une facture de son dossier.' using errcode = '23514';
end
$$;

comment on function public.garder_citation_entre_dossiers() is
  'CATDOS2-Q1 : ce qu''une ligne cite est de son dossier (23514) — le bien, le mouvement, la pièce et le véhicule d''une écriture du brouillon ; le devis et la facture d''un e-mail envoyé ; la facture d''un évènement de Super PDP et d''un supplément ; la facture d''origine d''une facture ; la pièce d''un bien ; l''emprunt d''un mouvement. La colonne en argument du déclencheur ; un identifiant inconnu se refuse sous les mêmes mots. Sœur de garder_citation_dans_son_dossier (CATDOS-Q1).';

revoke all on function public.garder_citation_entre_dossiers() from public, anon, authenticated, service_role;

-- ══ 2. La garde du cité : il ne change pas de dossier ══════════
create function public.garder_dossier_d_un_objet_cite_entre_dossiers() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  -- La clause WHEN : la ligne change de dossier. Rien n'est lu : la règle ne dépend de rien d'autre, et une ligne citée ailleurs
  -- resterait où elle est.
  if tg_table_name = 'immobilisations' then
    raise exception 'Un bien reste dans son dossier : il ne change pas de dossier.' using errcode = '23514';
  elsif tg_table_name = 'lignes_bancaires' then
    raise exception 'Un mouvement reste dans son dossier : il ne change pas de dossier.' using errcode = '23514';
  elsif tg_table_name = 'vehicules' then
    raise exception 'Un véhicule reste dans son dossier : il ne change pas de dossier.' using errcode = '23514';
  elsif tg_table_name = 'devis' then
    raise exception 'Un devis reste dans son dossier : il ne change pas de dossier.' using errcode = '23514';
  elsif tg_table_name = 'emails_envoyes' then
    raise exception 'Un e-mail envoyé reste dans son dossier : il ne change pas de dossier.' using errcode = '23514';
  end if;
  raise exception 'Un emprunt reste dans son dossier : il ne change pas de dossier.' using errcode = '23514';
end
$$;

comment on function public.garder_dossier_d_un_objet_cite_entre_dossiers() is
  'CATDOS2-Q1 : un bien (immobilisations), un mouvement (lignes_bancaires), un véhicule (vehicules), un devis (devis), un e-mail envoyé (emails_envoyes) ou un emprunt (emprunts) ne change pas de dossier, pour tout auteur (23514). Ne lit rien. Sœur de garder_dossier_d_un_objet_cite (CATDOS-Q1).';

revoke all on function public.garder_dossier_d_un_objet_cite_entre_dossiers() from public, anon, authenticated, service_role;

-- ══ 3. La porte d'accès sur les trois tables citantes qui ne la portent pas, en clair ══════════
create trigger _acces_avant_les_gardes before insert or update on public.emails_envoyes for each row execute function public.acces_avant_les_gardes();
create trigger _acces_avant_les_gardes before insert or update on public.facture_superpdp_events for each row execute function public.acces_avant_les_gardes();
create trigger _acces_avant_les_gardes before insert or update on public.supplements for each row execute function public.acces_avant_les_gardes();

-- ══ 4. Les onze déclencheurs du citant ══════════
create trigger ecritures_brouillon_tient_sa_citation_immobilisation
  before insert or update of immobilisation_id, dossier_id on public.ecritures_brouillon
  for each row when (new.immobilisation_id is not null)
  execute function public.garder_citation_entre_dossiers('immobilisation_id');
create trigger ecritures_brouillon_tient_sa_citation_ligne_bancaire
  before insert or update of ligne_bancaire_id, dossier_id on public.ecritures_brouillon
  for each row when (new.ligne_bancaire_id is not null)
  execute function public.garder_citation_entre_dossiers('ligne_bancaire_id');
create trigger ecritures_brouillon_tient_sa_citation_piece
  before insert or update of piece_id, dossier_id on public.ecritures_brouillon
  for each row when (new.piece_id is not null)
  execute function public.garder_citation_entre_dossiers('piece_id');
create trigger ecritures_brouillon_tient_sa_citation_vehicule
  before insert or update of vehicule_id, dossier_id on public.ecritures_brouillon
  for each row when (new.vehicule_id is not null)
  execute function public.garder_citation_entre_dossiers('vehicule_id');
create trigger emails_envoyes_tient_sa_citation_devis
  before insert or update of devis_id, dossier_id on public.emails_envoyes
  for each row when (new.devis_id is not null)
  execute function public.garder_citation_entre_dossiers('devis_id');
create trigger emails_envoyes_tient_sa_citation_facture
  before insert or update of facture_id, dossier_id on public.emails_envoyes
  for each row when (new.facture_id is not null)
  execute function public.garder_citation_entre_dossiers('facture_id');
create trigger facture_superpdp_events_tient_sa_citation_facture
  before insert or update of facture_id, dossier_id on public.facture_superpdp_events
  for each row when (new.facture_id is not null)
  execute function public.garder_citation_entre_dossiers('facture_id');
create trigger factures_emises_tient_sa_citation_facture_origine
  before insert or update of facture_origine_id, dossier_id on public.factures_emises
  for each row when (new.facture_origine_id is not null)
  execute function public.garder_citation_entre_dossiers('facture_origine_id');
create trigger immobilisations_tient_sa_citation_piece
  before insert or update of piece_id, dossier_id on public.immobilisations
  for each row when (new.piece_id is not null)
  execute function public.garder_citation_entre_dossiers('piece_id');
create trigger lignes_bancaires_tient_sa_citation_emprunt
  before insert or update of emprunt_id, dossier_id on public.lignes_bancaires
  for each row when (new.emprunt_id is not null)
  execute function public.garder_citation_entre_dossiers('emprunt_id');
create trigger supplements_tient_sa_citation_facture
  before insert or update of facture_id, dossier_id on public.supplements
  for each row when (new.facture_id is not null)
  execute function public.garder_citation_entre_dossiers('facture_id');

-- ══ 5. Les cinq déclencheurs du cité ══════════
create trigger immobilisations_vers_un_autre_dossier
  before update of dossier_id on public.immobilisations
  for each row when (old.dossier_id is distinct from new.dossier_id)
  execute function public.garder_dossier_d_un_objet_cite_entre_dossiers();
create trigger lignes_bancaires_vers_un_autre_dossier
  before update of dossier_id on public.lignes_bancaires
  for each row when (old.dossier_id is distinct from new.dossier_id)
  execute function public.garder_dossier_d_un_objet_cite_entre_dossiers();
create trigger vehicules_vers_un_autre_dossier
  before update of dossier_id on public.vehicules
  for each row when (old.dossier_id is distinct from new.dossier_id)
  execute function public.garder_dossier_d_un_objet_cite_entre_dossiers();
create trigger devis_vers_un_autre_dossier
  before update of dossier_id on public.devis
  for each row when (old.dossier_id is distinct from new.dossier_id)
  execute function public.garder_dossier_d_un_objet_cite_entre_dossiers();
create trigger emprunts_vers_un_autre_dossier
  before update of dossier_id on public.emprunts
  for each row when (old.dossier_id is distinct from new.dossier_id)
  execute function public.garder_dossier_d_un_objet_cite_entre_dossiers();
-- L'e-mail envoyé, que cite la relance d'une demande par e-mail (`relances_demandes.email_id`, B2 et B3b, préparées) : posée
-- quelle que soit leur présence, pour que l'ordre des collages n'ouvre aucune fenêtre (REPET5-Q1, 02/12/2026).
create trigger emails_envoyes_vers_un_autre_dossier
  before update of dossier_id on public.emails_envoyes
  for each row when (old.dossier_id is distinct from new.dossier_id)
  execute function public.garder_dossier_d_un_objet_cite_entre_dossiers();

-- ══ 6. La garde de fin : les corps posés, leurs droits, les déclencheurs, leur ordre ══════════
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.garder_citation_entre_dossiers()')) is distinct from 'd867509a970796e384839a7b59d27bbf'
     or (select not p.prosecdef or p.proconfig is distinct from array['search_path=public'] from pg_catalog.pg_proc p
          where p.oid = to_regprocedure('public.garder_citation_entre_dossiers()'))
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
          where p.oid = to_regprocedure('public.garder_dossier_d_un_objet_cite_entre_dossiers()')) is distinct from 'f6693a822c032060a243759d7f47c463'
     or (select p.prosecdef or p.proconfig is distinct from array['search_path=""'] from pg_catalog.pg_proc p
          where p.oid = to_regprocedure('public.garder_dossier_d_un_objet_cite_entre_dossiers()'))
     or has_function_privilege('anon', 'public.garder_citation_entre_dossiers()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_citation_entre_dossiers()', 'execute')
     or has_function_privilege('service_role', 'public.garder_citation_entre_dossiers()', 'execute')
     or has_function_privilege('anon', 'public.garder_dossier_d_un_objet_cite_entre_dossiers()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_dossier_d_un_objet_cite_entre_dossiers()', 'execute')
     or has_function_privilege('service_role', 'public.garder_dossier_d_un_objet_cite_entre_dossiers()', 'execute') then
    raise exception 'CATDOS2-Q1 : les gardes n''ont pas le corps ou les droits de cette migration : rien n''est appliqué.';
  end if;
  if (select count(*) from pg_catalog.pg_trigger t
       where not t.tgisinternal and t.tgenabled = 'O'
         and ((t.tgfoid = to_regprocedure('public.garder_citation_entre_dossiers()')
               and t.tgrelid in ('public.ecritures_brouillon'::regclass, 'public.emails_envoyes'::regclass,
                                 'public.facture_superpdp_events'::regclass, 'public.factures_emises'::regclass,
                                 'public.immobilisations'::regclass, 'public.lignes_bancaires'::regclass, 'public.supplements'::regclass))
              or (t.tgfoid = to_regprocedure('public.garder_dossier_d_un_objet_cite_entre_dossiers()')
                  and t.tgrelid in ('public.immobilisations'::regclass, 'public.lignes_bancaires'::regclass, 'public.vehicules'::regclass,
                                    'public.devis'::regclass, 'public.emprunts'::regclass, 'public.emails_envoyes'::regclass))
              or (t.tgname = '_acces_avant_les_gardes'
                  and t.tgrelid in ('public.emails_envoyes'::regclass, 'public.facture_superpdp_events'::regclass,
                                    'public.supplements'::regclass)))) <> 20 then
    raise exception 'CATDOS2-Q1 : les vingt déclencheurs ne sont pas ceux de cette migration : rien n''est appliqué.';
  end if;
  -- La porte tire la première des BEFORE de chaque table citante ; le citant, après toute autre garde de sa table que celle du
  -- cité ; la garde du cité, la dernière des BEFORE de sa table.
  if exists (select 1 from pg_catalog.pg_trigger t
              where not t.tgisinternal and t.tgfoid = to_regprocedure('public.garder_citation_entre_dossiers()')
                and (select min(u.tgname collate "C") from pg_catalog.pg_trigger u
                      where u.tgrelid = t.tgrelid and not u.tgisinternal and (u.tgtype & 2) = 2) is distinct from '_acces_avant_les_gardes')
     or exists (select 1 from pg_catalog.pg_trigger t
                 where not t.tgisinternal and t.tgfoid = to_regprocedure('public.garder_dossier_d_un_objet_cite_entre_dossiers()')
                   and (select max(u.tgname collate "C") from pg_catalog.pg_trigger u
                         where u.tgrelid = t.tgrelid and not u.tgisinternal and (u.tgtype & 2) = 2) is distinct from t.tgname)
     or exists (select 1 from pg_catalog.pg_trigger t join pg_catalog.pg_trigger u on u.tgrelid = t.tgrelid
                 where not t.tgisinternal and t.tgfoid = to_regprocedure('public.garder_citation_entre_dossiers()')
                   and not u.tgisinternal and (u.tgtype & 2) = 2 and u.tgname collate "C" > t.tgname collate "C"
                   and u.tgname not like '%vers_un_autre_dossier' and u.tgname not like '%tient_sa_citation_%'
                   and u.tgname not like 'ecritures_brouillon_vente_facturee%') then
    raise exception 'CATDOS2-Q1 : l''ordre des déclencheurs n''est pas celui de cette migration (la porte d''abord, le citant après les gardes d''hier, la garde du cité en dernier) : rien n''est appliqué.';
  end if;
end
$fin$;

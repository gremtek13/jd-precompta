-- L'EMPREINTE DU FICHIER D'UN RELEVÉ IMPORTÉ, GARDÉE AVEC SON CONTRÔLE (BANQUENEUF4-Q1 (A), réponse du cabinet du 27/12/2026). La
-- préparée n° 191 `empreinte_du_fichier_d_un_releve`, préparée le 28/12/2026 sur une copie de réplique égale à la production (338
-- migrations, la dernière : 20261227085430 `caisse_hors_des_pieces_reglees_par_le_releve`), PAS APPLIQUÉE. Rien ne se détruit : une
-- colonne nullable s'ajoute, avec la contrainte de sa forme ; aucune ligne, aucune fonction, aucune policy, aucun droit ne change, et
-- le texte ne porte aucun mot de suppression : elle passe par l'outil (`apply_migration`), sur l'accord du cabinet (la fiche
-- BANQUENEUF4-migration). L'essai : supabase/essais/empreinteDuFichierDUnReleve.sql. Le retour :
-- supabase/preparees/retour/20261228191100_retour_empreinte_du_fichier_d_un_releve.sql (à coller : il retire la colonne, et les
-- empreintes gardées depuis avec elle).
--
-- LE CONSTAT (BANQUENEUF3-Q1 (A), écrite le 25/12/2026). La piste d'audit du solde d'ouverture d'un compte bancaire ajouté cite le
-- relevé dont la base a lu le solde initial : sa période et son solde initial, lus en base (`controles_releves_bancaires`). Elle ne
-- cite pas l'empreinte de son fichier : le contrôle ne garde que le nom du fichier (`source_fichier`), et aucune colonne ne relie un
-- contrôle à un fichier déposé. La piste écrit « empreinte de son fichier non gardée par la base » (src/lib/soldeDOuvertureDesExports.ts).
--
-- LA RÉPONSE DU CABINET (A) : « Garder l'empreinte à l'import (une migration à préparer, non destructive) ; les relevés d'avant restent
-- « non gardée ». »
--
-- CE QU'ELLE POSE.
-- 1. `controles_releves_bancaires.empreinte_du_fichier`, texte NULLABLE : le SHA-256 du fichier du relevé, en soixante-quatre chiffres
--    hexadécimaux minuscules (la forme de `pieces.storage_hash`, que l'application calcule de même, `hashFichier`), sous la contrainte
--    `controles_releves_bancaires_empreinte_du_fichier` — toute autre forme se refuse (23514) ; nulle, rien n'est affirmé.
-- 2. Son commentaire.
--
-- QUI L'ÉCRIT : l'application, à l'import d'un relevé par fichier (CSV, OFX, QIF ou PDF, onglet Banque), dans l'upsert même qui écrit
-- le contrôle (`enregistrerControleReleve`, src/lib/controlesReleves.ts) : l'empreinte des octets que l'aperçu a lus — le fichier
-- choisi, ou le relevé classé dans les documents, téléchargé du stockage. Le drapeau `EMPREINTE_DU_RELEVE_PREVUE`
-- (src/lib/empreinteDuReleve.ts) baissé, la colonne n'est jamais nommée, et l'écriture reste celle d'hier, à l'octet. Levé, elle est
-- toujours nommée, nulle comprise : réimporter un fichier sous le même nom remplace son contrôle ET son empreinte, comme sa convention
-- (REL-BQ1-Q3) ; une empreinte que le navigateur n'a pas calculée part nulle, jamais devinée.
--
-- RIEN DE RÉTROACTIF : les contrôles d'avant restent sans empreinte (aucun fichier ne leur est relié : celui qu'un import a lu n'est
-- pas forcément au dossier), et la piste les dit « non gardée », comme aujourd'hui. La migration ne lit ni n'écrit aucune ligne.
--
-- QUI LA LIT : le cabinet du dossier (la policy `controles_releves_bancaires_all`), et le client « Banque » (la policy de lecture
-- `controles_releves_bancaires_lecture_banque`, qui rend la ligne entière) : une empreinte de son propre relevé, qui ne dit rien de
-- son contenu. Aucune policy ne change, et aucune colonne n'est écrite par le client (il ne lit que).
--
-- CE QU'ELLE NE CHANGE PAS. Aucune fonction : ni `ecrire_solde_d_ouverture` (la préparée n° 69, qui lit le solde initial d'un
-- contrôle), ni `retirer_import_de_releve` (la préparée n° 128, qui retire un contrôle avec ses mouvements : l'empreinte part avec
-- lui, et sa trace ne la garde pas), ni `couverture_du_releve`, ni `poser_compte_bancaire`. La sauvegarde recopie la table ligne
-- entière (`select('*')`, src/lib/sauvegarde.ts) : la colonne s'y porte d'elle-même, et la restauration la réinsère ; le plan ne
-- change pas. Elle se colle avant ou après la 69 et la 128, dans n'importe quel ordre : aucune des deux ne nomme la colonne.
--
-- CE QUE LA POSE VERROUILLE : la table, en ACCESS EXCLUSIVE, le temps d'ajouter une colonne sans défaut et de juger sa contrainte
-- sur des lignes toutes nulles (quelques millisecondes ; 45 contrôles en production le 25/12/2026). Le délai d'attente d'un verrou
-- (trois secondes, la règle des n° 58 et 60) est posé en premier : au-delà, la pose échoue entière, et se rejoue à un moment calme.

-- ══ 0. La garde de tête : la table telle que la migration la suppose, la colonne pas encore là ══
do $garde$
begin
  perform set_config('lock_timeout', '3s', true);
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
               and a.attname = 'empreinte_du_fichier' and not a.attisdropped) then
    raise exception 'La migration empreinte_du_fichier_d_un_releve est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.controles_releves_bancaires') is null
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                      and a.attname = 'source_fichier' and not a.attisdropped)
     or not exists (select 1 from pg_constraint c where c.conrelid = 'public.controles_releves_bancaires'::regclass
                      and c.conname = 'controles_releves_bancaires_fichier_unique' and c.contype = 'u') then
    raise exception 'empreinte_du_fichier_d_un_releve : la table des contrôles de relevé, son nom de fichier ou son unique (dossier_id, source_fichier), que l''import vise, manque : relire la base.';
  end if;
end
$garde$;

-- ══ 1. La colonne et sa forme ══
alter table public.controles_releves_bancaires add column empreinte_du_fichier text
  constraint controles_releves_bancaires_empreinte_du_fichier check (empreinte_du_fichier ~ '^[0-9a-f]{64}$');

comment on column public.controles_releves_bancaires.empreinte_du_fichier is
  'BANQUENEUF4-Q1 (A), préparée n° 191 : le SHA-256 du fichier du relevé (soixante-quatre chiffres hexadécimaux minuscules), posé par l''application à l''import, dans l''upsert du contrôle (src/lib/controlesReleves.ts) ; réimporter le même nom le remplace. Nulle : le contrôle d''avant la migration, ou une empreinte que le navigateur n''a pas calculée — jamais devinée. La piste d''audit du solde d''ouverture d''un compte ajouté la cite (src/lib/soldeDOuvertureDesExports.ts).';

-- ══ 2. La garde de fin : ce qu'elle a posé, relu ══
do $fin$
begin
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                   and a.attname = 'empreinte_du_fichier' and not a.attisdropped and not a.attnotnull and not a.atthasdef
                   and a.atttypid = 'text'::regtype and a.attgenerated = '') then
    raise exception 'empreinte_du_fichier_d_un_releve : la colonne n''est pas celle de la migration (un texte nullable, sans défaut, ordinaire).';
  end if;
  if (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.controles_releves_bancaires'::regclass and c.conname = 'controles_releves_bancaires_empreinte_du_fichier')
     is distinct from 'CHECK ((empreinte_du_fichier ~ ''^[0-9a-f]{64}$''::text))' then
    raise exception 'empreinte_du_fichier_d_un_releve : la contrainte de la forme n''est pas celle de la migration.';
  end if;
  if exists (select 1 from public.controles_releves_bancaires k where k.empreinte_du_fichier is not null) then
    raise exception 'empreinte_du_fichier_d_un_releve : un contrôle porte déjà une empreinte, que rien n''a pu poser : rien n''est rétroactif.';
  end if;
  if col_description('public.controles_releves_bancaires'::regclass,
       (select a.attnum from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
          and a.attname = 'empreinte_du_fichier')::integer) is null then
    raise exception 'empreinte_du_fichier_d_un_releve : la colonne est sans son commentaire.';
  end if;
end
$fin$;

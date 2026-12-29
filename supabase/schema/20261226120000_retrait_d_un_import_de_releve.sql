-- LE RETRAIT D'UN IMPORT DE RELEVÉ : SES MOUVEMENTS LIBRES ET SON CONTRÔLE S'IL EN A UN, D'UN SEUL GESTE (IMPORT-COMPTE-Q1 (A),
-- réponse du cabinet du 25/12/2026 ; IMPORT-COMPTE-Q2 (A), du 27/12/2026 : l'import fait sans contrôle de solde aussi ;
-- RETRAITIMPORT-Q6 (A), du 28/12/2026 : l'import sans contrôle désigné par son LOT). La préparée n° 128, préparée le 25/12/2026 sur
-- une copie de réplique (334), étendue le 28/12/2026 sur une copie de réplique (338), reprise le 28/12/2026 sur une copie de réplique
-- égale à la production (340 migrations, la dernière : 20261228102809), dont les corps des fonctions qu'elle lit ou qu'elle suppose
-- sont ceux de la production, à l'empreinte relue ce jour.
--
-- LE CONSTAT (outils/repetition/importsEnBase.mts, cas 6d, sur une réplique). Dans un dossier à deux comptes bancaires, un relevé
-- importé sous le mauvais compte ne se répare pas : ses mouvements se retirent un à un, mais son contrôle de solde
-- (`controles_releves_bancaires`, unique par (dossier_id, source_fichier)) reste sous ce compte, et aucun chemin de l'application ne
-- le retire ; le même fichier se refuse alors sous le bon compte (l'écran, `refusDuNomDuFichier` ; la base, `poser_compte_bancaire`,
-- 23514), et la seule issue est de renommer le fichier.
--
-- Le même défaut, sans contrôle (IMPORT-COMPTE-Q2) : un relevé importé sous « Je n'ai pas ce solde » n'écrit aucun contrôle ; importé
-- sous le mauvais compte, aucun geste de l'application ne retire ses mouvements (le remède du relevé ne s'offre que sous un relevé
-- contrôlé qui ne tient plus), et ils retiennent le même fichier sous le bon compte (l'écran ; la base refuse son contrôle).
--
-- Et sous un même nom (RETRAITIMPORT-Q6, la relecture du 28/12/2026) : une banque qui nomme chaque export pareil — « releve.csv » de
-- mars importé avec ses soldes sous le mauvais compte, puis « releve.csv » d'avril importé sans ses soldes sous ce même compte —
-- faisait de l'import d'avril une part du relevé de mars, que le retrait de mars refusait (« Retirez d'abord ce mouvement, dans
-- l'onglet Banque » : ce geste n'existe pas) ; et plusieurs imports sans soldes d'un même nom ne faisaient qu'un import, qui partait
-- entier.
--
-- LES RÉPONSES DU CABINET : « Offrir « Retirer cet import » (mouvements libres et contrôle), par une fonction en base à préparer »
-- (IMPORT-COMPTE-Q1 (A)) ; « Étendre la 128 à l'import sans contrôle, avant son collage » (IMPORT-COMPTE-Q2 (A)) ; garder le refus d'un
-- relevé dont dépend le suivant (Q3 (A)) et celui d'une précision ou d'une pièce proposée qui attend (Q4 (A), REMEDE-PROP-Q1 (A) : une
-- proposition écartée ne retient pas) ; garder le nom du fichier dans la trace (RETRAITIMPORT-Q5 (A)) ; « Retirer un import sans soldes
-- par son lot : chacun se retire seul, celui-ci compris » (RETRAITIMPORT-Q6 (A)).
--
-- CE QU'ELLE POSE.
-- 1. La fonction `retirer_import_de_releve(dossier, compte, nom du fichier, contrôle, lot, début lu, fin lue, mouvements lus)`
--    (`security definer`), le cabinet du dossier seul (`admin_du_dossier`, avant toute lecture ; jamais le client), tout ou rien.
--    L'IMPORT est désigné de deux façons, jamais des deux à la fois :
--    - un relevé CONTRÔLÉ, par son contrôle (celui que l'écran a lu, par son identifiant) : ses mouvements sont ceux de son compte
--      qui portent son nom de fichier (`lignes_bancaires.source_fichier`, la seule marque qu'un import laisse sur un mouvement ;
--      aucune colonne ne lie un mouvement à son contrôle), toutes dates ;
--    - un import SANS contrôle (un fichier importé sans ses soldes), par son LOT : l'instant d'insertion commun à ses mouvements
--      (`lignes_bancaires.created_at`, `not null default now()` : `now()` est l'instant du début de la transaction, le même pour
--      chaque ligne qu'une instruction insère, et l'import d'un fichier est UNE insertion de PostgREST, une transaction —
--      src/pages/dossier/BanqueTab.tsx, `handleImport` et `handleImportPdfRows`) ; ses mouvements sont ceux de son compte qui portent
--      son nom ET cet instant, et sa période lue, leur premier et leur dernier jour. Un lot dont un jour tombe dans la période du
--      contrôle de son nom sous ce compte est de ce relevé (l'écran le liste avec lui), jamais un import à part.
--    Elle retire les mouvements, et le contrôle s'il y en a un, sous les verrous des fonctions du relevé (le verrou partagé de la
--    validation, puis la ligne du compte — deux retraits du même compte se suivent, et un import vers lui attend —, puis la ligne du
--    contrôle, celui de l'import ou celui de son nom, puis celles des mouvements de son nom, tous lots, dans l'ordre de leurs
--    identifiants). Elle refuse en 23514, dans cet ordre, aux mots que l'écran redit avant le clic (src/lib/retraitDUnImport.ts) :
--    - un import qui n'est plus celui que l'écran a lu (retiré, réimporté : son compte n'est plus au dossier ; son contrôle a changé
--      de période, ou n'est plus là ; un contrôle ET un lot désignés ensemble ; le nombre de ses mouvements a changé, ou, sans
--      contrôle, leur premier ou leur dernier jour, ou son lot n'a plus aucun mouvement, ou un jour de son lot tombe dans la période
--      du contrôle de son nom sous ce compte — un contrôle apparu depuis la lecture, ou le même fichier repris avec ses soldes) ;
--    - un relevé sans nom de fichier (ses mouvements ne se reconnaissent pas) ;
--    - un relevé reçu de la connexion bancaire (un mouvement à identifiant externe) ;
--    - un relevé dont un jour ou un mouvement tombe dans un exercice VALIDÉ (le gel ; la validation a lu ses soldes) ;
--    - sous un contrôle, un mouvement de son nom entré par un AUTRE import dont aucun mouvement ne tombe dans sa période (relecture
--      adverse du 25/12/2026 : un fichier du même nom, importé sans ses soldes ou d'avant le refus de `refusDuNomDUnAutreReleve`, que
--      ce contrôle ne prouve pas ; le retrait l'emporterait). Cet autre import est un lot, que l'écran liste sur sa ligne et qui se
--      retire seul (RETRAITIMPORT-Q6 (A)) : le refus dit combien de ses mouvements, en combien d'imports, et de les retirer d'abord ;
--    - un mouvement LIÉ, au jugement de la préparée 62 (`garder_suppression_d_un_mouvement_lie`) recopié à la lettre : rapproché ou
--      classé, virement personnel, écrit au brouillon, cité par un encaissement de facture, ventilé, cité par un règlement groupé,
--      associé à un paiement de l'assurance maladie ; le refus dit combien de mouvements le retiennent et nomme le premier ;
--    - un mouvement qui porte une précision ou une pièce proposée qui attend (la cascade les effacerait : plus stricte que la 62,
--      comme le remède du relevé, REL-BQ1-Q10) ; une proposition écartée part avec lui (elle ne se supprime jamais : la retenir
--      fermait le retrait à jamais, relecture adverse du 25/12/2026) ;
--    - un AUTRE relevé contrôlé du même compte qui tient et ne tiendrait plus : par ses mouvements (son import a reconnu, au
--      dédoublonnage, des mouvements de celui-ci) ou par son enchaînement (il lit dans le chaînage avec celui-ci la date de son solde
--      d'ouverture) — jugé par la règle même de `couverture_du_releve`, recopiée (ses CTE de `datees` à `relus`), relue avant et
--      après le retrait, avant toute écriture ; le refus nomme le premier relevé qui ne tiendrait plus. Le contrôle du nom d'un lot
--      qui reste est l'un de ces relevés : le lot n'a aucun jour dans sa période, il tient sans lui.
--    Un mouvement ignoré (« Ignorer », ou une règle « Toujours ignorer ») n'est pas lié (la règle de la 62) : il part avec l'import ;
--    la règle reste, et le jugera de nouveau au prochain import.
--    Puis elle retire les mouvements (les gardes de la suppression jugent encore chacun : le gel, la 62), le contrôle s'il y en a un,
--    vérifie qu'aucun mouvement de ce nom (sans contrôle, de ce lot) ni, sous un contrôle, aucun contrôle de ce nom n'est resté sous
--    ce compte (un mouvement changé à côté, que ses verrous ne tenaient pas), et écrit la trace.
-- 2. La trace, `retraits_d_imports_de_releve` : qui a retiré quel import, quand, et ce que son contrôle disait s'il en avait un — le
--    compte (son identifiant et son libellé, que le retrait d'un compte vidé n'efface pas : aucune clé vers lui), le nom du fichier
--    (RETRAITIMPORT-Q5 (A)), la période, les soldes, la somme et la convention du contrôle — tous nuls pour un import sans contrôle,
--    une contrainte les tenant ensemble —, l'instant du lot retiré (sans contrôle seulement : ce qui le désignait), le nombre de
--    mouvements, leur somme, leurs dates extrêmes, le nombre d'imports qui les ont écrits (leurs instants d'insertion : un, pour un
--    lot), les ignorés. Ni libellé ni montant d'un mouvement : un libellé de crédit nomme qui a payé (JJ1), et la trace n'en a pas
--    besoin. Ses policies : la lecture par le cabinet du dossier seul ; l'insertion par le super-administrateur seul (la
--    restauration). Sa garde (`security definer`) : l'insertion par la fonction (le réglage `jd.retrait_d_import_de_releve` du
--    dossier, posé le temps de l'insertion) ou par le super-administrateur, en 42501 sinon ; aucune réécriture ; aucune suppression
--    hors de celle de son dossier (la cascade), en 23514.
-- 3. La restrictive `deux_facteurs` sur la trace, sous condition que sa fonction existe (le second temps de la double
--    authentification), et la porte `_acces_avant_les_gardes`, posée en clair (la garde est `security definer`, GARDES-Q1).
--
-- LES CHOIX, ET CE QUI EST ÉCARTÉ.
-- - Un relevé contrôlé et ses mouvements ensemble, par le nom de son fichier sous son compte, et toutes leurs dates : un relevé OFX
--   dont le contrôle s'arrête avant le dernier jour (`clotureDuControle`) a des mouvements hors de sa période, et un reste laisserait
--   le nom pris. Un mouvement importé par un AUTRE fichier ne part jamais (son nom diffère), même daté dans la période du relevé.
--   Plusieurs lots du même nom qui ont chacun un jour dans sa période (le même fichier redéposé) sont ce relevé, et partent avec lui
--   (la confirmation dit en combien de fois il est entré) ; un lot du même nom sans aucun jour dans sa période est un autre import,
--   qui se retire d'abord, seul.
-- - Le lot désigné par son instant d'insertion, sans colonne neuve (RETRAITIMPORT-Q6 (A)) : l'instant est déjà sur chaque mouvement,
--   commun aux lignes d'une même insertion, et la restauration d'une sauvegarde le rend tel quel (elle réinsère chaque colonne de la
--   ligne, src/lib/sauvegarde.ts) — les mouvements d'hier ont donc déjà leur lot. Une colonne qui lierait un mouvement à son import
--   (un identifiant d'import) : écartée — l'import n'est pas une fonction (une insertion de PostgREST puis l'upsert du contrôle), les
--   mouvements d'hier n'en auraient pas. L'instant est comparé en `timestamptz`, à la microseconde, jamais en texte ni en heure
--   locale : le fuseau de la session n'y change rien, et l'écran rend à la fonction la chaîne que PostgREST lui a donnée (production le
--   28/12/2026 : 46 noms, chacun d'un seul instant ; un seul instant porte plusieurs noms, « Démonstration », collé en une
--   transaction — le lot est aussi désigné par son nom et son compte, chacun de ces noms reste un import à lui). Deux imports d'un
--   même nom sous un même compte au même instant (une même transaction : seul un script SQL le fait) sont un seul lot : rien ne
--   les distingue, l'écran les liste ensemble, la base compte ce qui part. La connexion bancaire écrit par tranches (plusieurs
--   instants pour une même récupération) : ses mouvements ne se retirent jamais d'ici (le refus « connexion »). L'instant n'est
--   figé par aucune garde (une mise à jour du cabinet peut le récrire, comme les autres colonnes libres d'un mouvement) : le
--   récrire ne déplace que la frontière entre deux lots d'un même nom, chaque refus se juge sur les mouvements qui partent, et un
--   mouvement libre se retire déjà seul (« Retirer ce mouvement »).
-- - Sans contrôle, la base laisse un même nom sous deux comptes (l'écran le refuse) : chacun est un import à part, et seul celui du
--   compte désigné part.
-- - Un relevé du milieu retiré quand le suivant tient grâce à lui : refusé, jamais laissé « ne tient plus » sans le dire (la règle
--   de REMEDE-Q2 (A) : un retrait ne dégrade pas la preuve d'un autre relevé). La couverture (`couverture_du_releve`) se relit
--   ensuite d'elle-même : les mois de ses seuls mouvements ne sont plus couverts tant que le fichier n'est pas réimporté ; la
--   convention gardée des autres contrôles ne change pas (REL-BQ1-Q7, rien de rétroactif) ; un relevé dont la convention se lisait au
--   chaînage avec celui-ci la lirait autrement — c'est le second motif du refus.
-- - Une seconde fonction pour l'import sans contrôle : écartée — elle recopierait chaque refus, et l'écran jugerait deux chemins.
--
-- CE QU'ELLE NE CHANGE PAS. Aucune table existante, aucune fonction existante, aucune policy existante, aucun moteur. Tant que le
-- drapeau de l'application (`RETRAIT_D_UN_IMPORT_PREVU`, src/lib/retraitDUnImport.ts) est baissé, rien n'appelle la fonction, rien
-- ne lit la trace, et la sauvegarde ne la nomme pas.
--
-- À COLLER par le cabinet, dans une transaction, avec sa ligne d'historique (supabase_migrations.schema_migrations : version, nom,
-- texte) : le corps de la fonction SUPPRIME des mouvements et un contrôle (`delete from`), et `apply_migration` attend alors une
-- confirmation qui n'arrive pas (CLAUDE.md, « Quand `apply_migration` attend une confirmation… »). Elle retire, À LA DEMANDE DU
-- CABINET et par ce seul geste, des données : les mouvements libres d'un import et son contrôle s'il en a un (la trace en garde le
-- compte et le nom du fichier, rien de leur contenu). Puis : l'empreinte de l'historique vérifiée, le fichier rangé dans l'export, les trois contrôles de
-- supabase/schema/README.md, son essai (supabase/essais/retraitDUnImportDeReleve.sql, sur une réplique) rejoué sans faute, `rls.sql`
-- rejoué, et le drapeau levé dans le même commit. Son retour (supabase/preparees/retour/20261226120100_retour_retrait_d_un_import_de_releve.sql)
-- retire la fonction, la trace et sa garde : il se colle aussi, le drapeau baissé d'abord.

-- ══ Garde de tête ══ Ce qu'elle suppose de la base, à l'empreinte des corps des fonctions qu'elle appelle ou dont elle recopie la règle.
do $garde$
declare
  v_f text;
begin
  -- Les signatures d'avant (le contrôle seul, 25/12/2026 ; le compte et le nom, 28/12/2026) comptent aussi : une réplique qui en
  -- porte une se refait d'abord.
  if to_regclass('public.retraits_d_imports_de_releve') is not null
     or to_regprocedure('public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer)') is not null
     or to_regprocedure('public.retirer_import_de_releve(uuid, uuid, text, uuid, date, date, integer)') is not null
     or to_regprocedure('public.retirer_import_de_releve(uuid, uuid, date, date, integer)') is not null then
    raise exception 'La migration retrait_d_un_import_de_releve est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.lignes_bancaires') is null or to_regclass('public.controles_releves_bancaires') is null
     or to_regclass('public.comptes_bancaires') is null or to_regclass('public.dossiers') is null
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.justificatifs_proposes'::regclass
                      and a.attname = 'retire_le' and not a.attisdropped) then
    raise exception 'retrait_d_un_import_de_releve : une table dont elle dépend manque (le relevé, ses contrôles, ses comptes, les dossiers, la date du retrait d''une proposition) : relire la base.';
  end if;
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                   and a.attname = 'convention_du_solde' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                   and a.attname = 'compte_bancaire_id' and a.attnotnull and not a.attisdropped) then
    raise exception 'retrait_d_un_import_de_releve : la convention du solde ou le compte d''un contrôle (la n° 55, MCB1) manque : relire la base.';
  end if;
  -- Le lot d'un import (RETRAITIMPORT-Q6 (A)) : l'instant d'insertion d'un mouvement, non nul, que la base pose à `now()` — le même
  -- pour toutes les lignes d'une insertion. Un autre défaut (`clock_timestamp()`, une ligne un instant) ferait de chaque mouvement un lot.
  if not exists (select 1 from pg_attribute a join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
                  where a.attrelid = 'public.lignes_bancaires'::regclass and a.attname = 'created_at' and not a.attisdropped
                    and a.attnotnull and a.atttypid = 'timestamptz'::regtype and pg_get_expr(d.adbin, d.adrelid) = 'now()') then
    raise exception 'retrait_d_un_import_de_releve : l''instant d''insertion d''un mouvement (lignes_bancaires.created_at, non nul, à now()) n''est plus celui qui désigne le lot d''un import : relire la migration contre la base.';
  end if;
  -- Les tables qui citent un mouvement : les sept de la préparée 62, ni plus ni moins (une huitième demanderait son jugement).
  if (select string_agg(c.conrelid::regclass::text || '.' || a.attname, ',' order by c.conrelid::regclass::text collate "C")
        from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
       where c.contype = 'f' and c.confrelid = 'public.lignes_bancaires'::regclass)
     is distinct from 'ecritures_brouillon.ligne_bancaire_id,encaissements_factures.ligne_bancaire_id,justificatifs_proposes.ligne_bancaire_id,paiements_assurance_maladie_mouvements.ligne_bancaire_id,precisions_mouvements.ligne_bancaire_id,reglements_groupes.ligne_bancaire_id,ventilations_bancaires.ligne_bancaire_id' then
    raise exception 'retrait_d_un_import_de_releve : les tables qui citent un mouvement ne sont plus les sept qu''elle juge : relire la migration contre la base.';
  end if;
  -- Les fonctions qu'elle appelle, et celles dont elle recopie ou suppose la règle, à l'empreinte de leur corps (les retours
  -- chariot écartés), relevées le 25/12/2026 en production (20261225111411), relues le 28/12/2026 en production (20261228102809)
  -- et sur la copie de réplique.
  for v_f in select x.f from (values
      ('admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
      ('cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
      ('frontiere_validation(uuid)', '24a04846471ec5e8cdbae6f3b9f4a2e8'),
      ('is_super_admin()', 'a9159138778422a43ba8d8c21240c9bb'),
      ('acces_avant_les_gardes()', 'a9296ffcbe160a66a6c377a1e97cdde8'),
      -- La règle du relevé qui tient, recopiée de `datees` à `relus`.
      ('couverture_du_releve(uuid)', '76d212d379d12db05759647f1114c66c'),
      -- Le jugement d'un mouvement lié, recopié à la lettre ; et le gel, que la suppression rejuge.
      ('garder_suppression_d_un_mouvement_lie()', 'd0c3212937310165f475c64ba933d757'),
      ('garder_mouvement_valide()', 'f10207e741e52cd7684e2b9e5ccd5328'),
      -- Le nom d'un relevé sous son compte : ce qui refuse le fichier sous un autre compte tant que son contrôle reste.
      ('poser_compte_bancaire()', '037c9a107c7f7a2f0f307a489274c54d')) as x(f, empreinte)
    where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || x.f))
          is distinct from x.empreinte
  loop
    raise exception 'La fonction % n''est plus celle que cette migration suppose : relire la migration contre la base avant de l''appliquer.', v_f;
  end loop;
end
$garde$;

-- ══ 1. La trace ══
create table public.retraits_d_imports_de_releve (
  id uuid primary key default gen_random_uuid(),
  dossier_id uuid not null references public.dossiers(id) on delete cascade,
  -- Le compte du contrôle retiré, et son libellé ce jour-là : aucune clé, un compte vidé se retire, la trace le nomme encore.
  compte_bancaire_id uuid not null,
  compte_libelle text not null,
  source_fichier text not null,
  -- Ce que le contrôle disait ; tous nuls pour un import sans contrôle (IMPORT-COMPTE-Q2 (A)), la contrainte `…_controle` les
  -- tenant ensemble.
  periode_debut date,
  periode_fin date,
  solde_initial numeric,
  solde_final numeric,
  somme_mouvements numeric,
  coherent boolean,
  convention_du_solde text,
  controle_cree_le timestamptz,
  -- Sans contrôle, l'instant du lot retiré, qui le désignait (RETRAITIMPORT-Q6 (A)) ; nul sous un contrôle.
  lot_importe_le timestamptz,
  -- Les mouvements retirés : leur nombre, leur somme, leurs dates extrêmes, les imports qui les ont écrits (leurs instants
  -- d'insertion), les ignorés. Ni libellé ni montant d'un mouvement.
  mouvements integer not null,
  somme_des_mouvements numeric not null,
  premier_mouvement date,
  dernier_mouvement date,
  imports integer not null,
  ignores integer not null,
  retire_par uuid not null,
  retire_le timestamptz not null default now(),
  constraint retraits_d_imports_de_releve_comptes check (mouvements >= 0 and imports >= 0 and ignores between 0 and mouvements),
  constraint retraits_d_imports_de_releve_convention check (convention_du_solde in ('matin', 'veille_au_soir')),
  -- Avec un contrôle, ses soldes, sa somme, sa cohérence et sa date, et aucun lot ; sans, rien de lui, son lot, un seul import, et au
  -- moins un mouvement (le lot n'est fait que d'eux).
  constraint retraits_d_imports_de_releve_controle check (
    (controle_cree_le is not null and solde_initial is not null and solde_final is not null and somme_mouvements is not null
      and coherent is not null and lot_importe_le is null)
    or (controle_cree_le is null and solde_initial is null and solde_final is null and somme_mouvements is null and coherent is null
      and convention_du_solde is null and periode_debut is null and periode_fin is null and mouvements > 0
      and lot_importe_le is not null and imports = 1))
);

alter table public.retraits_d_imports_de_releve enable row level security;

comment on table public.retraits_d_imports_de_releve is
  'IMPORT-COMPTE-Q1 et Q2, RETRAITIMPORT-Q6 (A) : la trace de chaque import de relevé retiré par retirer_import_de_releve — le compte et son libellé, le nom du fichier, ce que son contrôle disait (rien, pour un import sans contrôle, dont l''instant du lot), le nombre de mouvements retirés, leur somme et leurs dates extrêmes, qui et quand. Ni libellé ni montant d''un mouvement. Le cabinet du dossier la lit ; seule la fonction l''écrit (la restauration, le super-administrateur).';

-- ══ 2. Ses policies : la lecture par le cabinet du dossier ; l'insertion de la restauration ══
create policy retraits_d_imports_de_releve_lecture on public.retraits_d_imports_de_releve
  for select to authenticated using (public.admin_du_dossier(dossier_id));
create policy retraits_d_imports_de_releve_restauration on public.retraits_d_imports_de_releve
  for insert to authenticated with check (public.is_super_admin());

-- ══ 3. Sa garde ══
create function public.garder_retraits_d_imports_de_releve() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    -- La suppression du dossier emporte ses retraits (la cascade) : le dossier est déjà parti quand elle les atteint.
    if not exists (select 1 from public.dossiers where id = old.dossier_id) then
      return old;
    end if;
    raise exception 'Le retrait d''un import ne se supprime qu''avec son dossier.' using errcode = '23514';
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'Le retrait d''un import ne se réécrit pas.' using errcode = '23514';
  end if;
  -- L'insertion : par retirer_import_de_releve, le temps de la sienne, ou par la restauration (le super-administrateur).
  if current_setting('jd.retrait_d_import_de_releve', true) is distinct from new.dossier_id::text and not public.is_super_admin() then
    raise exception 'Le retrait d''un import ne s''écrit que par retirer_import_de_releve.' using errcode = '42501';
  end if;
  return new;
end
$$;

create trigger retraits_d_imports_de_releve_garde before insert or update or delete on public.retraits_d_imports_de_releve
  for each row execute function public.garder_retraits_d_imports_de_releve();

revoke all on function public.garder_retraits_d_imports_de_releve() from public, anon, authenticated;

comment on function public.garder_retraits_d_imports_de_releve() is
  'IMPORT-COMPTE-Q1 (A) : la trace d''un import retiré ne s''écrit que par retirer_import_de_releve (ou la restauration, le super-administrateur), ne se réécrit pas, et ne part qu''avec son dossier.';

-- ══ 4. La restrictive de la double authentification, sous condition que sa fonction existe ══
do $deux_facteurs$
begin
  if to_regprocedure('public.deux_facteurs_satisfaits()') is not null then
    execute 'create policy deux_facteurs on public.retraits_d_imports_de_releve as restrictive for all to authenticated '
      || 'using ((select public.deux_facteurs_satisfaits())) with check ((select public.deux_facteurs_satisfaits()))';
  end if;
end
$deux_facteurs$;

-- ══ 5. La porte devant les gardes, en clair ══
create trigger _acces_avant_les_gardes before insert or update on public.retraits_d_imports_de_releve
  for each row execute function public.acces_avant_les_gardes();

-- ══ 6. La fonction ══
create function public.retirer_import_de_releve(p_dossier_id uuid, p_compte_bancaire_id uuid, p_source_fichier text,
  p_controle_id uuid, p_lot timestamptz, p_periode_debut_lue date, p_periode_fin_lue date, p_mouvements_lus integer)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_controle public.controles_releves_bancaires;
  v_controle_du_nom public.controles_releves_bancaires;
  v_avec_controle boolean;
  v_compte uuid;
  v_periode text;
  v_hors record;
  v_lots_hors integer;
  v_libelle text;
  v_nom text;
  v_du_nom uuid[];
  v_ids uuid[];
  v_n integer;
  v_frontiere date;
  v_premier date;
  v_dernier date;
  v_somme numeric;
  v_imports integer;
  v_ignores integer;
  v_jour date;
  v_lie record;
  v_cite record;
  v_passe integer;
  v_tenus uuid[];
  v_tenus_avant uuid[];
  v_perdus uuid[];
  v_perdu record;
  v_trace uuid;
begin
  -- 0. L'accès, avant toute lecture : le cabinet du dossier seul, jamais le client.
  if not public.admin_du_dossier(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  -- Les verrous des fonctions du relevé : la validation exclue le temps du retrait (sa frontière ne bouge pas) ; puis le compte de
  -- l'import (un compte ne change pas, `poser_compte_bancaire`), dans l'ordre où le prennent le retrait d'un compte et l'écriture
  -- d'un solde d'ouverture : deux retraits du même compte se suivent (chacun juge les autres relevés sans le premier), et un import
  -- vers ce compte attend (ses insertions le citent : aucun lot neuf n'y entre pendant le retrait) ; puis le contrôle, puis les
  -- mouvements de son nom dans l'ordre de leurs identifiants.
  perform pg_advisory_xact_lock_shared(public.cle_validation(p_dossier_id));
  select c.id into v_compte from public.comptes_bancaires c where c.id = p_compte_bancaire_id and c.dossier_id = p_dossier_id for update;
  -- L'import : sous un contrôle, celui que l'écran a lu, par son identifiant ; sans contrôle, son lot (RETRAITIMPORT-Q6 (A)), et le
  -- contrôle de son nom sous ce compte s'il y en a un, qui reste — il dit seulement si le lot est de ce relevé (un jour dans sa
  -- période), et ne change pas de période pendant le retrait.
  if p_controle_id is not null then
    select * into v_controle from public.controles_releves_bancaires k
     where k.id = p_controle_id and k.dossier_id = p_dossier_id
       for update;
    v_avec_controle := found;
  else
    v_avec_controle := false;
    select * into v_controle_du_nom from public.controles_releves_bancaires k
     where k.dossier_id = p_dossier_id and k.compte_bancaire_id = v_compte and k.source_fichier = p_source_fichier
       for update;
  end if;
  -- Un contrôle désigné : là, de ce compte, de ce nom, de cette période, et sans lot (un import est l'un ou l'autre).
  if v_compte is null
     or (p_controle_id is not null and (p_lot is not null
                              or v_controle.compte_bancaire_id is distinct from v_compte
                              or v_controle.source_fichier is distinct from p_source_fichier
                              or v_controle.periode_debut is distinct from p_periode_debut_lue
                              or v_controle.periode_fin is distinct from p_periode_fin_lue)) then
    raise exception 'Ce relevé n''est plus celui que vous avez lu : il a été retiré ou réimporté depuis. Relisez l''onglet Banque.'
      using errcode = '23514';
  end if;
  v_nom := p_source_fichier;
  if v_nom is null then
    raise exception 'Ce relevé n''a pas de nom de fichier : ses mouvements ne se reconnaissent pas, il ne se retire pas d''ici.'
      using errcode = '23514';
  end if;
  -- Les mouvements de son nom sous son compte, tous lots ; puis ceux de l'import : sous un contrôle, tous (un lot sans jour dans sa
  -- période le retient, 2 bis) ; sans contrôle, ceux de son lot, à l'instant près.
  v_du_nom := array(select m.id from public.lignes_bancaires m
                     where m.dossier_id = p_dossier_id and m.compte_bancaire_id = v_compte
                       and m.source_fichier = v_nom
                     order by m.id
                       for update);
  if v_avec_controle then
    v_ids := v_du_nom;
  else
    v_ids := array(select m.id from public.lignes_bancaires m
                    where m.id = any (v_du_nom) and m.created_at = p_lot
                    order by m.id);
  end if;
  v_n := cardinality(v_ids);
  select min(m.date), max(m.date), coalesce(sum(m.montant), 0), count(distinct m.created_at)::integer,
         (count(*) filter (where m.statut = 'ignoree'))::integer
    into v_premier, v_dernier, v_somme, v_imports, v_ignores
    from public.lignes_bancaires m where m.id = any (v_ids);
  -- Le nombre lu ; sans contrôle, le lot n'est fait que de ses mouvements : au moins un, leurs premier et dernier jours lus, et aucun
  -- dans la période du contrôle de son nom sous ce compte (il serait de ce relevé, que l'écran liste avec lui).
  if v_n is distinct from p_mouvements_lus
     or (not v_avec_controle and (v_n = 0 or v_premier is distinct from p_periode_debut_lue or v_dernier is distinct from p_periode_fin_lue
         or exists (select 1 from public.lignes_bancaires l where l.id = any (v_ids)
                     and l.date >= v_controle_du_nom.periode_debut and l.date <= v_controle_du_nom.periode_fin))) then
    raise exception 'Ce relevé n''est plus celui que vous avez lu : il a été retiré ou réimporté depuis. Relisez l''onglet Banque.'
      using errcode = '23514';
  end if;

  -- 1. Un relevé reçu de la connexion bancaire : elle le rapporterait.
  if exists (select 1 from public.lignes_bancaires m where m.id = any (v_ids) and m.id_externe is not null) then
    raise exception 'Le relevé « % » vient de la connexion bancaire : il ne se retire pas d''ici.', v_nom using errcode = '23514';
  end if;

  -- 2. Un jour ou un mouvement d'un exercice validé : le gel. `least` écarte le nul : sans contrôle, le premier mouvement du lot.
  v_frontiere := public.frontiere_validation(p_dossier_id);
  v_jour := least(v_controle.periode_debut, v_premier);
  if v_frontiere is not null and v_jour <= v_frontiere then
    raise exception 'Le relevé « % » couvre des jours de l''exercice %, validé : il ne se retire plus.',
      v_nom, extract(year from v_jour)::integer using errcode = '23514';
  end if;

  -- 2 bis. Sous un contrôle, un mouvement de ce nom entré par un AUTRE import, dont aucun mouvement ne tombe dans la période du
  --    contrôle : un autre fichier du même nom (une banque qui nomme chaque export pareil, un relevé importé sans ses soldes), que ce
  --    contrôle ne prouve pas — le retrait l'emporterait. Un lot (un import : un instant d'insertion) qui a un jour dans la période est
  --    de ce relevé, ses jours d'après compris (un OFX dont le contrôle s'arrête avant son dernier jour). L'autre lot est un import
  --    sans contrôle, que l'écran liste sur sa ligne et qui se retire seul (RETRAITIMPORT-Q6 (A)) : d'abord lui, puis ce relevé.
  if v_avec_controle then
    v_periode := coalesce('du ' || to_char(v_controle.periode_debut, 'DD/MM/YYYY') || ' au ' || to_char(v_controle.periode_fin, 'DD/MM/YYYY'),
                          'sans période');
    select m.date, m.montant, count(*) over () as n into v_hors
      from public.lignes_bancaires m
     where m.id = any (v_ids)
       and not exists (select 1 from public.lignes_bancaires l
                        where l.id = any (v_ids) and l.created_at = m.created_at
                          and l.date >= v_controle.periode_debut and l.date <= v_controle.periode_fin)
     order by m.date, m.id
     limit 1;
    if found then
      if v_hors.n = 1 then
        raise exception 'Le relevé « % » ne se retire pas : son mouvement du % (% €) est entré par un autre import, sans aucun mouvement dans sa période (%) — ce contrôle ne le prouve pas, et le retrait l''emporterait. Retirez d''abord l''import de ce mouvement, sa ligne dans cette carte, puis celui-ci.',
          v_nom, to_char(v_hors.date, 'DD/MM/YYYY'), replace(to_char(v_hors.montant, 'FM999999999990.00'), '.', ','), v_periode
          using errcode = '23514';
      end if;
      select count(distinct m.created_at)::integer into v_lots_hors
        from public.lignes_bancaires m
       where m.id = any (v_ids)
         and not exists (select 1 from public.lignes_bancaires l
                          where l.id = any (v_ids) and l.created_at = m.created_at
                            and l.date >= v_controle.periode_debut and l.date <= v_controle.periode_fin);
      if v_lots_hors = 1 then
        raise exception 'Le relevé « % » ne se retire pas : % mouvements qui portent son nom, dont celui du % (% €), sont entrés par un autre import, sans aucun mouvement dans sa période (%) — ce contrôle ne les prouve pas, et le retrait les emporterait. Retirez d''abord l''import de ces mouvements, sa ligne dans cette carte, puis celui-ci.',
          v_nom, v_hors.n, to_char(v_hors.date, 'DD/MM/YYYY'), replace(to_char(v_hors.montant, 'FM999999999990.00'), '.', ','), v_periode
          using errcode = '23514';
      end if;
      raise exception 'Le relevé « % » ne se retire pas : % mouvements qui portent son nom, dont celui du % (% €), sont entrés par % autres imports, sans aucun mouvement dans sa période (%) — ce contrôle ne les prouve pas, et le retrait les emporterait. Retirez d''abord ces imports, leurs lignes dans cette carte, puis celui-ci.',
        v_nom, v_hors.n, to_char(v_hors.date, 'DD/MM/YYYY'), replace(to_char(v_hors.montant, 'FM999999999990.00'), '.', ','), v_lots_hors, v_periode
        using errcode = '23514';
    end if;
  end if;

  -- 3. Un mouvement lié : le jugement de la préparée 62 (`garder_suppression_d_un_mouvement_lie`), recopié à la lettre. Le refus
  --    dit combien de mouvements retiennent le relevé, et nomme le premier (par date, puis identifiant).
  select j.date, j.montant, j.raison, count(*) over () as n into v_lie
    from (select m.id, m.date, m.montant,
                 case
    when m.statut = 'rapprochee' then 'rapproché ou classé'
    when m.prelevement_personnel then 'classé en mouvement personnel'
    when exists (select 1 from public.ecritures_brouillon e where e.ligne_bancaire_id = m.id) then 'écrit au brouillon'
    when exists (select 1 from public.encaissements_factures e where e.ligne_bancaire_id = m.id) then 'cité par un encaissement de facture'
    when exists (select 1 from public.ventilations_bancaires v where v.ligne_bancaire_id = m.id) then 'ventilé'
    when exists (select 1 from public.reglements_groupes r where r.ligne_bancaire_id = m.id) then 'cité par un règlement groupé'
    when exists (select 1 from public.paiements_assurance_maladie_mouvements p where p.ligne_bancaire_id = m.id)
      then 'associé à un paiement de l''assurance maladie'
                 end as raison
            from public.lignes_bancaires m where m.id = any (v_ids)) j
   where j.raison is not null
   order by j.date, j.id
   limit 1;
  if found then
    if v_lie.n = 1 then
      raise exception 'Le relevé « % » ne se retire pas : son mouvement du % (% €) est déjà %. Retirez d''abord ce qui le classe, dans l''onglet Banque.',
        v_nom, to_char(v_lie.date, 'DD/MM/YYYY'), replace(to_char(v_lie.montant, 'FM999999999990.00'), '.', ','), v_lie.raison
        using errcode = '23514';
    end if;
    raise exception 'Le relevé « % » ne se retire pas : % de ses mouvements sont déjà rapprochés, classés ou écrits, dont celui du % (% €), %. Retirez d''abord ce qui les classe, dans l''onglet Banque.',
      v_nom, v_lie.n, to_char(v_lie.date, 'DD/MM/YYYY'), replace(to_char(v_lie.montant, 'FM999999999990.00'), '.', ','), v_lie.raison
      using errcode = '23514';
  end if;

  -- 4. Une précision ou une pièce proposée qui attend : la cascade les effacerait (IMPORT-COMPTE-Q4 (A)). Une proposition écartée
  --    (`retirer_proposition` la date et la garde, elle ne se supprime pas) part avec son mouvement, comme sous la 62 : sinon son
  --    remède même, « écartez la proposition », laisserait le relevé retenu à jamais (REMEDE-PROP-Q1 (A)).
  select m.date, m.montant, count(*) over () as n into v_cite
    from public.lignes_bancaires m
   where m.id = any (v_ids)
     and (exists (select 1 from public.precisions_mouvements c where c.ligne_bancaire_id = m.id)
          or exists (select 1 from public.justificatifs_proposes c where c.ligne_bancaire_id = m.id and c.retire_le is null))
   order by m.date, m.id
   limit 1;
  if found then
    if v_cite.n = 1 then
      raise exception 'Le relevé « % » ne se retire pas : son mouvement du % (% €) porte une précision ou une pièce proposée, que le retrait effacerait. Retirez d''abord la précision, ou écartez la proposition, dans la fiche du mouvement.',
        v_nom, to_char(v_cite.date, 'DD/MM/YYYY'), replace(to_char(v_cite.montant, 'FM999999999990.00'), '.', ',')
        using errcode = '23514';
    end if;
    raise exception 'Le relevé « % » ne se retire pas : % de ses mouvements portent une précision ou une pièce proposée, que le retrait effacerait, dont celui du % (% €). Retirez d''abord ces précisions, ou écartez ces propositions, dans la fiche de chaque mouvement.',
      v_nom, v_cite.n, to_char(v_cite.date, 'DD/MM/YYYY'), replace(to_char(v_cite.montant, 'FM999999999990.00'), '.', ',')
      using errcode = '23514';
  end if;

  -- 5. Les autres relevés contrôlés du compte qui tiennent, et ne tiendraient plus (IMPORT-COMPTE-Q3 (A) : retirer du plus récent
  --    au plus ancien) : la règle de `couverture_du_releve`, de `datees` à `relus`, recopiée (src/lib/retraitDUnImport.test.ts la
  --    confronte à l'export), restreinte au compte de l'import et relue deux fois — telle qu'elle est (passe 1), puis sans son contrôle
  --    s'il en a un (`is distinct from` : sans contrôle, son identifiant est nul) ni ses mouvements (passe 2 : ceux de son nom, et sans
  --    contrôle de son seul lot) —, avant toute écriture.
  for v_passe in 1..2 loop
    select coalesce(array_agg(t.id order by t.id), '{}'::uuid[]) into v_tenus from (
    with datees as (
      select k.id, k.compte_bancaire_id as compte, k.coherent, k.periode_debut as debut, k.periode_fin as fin,
             k.solde_initial, k.solde_final, k.somme_mouvements, k.convention_du_solde as gardee,
             row_number() over (partition by k.compte_bancaire_id order by k.periode_debut, k.periode_fin, k.id) as rang
        from public.controles_releves_bancaires k
       where k.dossier_id = p_dossier_id and k.periode_debut is not null and k.periode_fin is not null
         and k.compte_bancaire_id = v_compte and (v_passe = 1 or k.id is distinct from v_controle.id)
    ), jonctions as (
      select d.id, d.compte, d.coherent, d.debut, d.fin, d.somme_mouvements, d.gardee, p.id as precedent,
             case when p.id is null then 'inconnue'
                  when p.fin = d.debut - 1 then case when p.solde_final = d.solde_initial then 'matin' else 'inconnue' end
                  when p.fin = d.debut then case when p.solde_final = d.solde_initial then 'veille_au_soir' else 'pas_le_soir' end
                  else 'inconnue' end as propre
        from datees d
        left join lateral (
          select a.id, a.fin, a.solde_final from datees a
           where a.compte = d.compte and a.rang < d.rang
           order by a.fin desc, a.rang
           limit 1) p on true
    ), par_le_suivant as (
      select j.precedent as id, case when count(distinct j.propre) = 1 then min(j.propre) end as dite
        from jonctions j
       where j.precedent is not null and j.propre in ('matin', 'veille_au_soir')
       group by j.precedent
    ), lus as (
      select j.id, j.compte, j.debut, j.fin, j.somme_mouvements,
             coalesce(j.gardee,
                      case when j.propre in ('matin', 'veille_au_soir') then j.propre
                           when j.propre = 'pas_le_soir' then case when s.dite = 'matin' then 'matin' end
                           else s.dite end) as convention
        from jonctions j
        left join par_le_suivant s on s.id = j.id
       where j.coherent and j.debut <= j.fin
    ), relus as (
      select r.id, r.compte, r.du, r.fin as au,
             (select coalesce(sum(m.montant), 0) from public.lignes_bancaires m
               where m.compte_bancaire_id = r.compte and m.date >= r.du and m.date <= r.fin
                 and (v_passe = 1 or m.source_fichier is distinct from v_nom or (p_lot is not null and m.created_at is distinct from p_lot))) = r.somme_mouvements as tient
        from (select l.id, l.compte, l.fin, l.somme_mouvements,
                     case l.convention when 'matin' then l.debut when 'veille_au_soir' then l.debut + 1 end as du
                from lus l) r
       where r.du is not null
    )
    select r.id from relus r where r.tient) t;
    if v_passe = 1 then
      v_tenus_avant := v_tenus;
    end if;
  end loop;
  v_perdus := array(select unnest(v_tenus_avant) except select unnest(v_tenus) except select v_controle.id);
  if cardinality(v_perdus) > 0 then
    select coalesce(k.source_fichier, 'sans nom') as nom, k.periode_debut, k.periode_fin into v_perdu
      from public.controles_releves_bancaires k
     where k.id = any (v_perdus)
     order by k.periode_debut, k.periode_fin, k.id
     limit 1;
    if cardinality(v_perdus) = 1 then
      raise exception 'Le relevé « % » ne se retire pas : le relevé « % », du % au %, ne tiendrait plus — il compte des mouvements que « % » a importés, ou lit dans son enchaînement avec lui la date de son solde d''ouverture. Retirez d''abord « % ».',
        v_nom, v_perdu.nom, to_char(v_perdu.periode_debut, 'DD/MM/YYYY'), to_char(v_perdu.periode_fin, 'DD/MM/YYYY'), v_nom, v_perdu.nom
        using errcode = '23514';
    end if;
    raise exception 'Le relevé « % » ne se retire pas : % autres relevés de ce compte ne tiendraient plus, dont « % », du % au % — ils comptent des mouvements que « % » a importés, ou lisent dans leur enchaînement avec lui la date de leur solde d''ouverture. Retirez-les d''abord.',
      v_nom, cardinality(v_perdus), v_perdu.nom, to_char(v_perdu.periode_debut, 'DD/MM/YYYY'), to_char(v_perdu.periode_fin, 'DD/MM/YYYY'), v_nom
      using errcode = '23514';
  end if;

  -- 6. Le retrait : les mouvements (les gardes de la suppression jugent encore chacun), puis le contrôle s'il y en a un.
  delete from public.lignes_bancaires m where m.id = any (v_ids);
  if v_avec_controle then
    delete from public.controles_releves_bancaires k where k.id = v_controle.id;
  end if;
  -- Un mouvement de ce nom (sans contrôle, de ce lot) resté sous ce compte — un mouvement changé à côté, que les verrous ne tenaient
  -- pas —, ou sous un contrôle, un contrôle de ce nom : rien ne se retire. Le contrôle du nom d'un lot reste, comme les autres lots.
  if exists (select 1 from public.lignes_bancaires m
              where m.dossier_id = p_dossier_id and m.compte_bancaire_id = v_compte and m.source_fichier = v_nom
                and (p_lot is null or m.created_at = p_lot))
     or (v_avec_controle and exists (select 1 from public.controles_releves_bancaires k
              where k.dossier_id = p_dossier_id and k.compte_bancaire_id = v_compte and k.source_fichier = v_nom)) then
    raise exception 'Ce relevé n''est plus celui que vous avez lu : il a été retiré ou réimporté depuis. Relisez l''onglet Banque.'
      using errcode = '23514';
  end if;

  -- 7. La trace : ce que le contrôle disait, nul sans contrôle (la contrainte `…_controle`), et sans contrôle l'instant du lot.
  select c.libelle into v_libelle from public.comptes_bancaires c where c.id = v_compte;
  perform set_config('jd.retrait_d_import_de_releve', p_dossier_id::text, true);
  insert into public.retraits_d_imports_de_releve (dossier_id, compte_bancaire_id, compte_libelle, source_fichier, periode_debut,
      periode_fin, solde_initial, solde_final, somme_mouvements, coherent, convention_du_solde, controle_cree_le, mouvements,
      somme_des_mouvements, premier_mouvement, dernier_mouvement, imports, ignores, lot_importe_le, retire_par)
    values (p_dossier_id, v_compte, coalesce(v_libelle, ''), v_nom, v_controle.periode_debut,
      v_controle.periode_fin, v_controle.solde_initial, v_controle.solde_final, v_controle.somme_mouvements, v_controle.coherent,
      v_controle.convention_du_solde, v_controle.created_at, v_n, v_somme, v_premier, v_dernier, v_imports, v_ignores, p_lot, auth.uid())
    returning id into v_trace;
  perform set_config('jd.retrait_d_import_de_releve', '', true);
  return jsonb_build_object('retrait', v_trace, 'mouvements', v_n);
end
$$;

revoke all on function public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer) from public, anon;
grant execute on function public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer) to authenticated;

comment on function public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer) is
  'IMPORT-COMPTE-Q1 et Q2, RETRAITIMPORT-Q6 (A) : retire, d''un seul geste et par le cabinet du dossier seul, un import de relevé — un relevé contrôlé (son contrôle, et les mouvements de son compte qui portent son nom) ou, sans contrôle, un lot (les mouvements de ce compte et de ce nom insérés au même instant) —, tel que l''écran l''a lu (le contrôle, la période, le nombre ; sans contrôle, le lot, le premier et le dernier jour de ses mouvements), si aucun n''est lié (le jugement de la 62), cité par une précision ou une pièce proposée qui attend, reçu de la connexion bancaire ni d''un exercice validé, et si aucun autre relevé du compte qui tient ne cesserait de tenir ; écrit sa trace (retraits_d_imports_de_releve).';

-- ══ Garde de fin ══ Ce qu'elle a posé, relu.
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer)')) is distinct from 'bf62b9af8698ed1731474b90234a0a87'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.garder_retraits_d_imports_de_releve()')) is distinct from '93d92761232e53c9858532874f0ac598' then
    raise exception 'retrait_d_un_import_de_releve : la fonction ou la garde posée n''est pas celle de la migration.';
  end if;
  if not (select p.prosecdef and p.proconfig = array['search_path=public']
                 and has_function_privilege('authenticated', p.oid, 'execute')
                 and not has_function_privilege('anon', p.oid, 'execute')
                 and not exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
            from pg_proc p where p.oid = 'public.retirer_import_de_releve(uuid, uuid, text, uuid, timestamptz, date, date, integer)'::regprocedure) then
    raise exception 'retrait_d_un_import_de_releve : la fonction n''est pas en definer, ou ses droits ne sont pas ceux de la migration.';
  end if;
  if not exists (select 1 from pg_trigger t where t.tgrelid = 'public.retraits_d_imports_de_releve'::regclass
                   and t.tgname = 'retraits_d_imports_de_releve_garde' and t.tgenabled = 'O' and not t.tgisinternal)
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.retraits_d_imports_de_releve'::regclass
                   and t.tgname = '_acces_avant_les_gardes' and t.tgenabled = 'O' and not t.tgisinternal) then
    raise exception 'retrait_d_un_import_de_releve : la garde ou la porte n''est pas posée.';
  end if;
  if not exists (select 1 from pg_constraint c where c.conrelid = 'public.retraits_d_imports_de_releve'::regclass
                   and c.conname = 'retraits_d_imports_de_releve_controle' and c.contype = 'c' and c.convalidated) then
    raise exception 'retrait_d_un_import_de_releve : la contrainte qui tient ensemble ce que le contrôle disait n''est pas posée.';
  end if;
  if not (select c.relrowsecurity from pg_class c where c.oid = 'public.retraits_d_imports_de_releve'::regclass) then
    raise exception 'retrait_d_un_import_de_releve : la RLS n''est pas activée.';
  end if;
  if (select string_agg(p.policyname || ':' || p.cmd, ',' order by p.policyname collate "C") from pg_policies p
        where p.schemaname = 'public' and p.tablename = 'retraits_d_imports_de_releve' and p.permissive = 'PERMISSIVE')
       is distinct from 'retraits_d_imports_de_releve_lecture:SELECT,retraits_d_imports_de_releve_restauration:INSERT'
     or exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = 'retraits_d_imports_de_releve'
        and p.roles <> array['authenticated']::name[]) then
    raise exception 'retrait_d_un_import_de_releve : ses policies ne sont pas celles de la migration (la lecture et la restauration, au rôle authenticated).';
  end if;
  if has_function_privilege('anon', 'public.garder_retraits_d_imports_de_releve()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_retraits_d_imports_de_releve()', 'execute') then
    raise exception 'retrait_d_un_import_de_releve : un rôle de l''API peut appeler la garde.';
  end if;
end
$fin$;

-- LE RETRAIT D'UNE ÉCHÉANCE DE COTISATION, SUR CE QUE L'ÉCRAN A LU — L'ÉCHÉANCE ET LE MOUVEMENT QUI LA PAIE (COURSES3-Q2 (A) et
-- COURSES3-Q3 (A), réponses du cabinet du 28/12/2026). La préparée n° 215 (numéro provisoire), préparée le 28/12/2026 sur une copie
-- de réplique à 340 migrations, reprise le 29/12/2026 sur une copie à 346 (la dernière : 20261229133925
-- `refus_sans_numero_de_reprise`), les corps des fonctions qu'elle redit ou suppose à l'empreinte relue ce jour (inchangés de 340 à
-- 346).
--
-- LE CONSTAT (établi le 28/12/2026 sur une copie de réplique, à deux sessions, par dblink, sous la RLS du chef du cabinet de `test`).
-- « Retirer » (l'onglet Cotisations) confirme l'échéance telle que la liste l'a lue (« Retirer l'échéance du 05/03/2026 (100,00 €
-- appelés) ? »), relit le seul mouvement qui la paie (`paiementChangeDepuisLaLecture`), puis appelle `supprimer_echeance_cotisation`,
-- qui ne prend que son identifiant. A lit l'échéance à 100 € ; B la porte à 150 € (« Modifier ») et valide ; A retire : la fonction
-- rend 1, et l'échéance de 150 € est partie sans un mot. B en cours (sans valider) : A attend B, puis retire les 150 € de même. Une
-- réunion d'une autre session (la gardée portée à la somme, l'autre retirée) fait pire : retirée sur sa lecture d'avant, la gardée
-- emporte les deux. ET LE MOUVEMENT (COURSES3-Q3, établi le 29/12/2026 sur la copie à 346, la première forme de cette préparée en
-- base, retraitDUneEcheanceADeuxSessions.sql, T4) : un rapprochement ne change pas l'échéance (il s'écrit sur le mouvement,
-- `lignes_bancaires.cotisation_id`) ; A rapproche l'échéance d'un prélèvement entre la relecture de B et son retrait ; B attend A,
-- puis retire l'échéance — rendu 1 —, et le prélèvement revient « à traiter », son écriture retirée, alors que la confirmation de B
-- disait « Aucun mouvement bancaire ne la paie. ».
--
-- LES RÉPONSES DU CABINET (A) : « Retirer » passe la version lue à la base, qui refuse une échéance changée (COURSES3-Q2) ; la 215
-- vérifie aussi, sous verrou, que le mouvement qui paie l'échéance est celui que l'écran a lu (COURSES3-Q3).
--
-- CE QU'ELLE POSE : la fonction `retirer_echeance_de_cotisation(dossier, échéance, version lue, mouvement lu)`, `security invoker`
-- comme `supprimer_echeance_cotisation` qu'elle double (sous la RLS de l'appelant, elle ne peut rien de plus que lui), au cabinet du
-- dossier seul (`admin_du_dossier`, avant toute lecture ; jamais le client), tout ou rien.
-- 1. LES VERROUS, DANS L'ORDRE DES AUTRES GESTES : le verrou partagé de la validation du dossier, d'abord, comme la réunion (la 192) —
--    une validation qui l'a pris en exclusif passe donc avant que le retrait ne tienne une ligne ; puis le mouvement que l'écran a lu,
--    s'il en a lu un, PUIS l'échéance : l'ordre de `rapprocher_cotisation` (le mouvement, puis l'échéance) et celui de
--    `retirer_rapprochement_cotisation` (le mouvement seul). Un « Modifier », une réunion, un rapprochement, son retrait ou un autre
--    retrait en cours sur l'un d'eux passent d'abord : le retrait attend leur fin, puis relit ce qu'ils ont laissé.
-- 2. LA VERSION LUE : l'échéance telle que l'écran l'a lue, sur les onze colonnes de la réunion (la préparée 192, `c_lues` : la date,
--    les quatre montants, le marqueur prévisionnel, le paiement personnel, l'organisme, l'année payée, la nature, la part qui
--    régularise l'année d'avant), relue sous le verrou : partie depuis la lecture, ou changée, rien ne se retire (40001), sous les mots
--    de la 192 ; une version lue qui n'a pas ses onze colonnes se refuse (22023), jamais lue comme nulle. LE PAIEMENT DEPUIS LE COMPTE
--    PERSONNEL se juge ici : il n'a pas de mouvement, sa date est l'une des onze colonnes — posé, retiré ou redaté depuis la lecture,
--    rien ne se retire (40001), sous le même verrou que tout ce qui l'écrit (`enregistrer_paiement_personnel_cotisation` et
--    `retirer_paiement_personnel_cotisation` verrouillent l'échéance).
-- 3. LE MOUVEMENT LU : le mouvement du relevé qui paie l'échéance, relu sous le verrou de l'échéance, est celui que l'écran a lu
--    (`p_mouvement_lu`, nul quand il n'en a lu aucun) ; sinon rien ne se retire (23514), sous des mots qui nomment le mouvement par son
--    sens et sa date, jamais par son libellé : rapprochée depuis la lecture, ou d'un autre mouvement (« … est rapprochée du prélèvement
--    du …, que la liste n'a pas lu »), ou défaite depuis (« … n'est plus rapprochée du prélèvement du … que la liste a lu » ; un
--    mouvement lu qui n'est pas du dossier nommé ne se nomme pas). Sous ce verrou, aucun mouvement ne se rapproche d'elle
--    (`rapprocher_cotisation` verrouille l'échéance, et la clé étrangère attend son verrou), et celui qu'elle a lu ne s'en défait plus
--    (il est verrouillé) : ce que le retrait défait est ce que la confirmation a nommé.
-- 4. LE RETRAIT D'HIER, À L'IDENTIQUE (le corps de `supprimer_echeance_cotisation`, 36b6ae1d…) : le mouvement qui la paie, sous son
--    verrou (déjà tenu), remis à traiter et son écriture retirée — refusé (23514) si cette écriture est validée, sous les mots d'hier ;
--    puis l'échéance retirée. Les gardes de la table jugent encore (le gel, à sa date : « … : cette échéance ne se supprime plus. ») ;
--    son paiement personnel et son écriture partent avec elle (la cascade), son avis rattaché redevient libre (`on delete set null`),
--    ce que la confirmation de l'écran nomme déjà.
--
-- LES CHOIX, ET CE QUI EST ÉCARTÉ.
-- - Une fonction de plus, et non `supprimer_echeance_cotisation` remplacée : sous une autre signature, la remplacer la retirerait (un
--   `drop`), alors que l'écran d'avant l'appelle encore, le drapeau baissé — et « Réunir » d'hier aussi, tant que la 192 n'est pas
--   collée (sa seconde requête) ; une surcharge du même nom ferait de deux fonctions une, que les essais et l'écran nomment par un
--   seul argument. `supprimer_echeance_cotisation` reste, inchangée ; quand plus rien ne l'appellera (les drapeaux de la 192 et de
--   celle-ci levés), la retirer sera une décision à part (un `drop function`, à coller). Son ordre (l'échéance, puis le mouvement) est
--   l'inverse de celui-ci : un retrait d'hier et un retrait d'ici sur la même échéance payée, au même instant, s'interbloqueraient
--   (40P01, l'un des deux refusé, rien d'écrit) — l'onglet d'hier et celui d'aujourd'hui ne retirent pas ensemble, sinon d'un onglet
--   resté ouvert d'une version d'avant.
-- - Le mouvement lu en PARAMÈTRE, à côté des identifiants (la règle de la 192 : les identifiants en paramètres, la version lue en
--   objet) ; sans valeur par défaut : un appel qui l'omet ne trouve pas la fonction (PostgREST la cherche par ses paramètres
--   nommés), jamais lu « aucun ». La version lue reste les onze colonnes de la réunion, que la 192 et src/lib/reunionDesEcheancesEnBase.ts
--   portent à l'identique.
-- - Le mouvement lu verrouillé AVANT l'échéance : verrouillé après, un retrait qui tient l'échéance et attend le mouvement, contre
--   `rapprocher_cotisation` qui tient le mouvement et attend l'échéance (« Écrire » ou la réécriture de « Modifier », sur un
--   rapprochement déjà posé), s'interbloquaient ; le mouvement qui la paie et que l'écran n'a pas lu ne se verrouille jamais (il ne
--   se lit que pour refuser).
-- - `security invoker`, et non `definer` comme la 192 : la fonction qu'elle double l'est ; ses écritures restent sous la RLS et la
--   porte, et la base ne compte aucune fonction `security definer` de plus (l'advisor). `cle_validation` n'étant pas ouverte à
--   `authenticated`, sa clé se calcule ici comme `rapprocher_cotisation` la calcule (la garde de tête vérifie qu'elle est la même).
-- - Le dossier en paramètre : un accès refusé (42501, « Accès refusé à ce dossier. ») se distingue d'une échéance partie depuis la
--   lecture (40001), que l'écran dit après avoir relu la liste.
-- - L'écran ne l'appelle que sur des paiements lus en entier : lus en partie, il n'a lu « aucun mouvement » de rien, et ne retire pas
--   (src/lib/retraitDUneEcheanceEnBase.ts).
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune fonction existante, aucune policy, aucun moteur. Tant que le drapeau de
-- l'application (`RETRAIT_D_UNE_ECHEANCE_EN_BASE_PREVU`, src/lib/retraitDUneEcheanceEnBase.ts) est baissé, rien ne l'appelle. Elle
-- ne remplace aucune fonction, et aucune préparée de la chaîne (outils/preparees/tableau.json) ne remplace une fonction dont elle
-- vérifie l'empreinte : elle se colle dans n'importe quel ordre avec elles, la 192 comprise (qui pose `reunir_echeances_de_cotisation`
-- sans toucher à `supprimer_echeance_cotisation`).
--
-- À COLLER par le cabinet, dans une transaction, avec sa ligne d'historique (supabase_migrations.schema_migrations : version, nom,
-- texte) : le corps de la fonction RETIRE une échéance (`delete from`), comme celui qu'elle double, et `apply_migration` attend alors
-- une confirmation qui n'arrive pas (CLAUDE.md, « Quand `apply_migration` attend une confirmation… »). Elle ne retire rien
-- d'elle-même : seule l'échéance que le cabinet retire, par ce geste. Puis : l'empreinte de l'historique vérifiée, le fichier rangé
-- dans l'export, les trois contrôles de supabase/schema/README.md, ses essais (supabase/essais/retraitDUneEcheanceDeCotisation.sql,
-- et retraitDUneEcheanceADeuxSessions.sql sur une réplique) rejoués sans faute, `rls.sql` rejoué, et le drapeau levé dans le même
-- commit. Son retour (supabase/preparees/retour/20261228215100_retour_retrait_d_une_echeance_de_cotisation.sql) retire la
-- fonction : il se colle aussi (`drop function`), le drapeau baissé d'abord.

-- ══ Garde de tête ══ Ce qu'elle suppose de la base, à l'empreinte des corps de la fonction qu'elle double et de celles qu'elle appelle.
do $garde$
declare
  v_f text;
  v_essai constant uuid := '00000000-0000-4000-8000-000000000215';
begin
  perform set_config('lock_timeout', '3s', true);
  -- Sous l'une ou l'autre de ses formes (la première, du 28/12/2026, ne prenait pas le mouvement lu) : déjà là, elle ne se pose pas.
  if to_regprocedure('public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid)') is not null
     or to_regprocedure('public.retirer_echeance_de_cotisation(uuid, uuid, jsonb)') is not null then
    raise exception 'La migration retrait_d_une_echeance_de_cotisation est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.cotisations_declarees') is null or to_regclass('public.lignes_bancaires') is null
     or to_regclass('public.ecritures_brouillon') is null then
    raise exception 'retrait_d_une_echeance_de_cotisation : la table des échéances, du relevé ou du brouillon manque : relire la base.';
  end if;
  -- Les colonnes d'une échéance, ni plus ni moins : une colonne de plus demanderait de savoir si la version lue la porte.
  if (select string_agg(a.attname, ',' order by a.attname collate "C") from pg_attribute a
        where a.attrelid = 'public.cotisations_declarees'::regclass and a.attnum > 0 and not a.attisdropped)
     is distinct from 'annee_payee,created_at,dossier_id,echeance,id,montant_appele,montant_autres_impots,montant_csg_crds,montant_verse,nature,organisme,paiement_personnel_le,part_regularisation,previsionnel' then
    raise exception 'retrait_d_une_echeance_de_cotisation : les colonnes d''une échéance ne sont plus les quatorze que la version lue suppose : relire la migration contre la base.';
  end if;
  -- Ce qui cite une échéance : le relevé (un mouvement au plus, la clé unique, jugée à chaque instruction : jamais différée, elle
  -- attend le verrou de l'échéance), le brouillon (en cascade) et les avis ; rien d'autre.
  if (select string_agg(c.conrelid::regclass::text || '.' || a.attname || ':' || c.confdeltype::text, ',' order by c.conrelid::regclass::text collate "C")
        from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
       where c.contype = 'f' and c.confrelid = 'public.cotisations_declarees'::regclass)
     is distinct from 'documents_divers.attached_to_cotisation_id:n,ecritures_brouillon.cotisation_id:c,lignes_bancaires.cotisation_id:n'
     or not exists (select 1 from pg_constraint c where c.conrelid = 'public.lignes_bancaires'::regclass
                      and c.conname = 'lignes_bancaires_cotisation_unique' and c.contype = 'u')
     or exists (select 1 from pg_constraint c where c.conrelid = 'public.lignes_bancaires'::regclass and c.contype = 'f'
                  and c.confrelid = 'public.cotisations_declarees'::regclass and c.condeferrable) then
    raise exception 'retrait_d_une_echeance_de_cotisation : ce qui cite une échéance n''est plus ce qu''elle suppose (le relevé, un mouvement au plus, sa clé jamais différée ; le brouillon ; les avis) : relire la migration contre la base.';
  end if;
  -- La fonction qu'elle double (son corps redit après la version lue et le mouvement lu), celles qu'elle appelle ou dont elle calcule
  -- la clé, et le gel qui juge le retrait (sous des mots que ses essais attendent), à l'empreinte de leur corps (les retours chariot
  -- écartés), relevées le 28/12/2026 sur la copie de réplique à 340 migrations, relues le 29/12/2026 sur celle à 346.
  for v_f in select x.f from (values
      ('supprimer_echeance_cotisation(uuid)', '36b6ae1d6d97a3d454f5532f626f99aa'),
      ('admin_du_dossier(uuid)', '30e9b7246cb939741fe58f4ffc27adf4'),
      ('cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
      ('garder_cotisation_valide()', '1b004781ac05f71798e2ebc43b5e71c3')) as x(f, empreinte)
    where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.' || x.f))
          is distinct from x.empreinte
  loop
    raise exception 'La fonction % n''est plus celle que cette migration suppose : relire la migration contre la base avant de l''appliquer.', v_f;
  end loop;
  if (select p.prosecdef from pg_proc p where p.oid = 'public.supprimer_echeance_cotisation(uuid)'::regprocedure) then
    raise exception 'retrait_d_une_echeance_de_cotisation : supprimer_echeance_cotisation n''est plus en invoker : relire la migration contre la base.';
  end if;
  -- Le verrou de la validation que la fonction prend sans `cle_validation` (fermée à `authenticated`) : la même clé.
  if public.cle_validation(v_essai) is distinct from hashtextextended('jd.validation_exercice:' || v_essai::text, 0) then
    raise exception 'retrait_d_une_echeance_de_cotisation : la clé du verrou de la validation n''est plus celle qu''elle calcule : relire la migration contre la base.';
  end if;
end
$garde$;

-- ══ 1. La fonction ══
create function public.retirer_echeance_de_cotisation(p_dossier_id uuid, p_cotisation_id uuid, p_lue jsonb, p_mouvement_lu uuid)
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  -- Les colonnes qu'une version lue porte : celles de la réunion (la préparée 192), que src/lib/reunionDesEcheancesEnBase.ts redit.
  c_lues constant text[] := array['echeance', 'montant_appele', 'montant_verse', 'montant_csg_crds', 'previsionnel',
    'paiement_personnel_le', 'organisme', 'annee_payee', 'nature', 'part_regularisation', 'montant_autres_impots'];
  v_cotisation public.cotisations_declarees%rowtype;
  v_lu public.lignes_bancaires%rowtype;
  v_paye public.lignes_bancaires%rowtype;
  v_ligne public.lignes_bancaires%rowtype;
  v_nb integer;
begin
  -- 0. Le cabinet du dossier seul, avant toute lecture.
  if p_dossier_id is null or not coalesce(admin_du_dossier(p_dossier_id), false) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  if p_cotisation_id is null or jsonb_typeof(p_lue) is distinct from 'object' or not (p_lue ?& c_lues) then
    raise exception 'Le retrait ne porte pas l''échéance telle que l''écran l''a lue : rechargez la page.' using errcode = '22023';
  end if;

  -- 1. Les verrous : celui de la validation du dossier, partagé (la clé de `cle_validation`) ; le mouvement que l'écran a lu, du
  --    dossier nommé ; puis l'échéance du dossier nommé. Un geste en cours sur l'un d'eux passe d'abord, et il se relit après lui.
  perform pg_advisory_xact_lock_shared(hashtextextended('jd.validation_exercice:' || p_dossier_id::text, 0));
  if p_mouvement_lu is not null then
    select * into v_lu from public.lignes_bancaires l where l.id = p_mouvement_lu and l.dossier_id = p_dossier_id for update;
  end if;
  select * into v_cotisation from public.cotisations_declarees c
   where c.id = p_cotisation_id and c.dossier_id = p_dossier_id for update;
  if not found then
    raise exception 'L''échéance du % a été retirée depuis la lecture de la liste : relisez la liste.',
      regexp_replace(coalesce(p_lue ->> 'echeance', ''), '^(\d{4})-(\d{2})-(\d{2})$', '\3/\2/\1') using errcode = '40001';
  end if;

  -- 2. La version lue : l'échéance telle que l'écran l'a lue, et que sa confirmation a nommée (son paiement personnel compris).
  if jsonb_build_object('echeance', v_cotisation.echeance, 'montant_appele', v_cotisation.montant_appele,
       'montant_verse', v_cotisation.montant_verse, 'montant_csg_crds', v_cotisation.montant_csg_crds,
       'previsionnel', v_cotisation.previsionnel, 'paiement_personnel_le', v_cotisation.paiement_personnel_le,
       'organisme', v_cotisation.organisme, 'annee_payee', v_cotisation.annee_payee, 'nature', v_cotisation.nature,
       'part_regularisation', v_cotisation.part_regularisation, 'montant_autres_impots', v_cotisation.montant_autres_impots)
     is distinct from (select jsonb_object_agg(k, p_lue -> k) from unnest(c_lues) k) then
    raise exception 'L''échéance du % a changé depuis la lecture de la liste : relisez-la, puis recommencez.',
      to_char(v_cotisation.echeance, 'DD/MM/YYYY') using errcode = '40001';
  end if;

  -- 3. Le mouvement qui la paie, relu sous le verrou de l'échéance : celui que l'écran a lu, ou aucun quand il n'en a lu aucun.
  select * into v_paye from public.lignes_bancaires l where l.cotisation_id = p_cotisation_id;
  if v_paye.id is not null and v_paye.id is distinct from p_mouvement_lu then
    raise exception 'L''échéance du % est rapprochée du % du %, que la liste n''a pas lu : relisez-la, puis recommencez.',
      to_char(v_cotisation.echeance, 'DD/MM/YYYY'), case when v_paye.montant > 0 then 'remboursement' else 'prélèvement' end,
      to_char(v_paye.date, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  if v_paye.id is null and p_mouvement_lu is not null then
    if v_lu.id is null then
      raise exception 'L''échéance du % n''est plus rapprochée du mouvement que la liste a lu : relisez-la, puis recommencez.',
        to_char(v_cotisation.echeance, 'DD/MM/YYYY') using errcode = '23514';
    end if;
    raise exception 'L''échéance du % n''est plus rapprochée du % du % que la liste a lu : relisez-la, puis recommencez.',
      to_char(v_cotisation.echeance, 'DD/MM/YYYY'), case when v_lu.montant > 0 then 'remboursement' else 'prélèvement' end,
      to_char(v_lu.date, 'DD/MM/YYYY') using errcode = '23514';
  end if;

  -- 4. Le retrait d'hier (`supprimer_echeance_cotisation`), à l'identique : le mouvement qui la paie (le mouvement lu, déjà sous
  --    son verrou) remis à traiter et son écriture retirée, puis l'échéance ; les gardes de la table jugent encore.
  select * into v_ligne from public.lignes_bancaires where cotisation_id = p_cotisation_id for update;
  if found then
    if exists (
      select 1 from public.ecritures_brouillon
      where ligne_bancaire_id = v_ligne.id and piece_id is null and facture_id is null and encaissement_id is null and statut <> 'proposee'
    ) then
      raise exception 'L''écriture du mouvement qui paie cette échéance est validée : l''échéance ne se supprime plus.'
        using errcode = '23514';
    end if;
    update public.lignes_bancaires set statut = 'non_rapprochee', cotisation_id = null where id = v_ligne.id;
    delete from public.ecritures_brouillon where ligne_bancaire_id = v_ligne.id and piece_id is null and facture_id is null and encaissement_id is null;
  end if;

  delete from public.cotisations_declarees where id = p_cotisation_id;
  get diagnostics v_nb = row_count;
  return v_nb;
end
$$;

revoke all on function public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid) from public, anon;
grant execute on function public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid) to authenticated;

comment on function public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid) is
  'COURSES3-Q2 (A) et COURSES3-Q3 (A), préparée n° 215 : retire une échéance de cotisation, par le cabinet du dossier seul, sous le verrou partagé de la validation, puis du mouvement lu, puis de l''échéance, telle que l''écran l''a lue — partie ou changée depuis la lecture, rien ne se retire (40001) — et payée par le mouvement qu''il a lu, ou par aucun — sinon rien ne se retire (23514) — ; le reste comme supprimer_echeance_cotisation, qu''elle double : le mouvement qui la paie remis à traiter et son écriture retirée, refusé sur une écriture validée.';

-- ══ Garde de fin ══ Ce qu'elle a posé, relu.
do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid)')) is distinct from '3c3ba23f7abd5558ac830cd9c1bde108' then
    raise exception 'retrait_d_une_echeance_de_cotisation : la fonction posée n''est pas celle de la migration.';
  end if;
  if to_regprocedure('public.retirer_echeance_de_cotisation(uuid, uuid, jsonb)') is not null then
    raise exception 'retrait_d_une_echeance_de_cotisation : la forme sans le mouvement lu est en base : un appel qui l''omet la trouverait.';
  end if;
  if not (select not p.prosecdef and p.proconfig = array['search_path=public'] and p.prorettype = 'integer'::regtype
                 and has_function_privilege('authenticated', p.oid, 'execute')
                 and not has_function_privilege('anon', p.oid, 'execute')
                 and not exists (select 1 from aclexplode(p.proacl) x where x.grantee = 0 and x.privilege_type = 'EXECUTE')
            from pg_proc p where p.oid = 'public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid)'::regprocedure) then
    raise exception 'retrait_d_une_echeance_de_cotisation : la fonction n''est pas en invoker, ou ses droits ne sont pas ceux de la migration.';
  end if;
  if obj_description('public.retirer_echeance_de_cotisation(uuid, uuid, jsonb, uuid)'::regprocedure, 'pg_proc') not like 'COURSES3-Q2 (A) et COURSES3-Q3 (A)%' then
    raise exception 'retrait_d_une_echeance_de_cotisation : le commentaire de la fonction manque.';
  end if;
end
$fin$;

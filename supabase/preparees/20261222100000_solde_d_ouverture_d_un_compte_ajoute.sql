-- LE SOLDE D'OUVERTURE D'UN COMPTE BANCAIRE AJOUTÉ (BANQUE-NEUF-Q1 (A), décision du cabinet du 21/12/2026 ; conception 72,
-- docs/conceptions/72-solde-d-ouverture-d-un-compte-ajoute.md). La préparée n° 69, préparée le 22/12/2026 sur une copie de réplique
-- égale à la production (la dernière migration en base : 20261220133000). Son essai : supabase/essais/soldeDOuvertureDUnCompteAjoute.sql ;
-- son retour : supabase/preparees/retour/20261222100100_retour_solde_d_ouverture_d_un_compte_ajoute.sql ; son module :
-- src/lib/soldeDOuvertureDUnCompteAjoute.ts, sous `SOLDE_D_OUVERTURE_PREVU` baissé.
--
-- LE CONSTAT. Un compte bancaire qui entre au dossier après la validation d'une année, et dont le premier relevé part d'un solde
-- non nul, ouvre son 512 à zéro : ce solde n'est dans aucun compte. Au 31 décembre, le 512 du compte s'écarte de son relevé de ce
-- solde, et la validation se retient (`banque-au-releve-retenue`, VALID-BANQUE-Q1 ; sous le 512 du principal, le filet de la
-- banque partagée, 264). La balance reprise se refuse après une validation, et une écriture libre ne touche pas la banque (EL-Q4).
--
-- LA RÉPONSE DU CABINET (A) : « un geste du cabinet « solde d'ouverture d'un compte ajouté », écrit face au compte de l'exploitant ».
--
-- CE QU'ELLE POSE.
--   1. `ecritures_brouillon.compte_bancaire_ajoute_id` : la SOURCE de l'écriture du solde d'ouverture d'un compte — le compte dont
--      elle ouvre la banque —, sans autre source ; l'exclusion envers les sources neuves sœurs, une contrainte PAR PAIRE au même nom
--      et au même texte des deux côtés (l'écriture libre, l'ouverture éclatée et la sortie en clair ; l'inventaire, le stock et
--      l'affectation, préparées, sous condition, et elles la posent quand elles viennent après : INV2, LIA2 et AFF2 amendées le
--      22/12/2026). Une source neuve ne touche pas `valider_exercice` : sa numérotation couvre toutes les lignes de l'exercice.
--   2. `solde_d_ouverture_attendu` : l'écriture que le relevé commande, en centimes entiers. Le jour E est la date d'ouverture du
--      compte (`comptes_bancaires.ouvert_le`, que le cabinet déclare : le jour où le compte entre au dossier) ; le solde S est le
--      solde initial d'un relevé contrôlé du compte qui COMMENCE ce jour et boucle. Deux lignes datées de E : S au 512 où la banque
--      du compte s'écrit ce jour (le sien depuis `compte_propre_depuis`, celui du rôle `banque` avant), face au compte du rôle
--      `exploitant` du plan (PCG, art. 1211-10 : un apport ; un découvert, l'inverse). S nul : rien. Ses refus, dans cet ordre : le
--      compte d'un autre dossier, le principal, un dossier en engagement (BANQUENEUF-Q2), une date d'ouverture non dite, un jour
--      dans un exercice validé, un jour au plus tard celui de la balance reprise, aucun relevé de ce jour, des relevés qui se
--      contredisent.
--   3. `ecrire_solde_d_ouverture` (le clic) : l'accès, le verrou partagé de la validation, le compte du dossier (verrouillé : deux
--      clics concurrents se suivent), la forme, des lignes déjà validées qui ne changent plus ; puis l'écriture composée par l'application VÉRIFIÉE en multiensemble contre
--      celle que la base recompose, et écrite d'un tenant à la place de la précédente. Une composition VIDE retire, sans
--      recomposer : des lignes que la recomposition refuse désormais (une date d'ouverture effacée, un relevé retiré) se retirent
--      encore.
--   4. `garder_ecriture_solde_d_ouverture` : une ligne qui porte cette source ne s'écrit, ne se modifie ni ne se retire que par
--      cette fonction, la restauration d'une sauvegarde exceptée (le super-administrateur, avant tout exercice validé, comme
--      l'ouverture éclatée) et la suppression du dossier ; le compte cité est un compte de son dossier. Trois déclencheurs, chacun
--      sous son `when` : une ligne qui ne cite aucun compte ajouté n'appelle pas la fonction.
-- Ni table, ni policy : la colonne vit sous la policy du brouillon (le cabinet) ; aucune lecture n'est ouverte au client. Aucun
-- filet de la validation en base (BANQUENEUF-Q4) : la retenue est d'écran, comme VALID-BANQUE-Q1. La fonction du clic nomme la
-- suppression des lignes qu'elle remplace : la migration se COLLE (l'outil la retient). Aucune barre oblique inverse.
--
-- AVANT DE LA COLLER. Sa clé est la SECONDE entre `ecritures_brouillon` et `comptes_bancaires` : PostgREST refuse alors un
-- embarquement qui ne nomme pas sa relation (PGRST201). `agent-comptable` (`lister_ecritures`) embarque le compte de l'ouverture
-- éclatée depuis le brouillon : il la nomme depuis le 22/12/2026
-- (`comptes_bancaires!ecritures_brouillon_ouverture_compte_bancaire(compte)`, le faux PostgREST des Edge Functions lisant l'indice),
-- et doit être REDÉPLOYÉ avant le collage — sinon sa lecture des écritures tombe dès la migration en base. L'application n'embarque
-- rien entre ces deux tables (embarquementsNommes.test.ts le juge sur l'export).

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_sources text;
  v_f text;
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass
               and a.attname = 'compte_bancaire_ajoute_id' and not a.attisdropped)
     or to_regprocedure('public.solde_d_ouverture_attendu(uuid, uuid)') is not null
     or to_regprocedure('public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)') is not null
     or to_regprocedure('public.garder_ecriture_solde_d_ouverture()') is not null then
    raise exception 'La migration solde_d_ouverture_d_un_compte_ajoute est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if to_regclass('public.comptes_bancaires') is null or to_regclass('public.a_nouveaux') is null
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.comptes_bancaires'::regclass
                     and a.attname = 'ouvert_le' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                     and a.attname = 'compte_bancaire_id' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass
                     and a.attname = 'ouverture_compte_bancaire_id' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass
                     and a.attname = 'ecriture_libre_id' and not a.attisdropped)
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass
                     and a.attname = 'sortie_id' and not a.attisdropped)
     or to_regprocedure('public.admin_du_dossier(uuid)') is null or to_regprocedure('public.is_super_admin()') is null
     or not exists (select 1 from pg_trigger t where t.tgrelid = 'public.ecritures_brouillon'::regclass
                     and t.tgname = '_acces_avant_les_gardes' and not t.tgisinternal) then
    raise exception 'solde_d_ouverture_d_un_compte_ajoute : une table, une colonne, une fonction ou la porte d''accès du brouillon qu''elle suppose manque (comptes_bancaires, MCB1 ; l''ouverture éclatée, MCB5g ; l''écriture libre, EL2 ; les écritures des sorties, SORTIE3) : relire la base.';
  end if;
  -- Les sources du brouillon : celles d'hier, que sa contrainte « sans autre source » nomme, plus les colonnes neuves sœurs (EL2,
  -- MCB5g et SORTIE3 en production, INV2, LIA2 et AFF2 préparées), présentes ou non, qui reçoivent leur exclusion au § 1. Toute
  -- autre clé étrangère du brouillon, que cette migration ne nomme pas, la refuse : la relire.
  select string_agg(a.attname, ',' order by a.attname collate "C") into v_sources
    from pg_constraint c join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
   where c.conrelid = 'public.ecritures_brouillon'::regclass and c.contype = 'f'
     and a.attname not in ('affectation_id', 'ecriture_libre_id', 'operation_inventaire_id', 'ouverture_compte_bancaire_id', 'sortie_id', 'stock_de_cloture_id');
  if v_sources is distinct from
     'cotisation_id,declaration_tva_id,dossier_id,encaissement_id,facture_id,immobilisation_id,ligne_bancaire_id,operation_caisse_id,piece_id,vehicule_id' then
    raise exception 'solde_d_ouverture_d_un_compte_ajoute : les sources du brouillon ne sont plus celles que cette migration nomme (%) : sa contrainte « sans autre source » doit recevoir la nouvelle — relire la migration avant de l''appliquer.', v_sources;
  end if;
  -- Les fonctions qu'elle appelle et dont elle redit les mots, à l'empreinte de leur corps (les retours chariot écartés) :
  -- celles sur lesquelles elle a été écrite (la production à 332).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.cle_validation(uuid)', 'bcbb03363036aa6aa037c0b829e3382f'),
    ('public.compte_du_role(uuid, text)', '6108ab75d148aa2800484b89bb112c70'),
    ('public.exercice_fige(uuid, integer)', 'b70cbdd4a870f5e17e8e4c6851506bdc'),
    ('public.frontiere_validation(uuid)', '24a04846471ec5e8cdbae6f3b9f4a2e8')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'solde_d_ouverture_d_un_compte_ajoute : une fonction qu''elle appelle n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
end
$garde$;

-- ══ 1. La source de l'écriture du solde d'ouverture d'un compte ══
-- Sans action à la suppression : un compte que son solde d'ouverture cite ne se retire pas (le dossier, qui emporte l'un et
-- l'autre, si) ; la sauvegarde le dit `bloque`, comme l'ouverture éclatée.
alter table public.ecritures_brouillon add column compte_bancaire_ajoute_id uuid
  constraint ecritures_brouillon_compte_bancaire_ajoute references public.comptes_bancaires (id);
create index ecritures_brouillon_compte_bancaire_ajoute_id_idx on public.ecritures_brouillon (compte_bancaire_ajoute_id)
  where compte_bancaire_ajoute_id is not null;
-- Une ligne qui cite un compte ajouté ne cite aucune source d'hier : cette seule contrainte suffit, celles d'hier n'ont pas à le savoir.
alter table public.ecritures_brouillon add constraint ecritures_brouillon_solde_d_ouverture_sans_autre_source check (
  compte_bancaire_ajoute_id is null or num_nonnulls(piece_id, ligne_bancaire_id, immobilisation_id, vehicule_id, declaration_tva_id,
    cotisation_id, encaissement_id, facture_id, operation_caisse_id) = 0);
-- Les sources neuves sœurs en production (EL2, MCB5g, SORTIE3) : leur paire, en clair.
alter table public.ecritures_brouillon add constraint ecritures_brouillon_libre_hors_du_solde_d_ouverture
  check (ecriture_libre_id is null or compte_bancaire_ajoute_id is null);
alter table public.ecritures_brouillon add constraint ecritures_brouillon_ouverture_hors_du_solde_d_ouverture
  check (ouverture_compte_bancaire_id is null or compte_bancaire_ajoute_id is null);
alter table public.ecritures_brouillon add constraint ecritures_brouillon_sortie_hors_du_solde_d_ouverture
  check (sortie_id is null or compte_bancaire_ajoute_id is null);
-- Celles qui sont préparées (INV2, LIA2, AFF2) : la paire, si l'autre colonne est déjà là, au nom que l'autre migration poserait.
do $autres_sources$
begin
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'operation_inventaire_id' and not a.attisdropped) then
    execute 'alter table public.ecritures_brouillon add constraint ecritures_brouillon_inventaire_hors_du_solde_d_ouverture '
      || 'check (operation_inventaire_id is null or compte_bancaire_ajoute_id is null)';
  end if;
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'stock_de_cloture_id' and not a.attisdropped) then
    execute 'alter table public.ecritures_brouillon add constraint ecritures_brouillon_stock_hors_du_solde_d_ouverture '
      || 'check (stock_de_cloture_id is null or compte_bancaire_ajoute_id is null)';
  end if;
  if exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass and a.attname = 'affectation_id' and not a.attisdropped) then
    execute 'alter table public.ecritures_brouillon add constraint ecritures_brouillon_affectation_hors_du_solde_d_ouverture '
      || 'check (affectation_id is null or compte_bancaire_ajoute_id is null)';
  end if;
end
$autres_sources$;
comment on column public.ecritures_brouillon.compte_bancaire_ajoute_id is
  'BANQUE-NEUF-Q1 (A), conception 72 : le compte bancaire dont cette ligne est le solde d''ouverture, datée du jour où il entre au dossier (sa date d''ouverture), d''après le relevé contrôlé qui commence ce jour, face au compte de l''exploitant ; écrite par ecrire_solde_d_ouverture seule, sans autre source.';

-- ══ 2. Le solde d'ouverture que le relevé commande ══
-- Aux droits de l'appelant, qu'aucun rôle de l'API n'exécute : le clic (security definer) l'appelle, et ses refus partent d'ici.
create function public.solde_d_ouverture_attendu(p_dossier_id uuid, p_compte_bancaire_id uuid)
returns table (compte text, sens text, centimes bigint, libelle text)
language plpgsql
stable
set search_path = public
as $$
declare
  v_compte record;
  v_mode text;
  v_frontiere date;
  v_reprise date;
  v_nb integer;
  v_soldes integer;
  v_solde numeric;
  v_centimes bigint;
  v_banque text;
  v_exploitant text;
  v_libelle text;
begin
  select c.libelle, c.principal, c.compte, c.compte_propre_depuis, c.ouvert_le into v_compte
    from public.comptes_bancaires c where c.id = p_compte_bancaire_id and c.dossier_id = p_dossier_id;
  if not found then
    raise exception 'Ce compte bancaire n''est pas un compte de ce dossier.' using errcode = '23503';
  end if;
  if v_compte.principal then
    raise exception 'Le compte principal suit le compte de banque du plan : son solde d''ouverture est l''ouverture du dossier (la balance reprise, ou les soldes reportés).' using errcode = '23514';
  end if;
  select d.mode_comptable into v_mode from public.dossiers d where d.id = p_dossier_id;
  if v_mode is distinct from 'tresorerie' then
    raise exception 'Le solde d''ouverture d''un compte ajouté ne s''écrit, pour l''instant, que dans un dossier tenu en trésorerie.' using errcode = '23514';
  end if;
  if v_compte.ouvert_le is null then
    raise exception 'Le compte bancaire « % » ne dit pas sa date d''ouverture : la dire dans sa fiche, le jour où il entre au dossier, avant d''écrire son solde d''ouverture.',
      v_compte.libelle using errcode = '23514';
  end if;
  v_frontiere := public.frontiere_validation(p_dossier_id);
  if v_frontiere is not null and v_compte.ouvert_le <= v_frontiere then
    raise exception '% : le compte bancaire « % », ouvert le %, y est tenu, et son solde d''ouverture ne s''y écrit plus ; s''il n''entre au dossier qu''après, dire ce jour dans sa fiche.',
      public.exercice_fige(p_dossier_id, extract(year from v_compte.ouvert_le)::integer), v_compte.libelle,
      to_char(v_compte.ouvert_le, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  select max(a.date) into v_reprise from public.a_nouveaux a where a.dossier_id = p_dossier_id;
  if v_reprise is not null and v_compte.ouvert_le <= v_reprise then
    raise exception 'Le compte bancaire « % » est ouvert le %, au plus tard le jour de la balance reprise (%) : son solde est celui de la reprise.',
      v_compte.libelle, to_char(v_compte.ouvert_le, 'DD/MM/YYYY'), to_char(v_reprise, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  -- Le solde du début du jour E : celui d'un relevé contrôlé du compte qui commence ce jour et boucle (sa convention, le matin ou
  -- la veille au soir, dit le même instant : avant les opérations de E).
  select count(*), count(distinct r.solde_initial), min(r.solde_initial) into v_nb, v_soldes, v_solde
    from public.controles_releves_bancaires r
   where r.dossier_id = p_dossier_id and r.compte_bancaire_id = p_compte_bancaire_id
     and r.periode_debut = v_compte.ouvert_le and r.coherent;
  if v_nb = 0 then
    raise exception 'Aucun relevé contrôlé du compte bancaire « % » qui boucle ne commence le %, sa date d''ouverture : importer ce relevé, ou dire dans sa fiche le jour où commence son premier relevé, avant d''écrire son solde d''ouverture.',
      v_compte.libelle, to_char(v_compte.ouvert_le, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  if v_soldes > 1 then
    raise exception 'Les relevés du compte bancaire « % » qui commencent le % disent des soldes d''ouverture différents : l''un d''eux ne dit pas le bon, et son solde d''ouverture ne s''écrit pas.',
      v_compte.libelle, to_char(v_compte.ouvert_le, 'DD/MM/YYYY') using errcode = '23514';
  end if;
  -- Un solde au centime (numeric(12,2)) : ses centimes, exacts.
  v_centimes := (v_solde * 100)::bigint;
  if v_centimes = 0 then
    return;
  end if;
  v_banque := case when v_compte.ouvert_le < v_compte.compte_propre_depuis then public.compte_du_role(p_dossier_id, 'banque')
                   else v_compte.compte end;
  v_exploitant := public.compte_du_role(p_dossier_id, 'exploitant');
  v_libelle := format('Solde d''ouverture du %s au %s', v_compte.compte, to_char(v_compte.ouvert_le, 'DD/MM/YYYY'));
  return query values
    (v_banque, case when v_centimes > 0 then 'debit' else 'credit' end, abs(v_centimes), v_libelle),
    (v_exploitant, case when v_centimes > 0 then 'credit' else 'debit' end, abs(v_centimes), v_libelle);
end
$$;
revoke all on function public.solde_d_ouverture_attendu(uuid, uuid) from public, anon, authenticated;
comment on function public.solde_d_ouverture_attendu(uuid, uuid) is
  'BANQUE-NEUF-Q1 (A) : le solde d''ouverture d''un compte bancaire ajouté, en centimes entiers — au jour de sa date d''ouverture, le solde initial du relevé contrôlé qui commence ce jour, au 512 où sa banque s''écrit ce jour, face au compte du rôle exploitant ; rien pour un solde nul ; refusé, dans l''ordre, pour un compte d''un autre dossier, le principal, un dossier en engagement, une date d''ouverture non dite, un jour dans un exercice validé ou au plus tard celui de la balance reprise, aucun relevé de ce jour, des relevés qui se contredisent.';

-- ══ 3. Le clic : l'écriture du solde d'ouverture, vérifiée ══
create function public.ecrire_solde_d_ouverture(p_dossier_id uuid, p_compte_bancaire_id uuid, p_ecritures jsonb) returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_libelle text;
  v_ouvert date;
  v_frontiere date;
  v_fige date;
  v_attendues jsonb;
  v_conforme boolean;
  v_nb integer;
begin
  if not public.admin_du_dossier(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  -- Le verrou partagé du dossier, celui des déclencheurs : une validation en cours finit d'abord, et la frontière lue ici est
  -- celle qu'ils liront. Puis le compte, verrouillé : deux clics de deux sessions sur le même compte se suivent (sans lui, le
  -- retrait de la seconde ne voit pas les lignes que la première vient d'insérer, et le solde s'écrit deux fois), et sa date
  -- d'ouverture ne change pas sous la recomposition.
  perform pg_advisory_xact_lock_shared(public.cle_validation(p_dossier_id));
  select c.libelle, c.ouvert_le into v_libelle, v_ouvert
    from public.comptes_bancaires c where c.id = p_compte_bancaire_id and c.dossier_id = p_dossier_id for update;
  if not found then
    raise exception 'Ce compte bancaire n''est pas un compte de ce dossier.' using errcode = '23503';
  end if;
  if jsonb_typeof(p_ecritures) is distinct from 'array'
     or exists (select 1 from jsonb_array_elements(p_ecritures) e(valeur)
                 where jsonb_typeof(e.valeur) is distinct from 'object'
                    or jsonb_typeof(e.valeur -> 'compte') is distinct from 'string'
                    or jsonb_typeof(e.valeur -> 'sens') is distinct from 'string'
                    or jsonb_typeof(e.valeur -> 'montant') is distinct from 'number'
                    or jsonb_typeof(e.valeur -> 'libelle') is distinct from 'string') then
    raise exception 'Le solde d''ouverture proposé est incomplet.' using errcode = '22023';
  end if;
  v_frontiere := public.frontiere_validation(p_dossier_id);
  select min(e.date) into v_fige from public.ecritures_brouillon e
   where e.dossier_id = p_dossier_id and e.compte_bancaire_ajoute_id = p_compte_bancaire_id and e.date <= v_frontiere;
  if v_fige is not null then
    raise exception '% : le solde d''ouverture du compte bancaire « % » ne change plus.',
      public.exercice_fige(p_dossier_id, extract(year from v_fige)::integer), v_libelle using errcode = '23514';
  end if;
  if jsonb_array_length(p_ecritures) = 0 then
    -- Le retrait : rien à vérifier, rien d'écrit.
    v_attendues := '[]'::jsonb;
  else
    -- L'écriture attendue, recomposée ici une fois (ses refus partent d'ici), puis comparée en MULTIENSEMBLE à la proposée :
    -- autant de lignes, chacune présente à l'égalité exacte des centimes — un montant qui n'est pas au centime n'égale aucun
    -- nombre entier de centimes.
    select coalesce(jsonb_agg(to_jsonb(a)), '[]'::jsonb) into v_attendues
      from public.solde_d_ouverture_attendu(p_dossier_id, p_compte_bancaire_id) a;
    with attendues as (
      select a ->> 'compte' as compte, a ->> 'sens' as sens, (a ->> 'centimes')::numeric as centimes, a ->> 'libelle' as libelle
        from jsonb_array_elements(v_attendues) a
    ), recues as (
      select e.valeur ->> 'compte' as compte, e.valeur ->> 'sens' as sens, (e.valeur ->> 'montant')::numeric * 100 as centimes,
             e.valeur ->> 'libelle' as libelle
        from jsonb_array_elements(p_ecritures) e(valeur)
    )
    select (select count(*) from recues) = (select count(*) from attendues)
       and not exists (select compte, sens, centimes, libelle from attendues
                       except all select compte, sens, centimes, libelle from recues)
      into v_conforme;
    if not coalesce(v_conforme, false) then
      raise exception 'Le solde d''ouverture proposé n''est pas celui que le relevé du % commande : le recomposer.',
        to_char(v_ouvert, 'DD/MM/YYYY') using errcode = '22023';
    end if;
  end if;

  -- Le déclencheur ne laisse écrire et retirer ces lignes qu'à cette fonction, pour ce compte.
  perform set_config('jd.solde_d_ouverture', p_compte_bancaire_id::text, true);
  delete from public.ecritures_brouillon
   where dossier_id = p_dossier_id and compte_bancaire_ajoute_id = p_compte_bancaire_id;
  insert into public.ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, compte_bancaire_ajoute_id)
  select p_dossier_id, v_ouvert, a ->> 'compte', a ->> 'libelle', round((a ->> 'centimes')::numeric / 100, 2), a ->> 'sens',
         'proposee', p_compte_bancaire_id
    from jsonb_array_elements(v_attendues) a;
  get diagnostics v_nb = row_count;
  perform set_config('jd.solde_d_ouverture', '', true);
  return v_nb;
end
$$;
revoke all on function public.ecrire_solde_d_ouverture(uuid, uuid, jsonb) from public, anon;
grant execute on function public.ecrire_solde_d_ouverture(uuid, uuid, jsonb) to authenticated;
comment on function public.ecrire_solde_d_ouverture(uuid, uuid, jsonb) is
  'BANQUE-NEUF-Q1 (A) : écrit, à la place de la précédente, l''écriture du solde d''ouverture d''un compte bancaire ajouté, vérifiée contre solde_d_ouverture_attendu ; une composition vide retire. Cabinet du dossier.';

-- ══ 4. La garde ══
-- `ecrire_solde_d_ouverture` pose le réglage LOCAL `jd.solde_d_ouverture` à l'identifiant du compte autour de son retrait et de son
-- insertion, et le remet à vide ; une ligne qui cite un compte ajouté ne s'insère, ne se retire ni ne change sans lui. Trois
-- passages, qui ne refusent rien d'autre : la restauration du super-administrateur INSÈRE avant tout exercice validé du dossier ;
-- la suppression du dossier RETIRE (il n'est déjà plus en base) ; la validation pose ses quatorze colonnes, que la liste de la
-- modification ne nomme pas. Aucun rôle de session ne l'exécute ; la porte d'accès du brouillon (`_acces_avant_les_gardes`) la
-- précède à l'insertion et à la modification.
create function public.garder_ecriture_solde_d_ouverture() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_reglage text := coalesce(current_setting('jd.solde_d_ouverture', true), '');
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.dossiers where id = old.dossier_id)
       or v_reglage = old.compte_bancaire_ajoute_id::text then
      return old;
    end if;
    raise exception 'Le solde d''ouverture d''un compte bancaire ne se retire que par sa fonction.' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    raise exception 'Le solde d''ouverture d''un compte bancaire ne se modifie pas : il se recompose.' using errcode = '42501';
  end if;
  if v_reglage is distinct from new.compte_bancaire_ajoute_id::text
     and not (public.is_super_admin()
              and not exists (select 1 from public.exercices_valides v where v.dossier_id = new.dossier_id)) then
    raise exception 'Le solde d''ouverture d''un compte bancaire ne s''écrit que par sa fonction.' using errcode = '42501';
  end if;
  if not exists (select 1 from public.comptes_bancaires c
                  where c.id = new.compte_bancaire_ajoute_id and c.dossier_id = new.dossier_id) then
    raise exception 'Le compte bancaire d''un solde d''ouverture est un compte de son dossier.' using errcode = '23503';
  end if;
  return new;
end
$$;
revoke all on function public.garder_ecriture_solde_d_ouverture() from public, anon, authenticated;
create trigger ecritures_brouillon_solde_d_ouverture before insert on public.ecritures_brouillon
  for each row when (new.compte_bancaire_ajoute_id is not null) execute function public.garder_ecriture_solde_d_ouverture();
create trigger ecritures_brouillon_solde_d_ouverture_modification
  before update of compte_bancaire_ajoute_id, dossier_id, date, compte, sens, montant, libelle on public.ecritures_brouillon
  for each row when (old.compte_bancaire_ajoute_id is not null or new.compte_bancaire_ajoute_id is not null)
  execute function public.garder_ecriture_solde_d_ouverture();
create trigger ecritures_brouillon_solde_d_ouverture_retrait before delete on public.ecritures_brouillon
  for each row when (old.compte_bancaire_ajoute_id is not null) execute function public.garder_ecriture_solde_d_ouverture();

-- ══ 5. La garde de fin ══
do $fin$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.ecritures_brouillon'::regclass
                  and conname = 'ecritures_brouillon_solde_d_ouverture_sans_autre_source' and contype = 'c' and convalidated)
     or not exists (select 1 from pg_constraint where conrelid = 'public.ecritures_brouillon'::regclass
                     and conname = 'ecritures_brouillon_compte_bancaire_ajoute' and contype = 'f' and confdeltype = 'a')
     or not exists (select 1 from pg_proc where oid = 'public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)'::regprocedure
                     and prosecdef and proconfig @> array['search_path=public'])
     or not exists (select 1 from pg_proc where oid = 'public.garder_ecriture_solde_d_ouverture()'::regprocedure
                     and prosecdef and proconfig @> array['search_path=public'])
     or not exists (select 1 from pg_proc where oid = 'public.solde_d_ouverture_attendu(uuid, uuid)'::regprocedure
                     and not prosecdef and proconfig @> array['search_path=public'])
     or has_function_privilege('anon', 'public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)', 'execute')
     or not has_function_privilege('authenticated', 'public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)', 'execute')
     or has_function_privilege('authenticated', 'public.solde_d_ouverture_attendu(uuid, uuid)', 'execute')
     or has_function_privilege('anon', 'public.solde_d_ouverture_attendu(uuid, uuid)', 'execute')
     or has_function_privilege('authenticated', 'public.garder_ecriture_solde_d_ouverture()', 'execute')
     or has_function_privilege('anon', 'public.garder_ecriture_solde_d_ouverture()', 'execute') then
    raise exception 'Garde de fin : la colonne, ses contraintes, ou la sécurité et les droits des fonctions ne sont pas ceux que la migration pose.';
  end if;
  if (select string_agg(pg_get_triggerdef(t.oid), ' | ' order by t.tgname collate "C") from pg_trigger t
       where t.tgrelid = 'public.ecritures_brouillon'::regclass and not t.tgisinternal and t.tgenabled = 'O'
         and t.tgfoid = 'public.garder_ecriture_solde_d_ouverture()'::regprocedure)
     is distinct from 'CREATE TRIGGER ecritures_brouillon_solde_d_ouverture BEFORE INSERT ON public.ecritures_brouillon FOR EACH ROW WHEN ((new.compte_bancaire_ajoute_id IS NOT NULL)) EXECUTE FUNCTION garder_ecriture_solde_d_ouverture()'
        || ' | CREATE TRIGGER ecritures_brouillon_solde_d_ouverture_modification BEFORE UPDATE OF compte_bancaire_ajoute_id, dossier_id, date, compte, sens, montant, libelle ON public.ecritures_brouillon FOR EACH ROW WHEN (((old.compte_bancaire_ajoute_id IS NOT NULL) OR (new.compte_bancaire_ajoute_id IS NOT NULL))) EXECUTE FUNCTION garder_ecriture_solde_d_ouverture()'
        || ' | CREATE TRIGGER ecritures_brouillon_solde_d_ouverture_retrait BEFORE DELETE ON public.ecritures_brouillon FOR EACH ROW WHEN ((old.compte_bancaire_ajoute_id IS NOT NULL)) EXECUTE FUNCTION garder_ecriture_solde_d_ouverture()' then
    raise exception 'Garde de fin : les déclencheurs du solde d''ouverture ne sont pas ceux que la migration pose.';
  end if;
end
$fin$;

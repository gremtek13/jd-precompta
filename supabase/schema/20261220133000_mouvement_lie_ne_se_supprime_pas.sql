-- UN MOUVEMENT DU RELEVÉ DÉJÀ CLASSÉ OU ÉCRIT NE SE SUPPRIME PLUS, SAUF AVEC SON DOSSIER (MOUV-SUPPR-Q1, tranchée par le cabinet
-- le 19/12/2026 : « une garde en base qui refuse la suppression d'un mouvement lié »).
-- Migration PRÉPARÉE n° 62, pas appliquée. VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique.
-- Son essai : supabase/essais/mouvementLieNeSeSupprimePas.sql (une réplique seulement) ; son retour :
-- supabase/preparees/retour/20261219180100_retour_mouvement_lie_ne_se_supprime_pas.sql. Aucun écran ne supprime un mouvement lié :
-- le seul geste qui en supprime un, le remède d'un relevé qui ne tient plus (`retirerLeMouvement`, src/lib/remedeDuReleveLecture.ts,
-- derrière REMEDE_DU_RELEVE_PREVU baissé), ne retire qu'un mouvement à traiter ou ignoré, sans virement personnel, sans aucune
-- colonne de classement, hors de la connexion bancaire, et que rien ne cite (`refusDesCitations` : ni encaissement, ni écriture,
-- ni précision, ni proposition, ni association) — un mouvement que cette garde laisse passer. Aucune fonction de la base ni aucune
-- Edge Function ne supprime un mouvement : seule la suppression d'un dossier (sa cascade) en emporte.
--
-- LE DÉFAUT. Sur un exercice OUVERT, la base accepte la suppression directe d'un mouvement rapproché ou classé (la policy
-- `lignes_bancaires_all`, `admin_du_dossier`, l'ouvre au cabinet) : ses écritures du brouillon perdent leur lien
-- (`ecritures_brouillon.ligne_bancaire_id`, mise à nul par la clé) et restent sans source — la validation les refuse ensuite
-- (« écritures que rien ne rattache »), sans plus dire d'où elles venaient — ; ses parts de ventilation et de règlement groupé, et
-- son association à un paiement de l'assurance maladie, partent en cascade, et les pièces qu'elles payaient ne le sont plus. Seuls
-- un exercice validé (`garder_mouvement_valide`) et un encaissement de facture (sa clé, sans action, sous un message anglais) la
-- refusent aujourd'hui.
--
-- LA RÈGLE. La suppression d'un mouvement se refuse (23514) dès que le mouvement porte quoi que ce soit qui l'écrit ou le classe,
-- au jugement même de la préparée 61 (MOUV-DATE-Q1), recopié à la lettre : un statut « rapprochee » (pièce, catégorie,
-- ventilation, règlement groupé, compte de bilan, emprunt, cotisation, déclaration de TVA, encaissements de factures), un virement
-- personnel (`prelevement_personnel`), une ligne du brouillon qui le cite, un encaissement de facture, une part de ventilation,
-- une part de règlement groupé, une association à un paiement de l'assurance maladie. Un mouvement libre (« à traiter », ou ignoré
-- sans virement personnel, et que rien de cela ne cite) se supprime comme hier. Les deux autres tables qui citent un mouvement ne
-- le classent pas et ne retiennent rien, ici comme dans la 61 : la pièce que le client a proposée (`justificatifs_proposes`) et
-- le fil des précisions (`precisions_mouvements`) partent en cascade avec lui, comme leur table l'a voulu à sa création (une
-- proposition « ne se supprime qu'avec sa pièce, son mouvement ou son dossier » ; une précision, le cabinet la retire seul,
-- `precisions_mouvements_suppression_cabinet`) — aucune écriture ne les lit, rien ne reste sans source ; l'écran du remède, plus
-- strict, les dit avant le clic. La garde de tête exige que les tables qui citent `lignes_bancaires` soient exactement ces sept
-- (cinq qui le lient, deux qui ne le lient pas) : une huitième fait relire la migration.
-- Pour tout auteur, le propriétaire et le super-administrateur compris — sauf la suppression du dossier entier : sa cascade
-- passe, la garde lisant le dossier comme le gel le lit (`not exists` du dossier : il est déjà parti quand la cascade atteint ses
-- mouvements ; la forme que le contrôle 141 de validationExercice.sql reconnaît). Une restauration INSÈRE ; interrompue, elle se
-- retire par la suppression de son dossier (RESTAU-Q2), cascade comprise. Remède : retirer d'abord ce qui classe le mouvement
-- (annuler son rapprochement, retirer son affectation, défaire son association), puis le supprimer.
--
-- SON RANG. Une garde BEFORE de la suppression, par ligne. Sur une suppression, une seule autre garde BEFORE tire sur
-- `lignes_bancaires` : le gel d'un exercice validé (`lignes_bancaires_figees_par_la_validation`), dont le refus, plus précis, se
-- dit d'abord ; la sienne (`lignes_bancaires_liees_ne_se_suppriment_pas`) tire après lui, dans l'ordre des noms, et reste la
-- dernière garde BEFORE de la suppression. Son nom la range aussi AVANT la garde de la 61
-- (`lignes_bancaires_une_fois_ecrites_gardent_date_et_montant`) et la garde de l'ouverture de la caisse (que caisse.sql, 230d,
-- veut la dernière des gardes de la ligne par son nom), et `lignes_bancaires_vers_un_autre_dossier` reste la dernière des BEFORE
-- (SECU4-Q2, CATDOS2-Q1) : la 61 et celle-ci se collent dans n'importe quel ordre, leurs gardes de tête et de fin justes.
-- Sa fonction, en security definer (une lecture des tables citantes sous la RLS de l'appelant pourrait ne rien voir, et la garde
-- se tairait), n'est exécutable par aucun rôle de l'API. La porte `_acces_avant_les_gardes` (GARDES-Q1) ne la concerne pas : sur
-- une suppression, la policy (USING) écarte la ligne AVANT tout déclencheur — qui ne voit pas le mouvement ne le supprime pas
-- (zéro ligne) et n'apprend rien de la garde. Une écriture qui se pose pendant la suppression la heurte par la clé : la ligne qui
-- cite prend un verrou partagé sur le mouvement, que la suppression attend, puis la garde la lit ; ou la suppression passe d'abord,
-- et la clé refuse la ligne qui citerait un mouvement parti.
--
-- AVEC LES AUTRES PRÉPARÉES. Elle se suffit : sa fonction est à elle (MOUV-SUPPR-Q1 tranchée, MOUV-DATE-Q1 pas encore, et le
-- cabinet peut accepter l'une sans l'autre), son jugement recopié de la 61 — son essai compare les deux textes quand la 61 est en
-- base, et src/lib/mouvementLieNeSeSupprimePas.test.ts les deux fichiers. L'en-tête de la 61 prévoyait d'y reprendre sa fonction ;
-- une fonction commune ferait dépendre l'une de l'autre, et le retour de l'une défaire l'autre. La 57 (`verrou_de_la_piece_reglee`)
-- pose deux déclencheurs AFTER de l'insertion et de la modification ; la 59 (en production, 329) un filet différé sur
-- `exercices_valides` ; la 60 ne touche pas au relevé : aucun ne se heurte à celle-ci, dans aucun ordre.
--
-- CE QUI CHANGE, ET RIEN D'AUTRE : une fonction et un déclencheur. Ni table, ni colonne, ni policy, ni droit ouvert, ni donnée :
-- la garde ne juge qu'une suppression à venir, et aucun mouvement en base ne change. Aucune instruction de retrait ni de vidage,
-- aucune barre oblique inverse, aucune fonction remplacée ; le mot de l'évènement du déclencheur figure comme dans les gardes de
-- suppression posées par l'outil (298, 300, 321) : par l'outil.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_citantes text;
begin
  if to_regclass('public.lignes_bancaires') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.lignes_bancaires'::regclass
                     and tgname = 'lignes_bancaires_figees_par_la_validation' and (tgtype & 2) <> 0 and (tgtype & 8) <> 0
                     and tgfoid = 'public.garder_mouvement_valide()'::regprocedure)
     or not exists (select 1 from pg_constraint where conrelid = 'public.lignes_bancaires'::regclass and contype = 'f'
                     and confrelid = 'public.dossiers'::regclass and confdeltype = 'c') then
    raise exception 'La migration mouvement_lie_ne_se_supprime_pas suit le gel des exercices validés (garder_mouvement_valide) et suppose les mouvements emportés par leur dossier : relire la base.';
  end if;
  if to_regprocedure('public.garder_suppression_d_un_mouvement_lie()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.lignes_bancaires'::regclass
                 and tgname = 'lignes_bancaires_liees_ne_se_suppriment_pas') then
    raise exception 'La migration mouvement_lie_ne_se_supprime_pas est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les tables qui citent un mouvement, telles que la garde les connaît : une neuve fait relire ce qui écrit un mouvement.
  select string_agg(c.conrelid::regclass::text || '.' || a.attname, ',' order by c.conrelid::regclass::text collate "C")
    into v_citantes
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
   where c.contype = 'f' and c.confrelid = 'public.lignes_bancaires'::regclass;
  if v_citantes is distinct from 'ecritures_brouillon.ligne_bancaire_id,encaissements_factures.ligne_bancaire_id,justificatifs_proposes.ligne_bancaire_id,paiements_assurance_maladie_mouvements.ligne_bancaire_id,precisions_mouvements.ligne_bancaire_id,reglements_groupes.ligne_bancaire_id,ventilations_bancaires.ligne_bancaire_id' then
    raise exception 'mouvement_lie_ne_se_supprime_pas : les tables qui citent un mouvement ne sont plus celles sur lesquelles elle a été écrite (%) : relire la migration.', v_citantes;
  end if;
  -- Aucune garde BEFORE de la suppression ne porte un nom qui la ferait tirer après celle-ci : une neuve, plus précise, doit dire
  -- son refus avant.
  if exists (select 1 from pg_trigger t where t.tgrelid = 'public.lignes_bancaires'::regclass and not t.tgisinternal
              and (t.tgtype & 2) <> 0 and (t.tgtype & 8) <> 0
              and t.tgname collate "C" > 'lignes_bancaires_liees_ne_se_suppriment_pas') then
    raise exception 'mouvement_lie_ne_se_supprime_pas : une garde BEFORE de la suppression d''un mouvement tirerait après elle : relire son rang.';
  end if;
end
$garde$;

-- ══ 1. La garde ══
create function public.garder_suppression_d_un_mouvement_lie() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raison text;
begin
  -- La suppression du dossier entier : sa cascade passe (le dossier est déjà parti quand elle atteint ses mouvements).
  if not exists (select 1 from public.dossiers where id = old.dossier_id) then
    return old;
  end if;
  -- Ce qui écrit ou classe le mouvement, la première raison trouvée : le jugement de la préparée 61, recopié à la lettre.
  v_raison := case
    when old.statut = 'rapprochee' then 'rapproché ou classé'
    when old.prelevement_personnel then 'classé en mouvement personnel'
    when exists (select 1 from public.ecritures_brouillon e where e.ligne_bancaire_id = old.id) then 'écrit au brouillon'
    when exists (select 1 from public.encaissements_factures e where e.ligne_bancaire_id = old.id) then 'cité par un encaissement de facture'
    when exists (select 1 from public.ventilations_bancaires v where v.ligne_bancaire_id = old.id) then 'ventilé'
    when exists (select 1 from public.reglements_groupes r where r.ligne_bancaire_id = old.id) then 'cité par un règlement groupé'
    when exists (select 1 from public.paiements_assurance_maladie_mouvements p where p.ligne_bancaire_id = old.id)
      then 'associé à un paiement de l''assurance maladie'
  end;
  if v_raison is not null then
    raise exception 'Le mouvement du relevé du % (% €) est déjà % : il ne se supprime plus. Retirez d''abord ce qui le classe, dans l''onglet Banque.',
      to_char(old.date, 'DD/MM/YYYY'), replace(to_char(old.montant, 'FM999999999990.00'), '.', ','), v_raison
      using errcode = '23514';
  end if;
  return old;
end
$$;
revoke all on function public.garder_suppression_d_un_mouvement_lie() from public, anon, authenticated, service_role;
comment on function public.garder_suppression_d_un_mouvement_lie() is
  'Garde de lignes_bancaires (MOUV-SUPPR-Q1) : un mouvement que quelque chose écrit ou classe (un statut « rapprochee », un mouvement personnel, une ligne du brouillon, un encaissement de facture, une ventilation, un règlement groupé, une association à un paiement de l''assurance maladie — le jugement de la préparée 61) ne se supprime plus, pour tout auteur, sauf avec son dossier ; un mouvement libre se supprime comme hier. Tire après le gel d''un exercice validé, la dernière garde BEFORE de la suppression.';
create trigger lignes_bancaires_liees_ne_se_suppriment_pas
  before delete on public.lignes_bancaires
  for each row
  execute function public.garder_suppression_d_un_mouvement_lie();

-- ══ 2. La garde de fin ══
do $fin$
begin
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.lignes_bancaires'::regclass
                    and t.tgname = 'lignes_bancaires_liees_ne_se_suppriment_pas' and t.tgenabled = 'O'
                    and t.tgfoid = 'public.garder_suppression_d_un_mouvement_lie()'::regprocedure
                    and pg_get_triggerdef(t.oid) = 'CREATE TRIGGER lignes_bancaires_liees_ne_se_suppriment_pas BEFORE DELETE ON public.lignes_bancaires FOR EACH ROW EXECUTE FUNCTION garder_suppression_d_un_mouvement_lie()')
     or not exists (select 1 from pg_proc where oid = 'public.garder_suppression_d_un_mouvement_lie()'::regprocedure
                     and prosecdef and proconfig @> array['search_path=public'])
     or has_function_privilege('anon', 'public.garder_suppression_d_un_mouvement_lie()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_suppression_d_un_mouvement_lie()', 'execute')
     or has_function_privilege('service_role', 'public.garder_suppression_d_un_mouvement_lie()', 'execute') then
    raise exception 'Garde de fin : le déclencheur ou la fonction de la garde de la suppression d''un mouvement lié ne sont pas ceux que la migration pose.';
  end if;
  -- Son rang, dans l'ordre des noms, octet par octet : la dernière des gardes BEFORE de la suppression, le gel avant elle ; et la
  -- dernière des BEFORE reste le changement de dossier.
  if (select array_agg(t.tgname order by t.tgname collate "C" desc) from pg_trigger t
       where t.tgrelid = 'public.lignes_bancaires'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0 and (t.tgtype & 8) <> 0)
       [1:2] is distinct from array['lignes_bancaires_liees_ne_se_suppriment_pas', 'lignes_bancaires_figees_par_la_validation']::name[]
     or (select array_agg(t.tgname order by t.tgname collate "C" desc) from pg_trigger t
          where t.tgrelid = 'public.lignes_bancaires'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
          [1] is distinct from 'lignes_bancaires_vers_un_autre_dossier'::name then
    raise exception 'Garde de fin : la garde de la suppression d''un mouvement lié ne tire pas après le gel, en dernière garde de la suppression.';
  end if;
end
$fin$;

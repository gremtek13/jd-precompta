-- UN MOUVEMENT DU RELEVÉ DÉJÀ CLASSÉ OU ÉCRIT NE CHANGE PLUS NI DE DATE NI DE MONTANT (MOUV-DATE-Q1, posée au cabinet le
-- 19/12/2026, PAS ENCORE TRANCHÉE : ce fichier prépare sa réponse recommandée, « une garde en base »).
-- Migration PRÉPARÉE n° 61, pas appliquée. VERSION PROVISOIRE : le fichier prendra la version que portera sa ligne d'historique.
-- Son essai : supabase/essais/mouvementEcritGardeSaDate.sql (une réplique seulement) ; son retour :
-- supabase/preparees/retour/20261219170100_retour_mouvement_ecrit_garde_sa_date.sql. Aucun écran : aucun ne change la date ni le
-- montant d'un mouvement (les seules mises à jour de `lignes_bancaires` du navigateur posent `statut` et `piece_id`, BanqueTab.tsx),
-- ni aucune fonction de la base (elles posent le statut, la pièce, la catégorie, le compte de bilan, l'échéance, l'emprunt, la
-- déclaration de TVA, le mode de règlement), ni aucune Edge Function. La restauration INSÈRE ; elle ne met rien à jour.
--
-- LE DÉFAUT (deux relectures du 19/12/2026, établi sur une réplique le même jour). La date et le montant d'un mouvement se
-- changent par l'API (la policy `lignes_bancaires_all`, `admin_du_dossier`, ouvre UPDATE sur toute colonne) ; seul le compte
-- bancaire est gardé (`poser_compte_bancaire`, MCB), et seul un mouvement d'un exercice validé est figé (`garder_mouvement_valide`).
-- Sur un exercice OUVERT, un mouvement classé garde son écriture à l'ancienne date et à l'ancien montant, éventuellement dans un
-- autre exercice : affecté à une catégorie le 05/03/2025 puis daté du 10/02/2026, son écriture reste en 2025 ; `valider_exercice`
-- (2025) l'accepte et la fige dans le FEC, sans que l'écran le voie pour 2025 (ses préalables jugent les mouvements DATÉS de
-- l'exercice ; seule la concordance de la 2035 attrape un compte de résultat, jamais un compte de bilan, et rien en engagement) ;
-- puis l'écriture ne se retire plus (« L'écriture de ce mouvement est validée »), et 2026 compte une charge qu'il n'écrit pas. La
-- préparée 59 ferme le cas des cotisations à la validation ; ici la cause, pour toutes les sortes d'écritures du relevé.
--
-- LA RÈGLE. Le changement de `date` ou de `montant` d'un mouvement se refuse (23514) dès que le mouvement porte quoi que ce soit
-- qui l'écrit ou le classe : un statut « rapprochee » (pièce, catégorie, ventilation, règlement groupé, compte de bilan, emprunt,
-- cotisation, déclaration de TVA, encaissements de factures), un virement personnel (`prelevement_personnel`), une ligne du
-- brouillon qui le cite (`ecritures_brouillon.ligne_bancaire_id`, lignes propres, d'une pièce ou d'une vente facturée), un
-- encaissement de facture, une part de ventilation, une part de règlement groupé, une association à un paiement de l'assurance
-- maladie. Un mouvement libre (« à traiter », ou ignoré sans virement personnel, et que rien ne cite) se change comme hier :
-- plusieurs essais de la base le font, et rien ne s'en compte. Deux tables qui citent un mouvement ne le classent pas, et ne
-- retiennent rien : `justificatifs_proposes` (la proposition du client) et `precisions_mouvements` (le fil de précisions). La garde
-- de tête exige que les tables qui citent `lignes_bancaires` soient exactement ces sept : une huitième fait relire la migration.
-- Pour tout auteur, le propriétaire et le super-administrateur compris : la restauration n'en a pas besoin (elle insère), et
-- la suppression du dossier non plus (elle supprime). Remède : retirer d'abord ce qui l'écrit, puis le changer, et le classer de
-- nouveau — ce que l'écran n'offre pas, la date et le montant venant du relevé importé.
--
-- SON RANG. Une garde BEFORE UPDATE OF date, montant, par ligne, sous condition d'un changement réel. Les gardes BEFORE tirent
-- dans l'ordre de leur nom : la sienne (`lignes_bancaires_une_fois_ecrites_gardent_date_et_montant`) tire APRÈS toutes celles qui
-- jugent une date — l'exercice figé (`…_figees_par_la_validation`), la période du compte (`…_garde_du_compte_bancaire`), la pièce
-- citée d'une reprise (`…_piece_d_une_facture_reprise`), l'ouverture de la caisse (`…_sur_la_caisse_depuis_l_ouverture`) —, qui
-- disent d'abord leur refus, plus précis ; et AVANT `…_vers_un_autre_dossier`, qui reste la dernière des BEFORE (SECU4-Q2,
-- CATDOS2-Q1) et ne tire que sur `dossier_id`. Les refus différés (la caisse jamais négative, le reçu d'une pièce citée) ne parlent
-- plus pour un mouvement classé dont la date ou le montant change : celle-ci refuse avant eux. Sa fonction, en security definer
-- (une lecture des tables citantes sous la RLS de l'appelant pourrait ne rien voir, et la garde se tairait), n'est exécutable par
-- aucun rôle de l'API ; la porte `_acces_avant_les_gardes` est déjà sur `lignes_bancaires` (GARDES-Q1) : la garde de tête l'exige.
-- Les écrivains qui citent un mouvement le verrouillent (`for no key update`, `for share`, ou sa mise à jour) : une écriture qui
-- se pose pendant le changement attend sa fin, ou le fait attendre — la garde lit alors ce qu'elle a posé.
--
-- AVEC LES AUTRES PRÉPARÉES. La 57 (`verrou_de_la_piece_reglee`) pose deux déclencheurs AFTER sur `lignes_bancaires`, la 59 un
-- filet différé sur `exercices_valides` : aucun ne se heurte à celle-ci, dans aucun ordre. La 59 reste utile après elle : elle
-- juge aussi une écriture de cotisation qui n'est plus à jour par un autre chemin, et ce qu'une base d'avant 61 aurait laissé.
-- MOUV-SUPPR-Q1 (un mouvement classé supprimé sur un exercice ouvert, ses lignes passées à `set null`), si le cabinet la tranche
-- pour une garde : elle reprendra la même fonction (le même jugement de ce qui écrit un mouvement, écrit une fois ici), le
-- déclencheur passé à `before update of date, montant or delete`, et une phrase à elle.
--
-- CE QUI CHANGE, ET RIEN D'AUTRE : une fonction et un déclencheur. Ni table, ni colonne, ni policy, ni droit ouvert, ni donnée.
-- La production n'en porte aucun cas (19/12/2026 : dans `test` et « Démonstration », 0 mouvement dont une ligne du brouillon porte
-- une autre date que lui). Aucune instruction de retrait ni de vidage, aucune barre oblique inverse, aucune fonction remplacée :
-- par l'outil.

-- ══ 0. La garde de tête ══
do $garde$
declare
  v_citantes text;
begin
  if to_regclass('public.lignes_bancaires') is null
     or not exists (select 1 from pg_trigger where tgrelid = 'public.lignes_bancaires'::regclass
                     and tgname = '_acces_avant_les_gardes' and tgfoid = 'public.acces_avant_les_gardes()'::regprocedure)
     or not exists (select 1 from pg_trigger where tgrelid = 'public.lignes_bancaires'::regclass
                     and tgname = 'lignes_bancaires_figees_par_la_validation')
     or not exists (select 1 from pg_trigger where tgrelid = 'public.lignes_bancaires'::regclass
                     and tgname = 'lignes_bancaires_vers_un_autre_dossier') then
    raise exception 'La migration mouvement_ecrit_garde_sa_date suit la porte devant les gardes (GARDES-Q1), le gel des exercices validés et citations_entre_dossiers (281) : appliquer celles-ci d''abord.';
  end if;
  if to_regprocedure('public.garder_date_et_montant_d_un_mouvement_ecrit()') is not null
     or exists (select 1 from pg_trigger where tgrelid = 'public.lignes_bancaires'::regclass
                 and tgname = 'lignes_bancaires_une_fois_ecrites_gardent_date_et_montant') then
    raise exception 'La migration mouvement_ecrit_garde_sa_date est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Les tables qui citent un mouvement, telles que la garde les connaît : une neuve fait relire ce qui écrit un mouvement.
  select string_agg(c.conrelid::regclass::text || '.' || a.attname, ',' order by c.conrelid::regclass::text collate "C")
    into v_citantes
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = c.conkey[1]
   where c.contype = 'f' and c.confrelid = 'public.lignes_bancaires'::regclass;
  if v_citantes is distinct from 'ecritures_brouillon.ligne_bancaire_id,encaissements_factures.ligne_bancaire_id,justificatifs_proposes.ligne_bancaire_id,paiements_assurance_maladie_mouvements.ligne_bancaire_id,precisions_mouvements.ligne_bancaire_id,reglements_groupes.ligne_bancaire_id,ventilations_bancaires.ligne_bancaire_id' then
    raise exception 'mouvement_ecrit_garde_sa_date : les tables qui citent un mouvement ne sont plus celles sur lesquelles elle a été écrite (%) : relire la migration.', v_citantes;
  end if;
  -- Aucune garde BEFORE ne porte un nom qui la ferait tirer après celle-ci, sauf la dernière (SECU4-Q2) : une neuve qui
  -- jugerait la date doit dire son refus avant.
  if exists (select 1 from pg_trigger t where t.tgrelid = 'public.lignes_bancaires'::regclass and not t.tgisinternal
              and (t.tgtype & 2) <> 0
              and t.tgname collate "C" > 'lignes_bancaires_une_fois_ecrites_gardent_date_et_montant'
              and t.tgname <> 'lignes_bancaires_vers_un_autre_dossier') then
    raise exception 'mouvement_ecrit_garde_sa_date : une garde BEFORE de lignes_bancaires tirerait après elle : relire son rang.';
  end if;
end
$garde$;

-- ══ 1. La garde ══
create function public.garder_date_et_montant_d_un_mouvement_ecrit() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_raison text;
begin
  -- Ce qui écrit ou classe le mouvement, la première raison trouvée. (MOUV-SUPPR-Q1, si elle vient : le même jugement sur `old`,
  -- pour une suppression.)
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
    raise exception 'Le mouvement du relevé du % (% €) est déjà % : sa date et son montant ne changent plus. Retirez d''abord ce qui le classe, dans l''onglet Banque.',
      to_char(old.date, 'DD/MM/YYYY'), replace(to_char(old.montant, 'FM999999999990.00'), '.', ','), v_raison
      using errcode = '23514';
  end if;
  return new;
end
$$;
revoke all on function public.garder_date_et_montant_d_un_mouvement_ecrit() from public, anon, authenticated, service_role;
comment on function public.garder_date_et_montant_d_un_mouvement_ecrit() is
  'Garde de lignes_bancaires (MOUV-DATE-Q1) : la date et le montant d''un mouvement que quelque chose écrit ou classe (un statut « rapprochee », un mouvement personnel, une ligne du brouillon, un encaissement de facture, une ventilation, un règlement groupé, une association à un paiement de l''assurance maladie) ne changent plus, pour tout auteur ; un mouvement libre se change comme hier. Tire après les gardes qui jugent une date, avant la dernière des BEFORE (le changement de dossier).';
create trigger lignes_bancaires_une_fois_ecrites_gardent_date_et_montant
  before update of date, montant on public.lignes_bancaires
  for each row when (old.date is distinct from new.date or old.montant is distinct from new.montant)
  execute function public.garder_date_et_montant_d_un_mouvement_ecrit();

-- ══ 2. La garde de fin ══
do $fin$
begin
  if not exists (select 1 from pg_trigger t
                  where t.tgrelid = 'public.lignes_bancaires'::regclass
                    and t.tgname = 'lignes_bancaires_une_fois_ecrites_gardent_date_et_montant' and t.tgenabled = 'O'
                    and t.tgfoid = 'public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure
                    and pg_get_triggerdef(t.oid) = 'CREATE TRIGGER lignes_bancaires_une_fois_ecrites_gardent_date_et_montant BEFORE UPDATE OF date, montant ON public.lignes_bancaires FOR EACH ROW WHEN (((old.date IS DISTINCT FROM new.date) OR (old.montant IS DISTINCT FROM new.montant))) EXECUTE FUNCTION garder_date_et_montant_d_un_mouvement_ecrit()')
     or not exists (select 1 from pg_proc where oid = 'public.garder_date_et_montant_d_un_mouvement_ecrit()'::regprocedure
                     and prosecdef and proconfig @> array['search_path=public'])
     or has_function_privilege('anon', 'public.garder_date_et_montant_d_un_mouvement_ecrit()', 'execute')
     or has_function_privilege('authenticated', 'public.garder_date_et_montant_d_un_mouvement_ecrit()', 'execute')
     or has_function_privilege('service_role', 'public.garder_date_et_montant_d_un_mouvement_ecrit()', 'execute') then
    raise exception 'Garde de fin : le déclencheur ou la fonction de la garde de la date d''un mouvement écrit ne sont pas ceux que la migration pose.';
  end if;
  -- Son rang, dans l'ordre des noms, octet par octet : l'avant-dernière des BEFORE, la dernière restant le changement de dossier.
  if (select array_agg(t.tgname order by t.tgname collate "C" desc) from pg_trigger t
       where t.tgrelid = 'public.lignes_bancaires'::regclass and not t.tgisinternal and (t.tgtype & 2) <> 0)
       [1:2] is distinct from array['lignes_bancaires_vers_un_autre_dossier', 'lignes_bancaires_une_fois_ecrites_gardent_date_et_montant']::name[] then
    raise exception 'Garde de fin : la garde de la date d''un mouvement écrit ne tire pas juste avant la dernière des BEFORE.';
  end if;
end
$fin$;

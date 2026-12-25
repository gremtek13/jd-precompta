-- LA CONTREPARTIE D'UNE PIÈCE AU 512 PROPRE DU COMPTE DE SON MOUVEMENT (VALID-RAPP-Q3, établi le 25/12/2026 sur une copie de la
-- réplique à 334). Migration PRÉPARÉE n° 76, pas appliquée. VERSION PROVISOIRE : le fichier prendra la version que portera sa
-- ligne d'historique. Son retour : supabase/preparees/retour/20261225120100_retour_banque_propre_des_pieces.sql ; son essai :
-- supabase/essais/banquePropreDesPieces.sql (une réplique, une transaction), puis reglerLePlanDuDossier.sql et
-- rapprochementsDesPiecesALaValidation.sql (sa branche RP-B7 n'a plus à passer outre la garde).
--
-- LE DÉFAUT. Un dossier tient plusieurs comptes bancaires (MCB, en production depuis le 27/11/2026) ; un second compte qui tient
-- son 512 propre (`comptes_bancaires.compte`) y écrit la jambe de banque de ses mouvements (MCB-Q1, MCB-Q7 ;
-- `compte_de_banque_du_mouvement`, MCB1). L'application compose la contrepartie d'une pièce payée par un mouvement de ce compte à
-- ce 512 (`planDuMouvement`, src/lib/banqueDuMouvement.ts ; « Générer », « Régénérer », la contrepartie d'un rapprochement,
-- src/lib/contrepartieBanque.ts) et l'insère sans fonction. La garde des lignes de pièce (`garder_comptes_des_pieces`, PC4, 254)
-- ne connaît que le compte du RÔLE `banque` sous la racine 512 : elle refuse (23514) la ligne au 512 propre — « Une ligne de pièce
-- au compte « 512100 » : sous cette racine, le plan de ce dossier tient le rôle « banque » au compte « 512000 » ». Rejoué sous la
-- session du chef du cabinet : la pièce payée par le principal passe, celle payée par le second est refusée, en génération comme
-- en contrepartie seule ; et « Générer » insère toutes ses lignes d'un seul envoi : une seule pièce du second compte retient la
-- génération de tout le dossier.
--
-- CE QU'ELLE POSE, et rien d'autre : `garder_comptes_des_pieces` remplacée, son corps celui de PC4 (254, md5 f6915d0b…) au
-- caractère près, sauf une branche : sous le rôle `banque`, une ligne qui cite un mouvement DE SON DOSSIER (`ligne_bancaire_id`)
-- au compte où la base écrit la jambe de banque de ce mouvement (`compte_de_banque_du_mouvement` : le 512 du rôle pour le
-- principal et avant `compte_propre_depuis`, le 512 propre ensuite) passe. Rien d'autre ne s'ouvre : un 512 propre sans
-- mouvement, ou pour le mouvement d'un autre compte, ou d'un autre dossier, reste refusé sous les mêmes mots ; le 512 du rôle
-- passe comme hier (même pour le mouvement d'un second compte : la ligne « à réécrire » que l'écran dit, et que le filet de la
-- n° 75 retient à la validation).
-- ÉCARTÉES : admettre tout 512 propre du dossier (une ligne de banque au compte d'un autre mouvement passerait) ; retirer la
-- racine 512 de la garde (un plan qui vient de changer n'y serait plus jugé) ; changer l'écran (il compose la règle même de la
-- base : la faute est dans la garde).
-- LIMITE, comme hier : la garde ne se déclenche que sur le compte, la pièce et le dossier — une ligne qu'on rattache après coup à
-- un autre mouvement ne se rejuge pas (l'application ne le fait pas : elle redate, elle ne rattache pas).
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune colonne, aucune donnée, aucune policy, aucun droit, aucun déclencheur ; aucun
-- autre refus, ni ses mots ; la garde reste exécutable par aucun rôle de l'API.
--
-- COMMENT ELLE S'APPLIQUE : PAR L'OUTIL — aucune instruction de retrait ni de vidage, aucune barre oblique inverse ; une fonction
-- remplacée à l'empreinte de son corps (la garde de tête). Indépendante des autres préparées. Le jour de son application, le
-- fichier entre dans supabase/schema/ sous la version que porte sa ligne d'historique, texte inchangé.
--
-- SON RETOUR rend le corps de PC4, par l'outil aussi.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_f text;
begin
  if exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.garder_comptes_des_pieces()')
               and position('compte_de_banque_du_mouvement' in p.prosrc) > 0) then
    raise exception 'La migration banque_propre_des_pieces est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  -- Le corps qu'elle remplace, à l'empreinte de son corps (les retours chariot écartés), relevé le 25/12/2026 sur une copie de la
  -- réplique égale à la production (334) : celui de PC4 (`regler_le_plan_du_dossier`).
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.garder_comptes_des_pieces()', 'f6915d0b637cb7f306bf23a212d080ff')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'banque_propre_des_pieces : une fonction qu''elle remplace n''est plus celle sur laquelle elle a été écrite (%) : relire la migration.', v_f;
  end if;
  -- Ce que le corps neuf lit de plus : la jambe de banque d'un mouvement (MCB1) et les colonnes du relevé qu'elle juge.
  if to_regprocedure('public.compte_de_banque_du_mouvement(uuid)') is null
     or (select count(*) from pg_attribute a
          where not a.attisdropped and a.attnum > 0
            and ((a.attrelid = to_regclass('public.lignes_bancaires') and a.attname in ('id', 'dossier_id'))
              or (a.attrelid = to_regclass('public.ecritures_brouillon') and a.attname = 'ligne_bancaire_id'))) <> 3 then
    raise exception 'banque_propre_des_pieces : une colonne ou une fonction qu''elle lit manque : relire la base.';
  end if;
end
$garde$;

-- ══ 1. La garde des lignes de pièce : la banque du mouvement cité ══════════
create or replace function public.garder_comptes_des_pieces() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_compte text;
begin
  select r.role into v_role
    from public.roles_comptables r cross join unnest(r.racines) as u(racine)
   where r.role in ('banque', 'caisse', 'tva_deductible', 'tva_immobilisations', 'tva_collectee', 'fournisseurs',
                    'fournisseurs_immobilisations', 'clients', 'exploitant', 'associe', 'autres_debiteurs_crediteurs')
     and left(new.compte, length(u.racine)) = u.racine
   order by r.ordre limit 1;
  if not found then
    return new;
  end if;
  perform pg_advisory_xact_lock_shared(public.cle_validation(new.dossier_id));
  v_compte := public.compte_du_role(new.dossier_id, v_role);
  if new.compte = v_compte then
    return new;
  end if;
  -- La banque d'un mouvement d'un compte au 512 propre (la préparée 76, VALID-RAPP-Q3) : la ligne qui cite un mouvement de son
  -- dossier porte le compte où la base écrit la jambe de banque de ce mouvement (MCB1) — le 512 propre de son compte depuis
  -- `compte_propre_depuis`, celui du rôle sinon.
  if v_role = 'banque' and new.ligne_bancaire_id is not null
     and new.compte = (select public.compte_de_banque_du_mouvement(l.id) from public.lignes_bancaires l
                        where l.id = new.ligne_bancaire_id and l.dossier_id = new.dossier_id) then
    return new;
  end if;
  if exists (select 1 from public.pieces p join public.categories c on c.id = p.categorie_id
              where p.id = new.piece_id and c.compte_comptable = new.compte) then
    return new;
  end if;
  raise exception 'Une ligne de pièce au compte « % » : sous cette racine, le plan de ce dossier tient le rôle « % » au compte « % ».',
    new.compte, v_role, v_compte using errcode = '23514';
end
$$;
revoke execute on function public.garder_comptes_des_pieces() from public, anon, authenticated;

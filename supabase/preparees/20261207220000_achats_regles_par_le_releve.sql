-- LES FACTURES D'ACHAT RÉGLÉES PAR LE RELEVÉ, DITES AU CLIENT « ACHATS » (espace client, ligne 51.5, « Mes achats » ; ACHREG-Q2
-- (B), tranchée le 07/12/2026 contre la recommandation : « la préparer maintenant et vous la présenter » ; ACHPAYE-Q1 (A) : la
-- lecture « réglé ou non » ouverte à l'accès « Achats ») — PRÉPARÉE le 07/12/2026, PAS APPLIQUÉE (la préparée 38). Par l'outil :
-- elle ne contient aucune suppression. Une fonction s'ajoute ; aucune table, aucune policy, aucune ligne ni aucun objet existant
-- ne change. C'EST UN ÉLARGISSEMENT D'UNE LECTURE DU CLIENT : elle ne s'applique que sur l'accord explicite du cabinet (CLAUDE.md,
-- « une policy qui lui ouvre une lecture se présente au cabinet avant d'être appliquée » ; la fiche ACHREGQ2-migration). Son
-- retour : supabase/preparees/retour/20261207220100_retour_achats_regles_par_le_releve.sql. Son essai :
-- supabase/essais/achatsReglesParLeReleve.sql (une réplique, une transaction). Le drapeau : `ACHATS_REGLES_PAR_LE_RELEVE_PREVUS`
-- (src/lib/achatsReglesParLeReleve.ts), baissé.
--
-- LE BESOIN. « Mes achats » n'offre plus « J'ai payé » quand les déclarations du client couvrent le TTC (ACHREG-Q1 (B), l'écran
-- seul, 04/12/2026). Une facture que le cabinet a déjà rapprochée d'un débit du relevé l'offre encore : le client ne lit pas le
-- relevé sans la case « Banque » (`membres peuvent lire leurs lignes bancaires`), ni les parts des virements groupés. Cette
-- fonction lui dit, de chaque facture d'achat de son dossier, si le rapprochement du cabinet l'a réglée — et rien d'autre.
--
-- CE QU'ELLE POSE : `achats_regles_par_le_releve(p_dossier_id)`, security definer (elle lit le relevé au-delà de la RLS du
-- client, après l'avoir jugé), stable, `search_path` fixé, exécutable par `authenticated` seul.
--   1. L'ACCÈS, AVANT TOUTE AUTRE LECTURE : un accès client du dossier qui porte « Achats » ET « Dossier » (`client_du_dossier`,
--      deux fois) ; sinon 42501, « Accès refusé à ce dossier. », que le dossier existe ou non. « Achats » suppose « Dossier » sur
--      le même accès (`garder_droit_dossier`, B6a), mais un accès restauré d'avant B6a peut porter l'un sans l'autre : la
--      fonction exige les deux, comme la lecture des factures d'achat elles-mêmes (`pieces_select`, B6c : « Dossier »). Ni le
--      cabinet (il lit le relevé), ni le super-administrateur, ni un autre accès.
--   2. CE QU'ELLE REND : un tableau d'identifiants (`uuid[]`, une seule valeur, que PostgREST ne plafonne pas), trié, des
--      factures d'achat du dossier que le relevé règle. Jamais un montant, une date, un libellé, un compte, un mouvement ni une
--      part : ni du relevé, ni de la pièce. Une facture absente du tableau n'est pas réglée par le relevé — ou ne l'est qu'en
--      partie, ou c'est un avoir.
--   3. « RÉGLÉE PAR LE RELEVÉ », LA RÈGLE DE L'APPLICATION (`partsDesPaiements`, src/lib/rattachement.ts, et `paiementNet`,
--      src/lib/alignementBanque.ts : le reste nul que la 2035 et les écritures lisent) : ses paiements par le relevé sont les
--      mouvements RAPPROCHÉS qui la citent et les parts des virements groupés RAPPROCHÉS qui la citent (`paiementsDesPieces`,
--      origines `rapprochement` et `groupe`) ; leur somme SIGNÉE n'est pas nulle (un prélèvement rejeté défait le paiement qu'il
--      suit) ; ce qui reste à régler, au centime, ne dépasse pas l'écart d'alignement (2 % du TTC, 5 € au plus :
--      `seuilAlignement`, décision du cabinet du 23/09/2026). Une facture au TTC non lu, nul ou négatif (un avoir) n'est jamais
--      réglée. La caisse n'y entre pas (un paiement en espèces n'est pas le relevé ; « Ma caisse » est sous la case « Caisse »),
--      ni le virement mixte (il ne paie que l'exemplaire d'une facture de VENTE).
--
-- SOURCES. RGPD, art. 5, § 1, c (minimisation) et art. 25, § 2 (par défaut, rien d'ouvert : « Achats » est fausse tant que le
-- cabinet ne la coche pas) : la fonction ne rend qu'un oui par facture. Code de commerce, art. L441-10 : l'échéance d'une facture
-- d'achat, que « Mes achats » suit ; le rapprochement reste au cabinet (MEG2-Q5 : la déclaration du client n'écrit rien).
--
-- CE QU'ELLE NE CHANGE PAS : les policies de `lignes_bancaires`, de `reglements_groupes` et de `pieces` ; la déclaration d'un
-- paiement (`declarer_paiement_piece` l'accepte encore sur une facture réglée : ACHPAYE-Q1 voulait la refuser en base, une
-- autre migration, à décider) ; ce que lit le cabinet ; l'onglet Accès dira la lecture neuve sous le drapeau
-- (`CE_QUE_LA_CASE_ACHATS_OUVRE_DU_RELEVE`, src/lib/achatsReglesParLeReleve.ts).

do $garde$
declare
  v_f text;
begin
  if to_regprocedure('public.achats_regles_par_le_releve(uuid)') is not null then
    raise exception 'La migration achats_regles_par_le_releve est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if (select count(*) from pg_attribute a
       where not a.attisdropped and a.attnum > 0
         and ((a.attrelid = to_regclass('public.lignes_bancaires') and a.attname in ('dossier_id', 'piece_id', 'statut', 'montant', 'reglement_groupe'))
           or (a.attrelid = to_regclass('public.reglements_groupes') and a.attname in ('ligne_bancaire_id', 'piece_id', 'montant'))
           or (a.attrelid = to_regclass('public.pieces') and a.attname in ('dossier_id', 'type_piece', 'montant_ttc'))
           or (a.attrelid = to_regclass('public.memberships') and a.attname in ('droit_achats', 'droit_dossier')))) <> 13 then
    raise exception 'achats_regles_par_le_releve : une colonne qu''elle lit manque (le relevé, les virements groupés, les pièces, les cases « Achats » et « Dossier ») : relire la base.';
  end if;
  -- La fonction qu'elle appelle, à l'empreinte de son corps (les retours chariot écartés), relevée le 07/12/2026 en production
  -- (301) et sur une copie de réplique égale : elle ne lit que `memberships`, la case nommée.
  for v_f in select x.f from (values
      ('client_du_dossier(uuid,text)', '7f8ce87cbead9e001d58ff19a2466506')) as x(f, empreinte)
    where (select md5(replace(p.prosrc, chr(13) || chr(10), chr(10))) from pg_proc p where p.oid = to_regprocedure('public.' || x.f))
          is distinct from x.empreinte
  loop
    raise exception 'La fonction % n''est plus celle que cette migration suppose : relire la migration contre la base avant de l''appliquer.', v_f;
  end loop;
end
$garde$;

-- ══ 1. La lecture ══
create function public.achats_regles_par_le_releve(p_dossier_id uuid) returns uuid[]
  language plpgsql
  stable
  security definer
  set search_path = public
as $$
begin
  -- L'accès, avant toute autre lecture : un accès client du dossier qui porte « Achats » et « Dossier ».
  if p_dossier_id is null or not public.client_du_dossier(p_dossier_id, 'achats')
     or not public.client_du_dossier(p_dossier_id, 'dossier') then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  return coalesce((
    with paiements as (
      -- Les mouvements rapprochés qui citent la pièce.
      select l.piece_id, l.montant
        from public.lignes_bancaires l
       where l.dossier_id = p_dossier_id and l.statut = 'rapprochee' and l.piece_id is not null
      union all
      -- Les parts des virements groupés rapprochés qui la citent.
      select g.piece_id, g.montant
        from public.reglements_groupes g
        join public.lignes_bancaires l on l.id = g.ligne_bancaire_id
       where l.dossier_id = p_dossier_id and l.statut = 'rapprochee' and l.reglement_groupe and g.piece_id is not null
    ), nets as (
      select x.piece_id, sum(x.montant) as net from paiements x group by x.piece_id
    )
    select array_agg(p.id order by p.id)
      from public.pieces p
      join nets n on n.piece_id = p.id
     where p.dossier_id = p_dossier_id and p.type_piece = 'achat' and p.montant_ttc > 0
       and round(n.net, 2) <> 0
       and round(p.montant_ttc - abs(n.net), 2) <= least(p.montant_ttc * 0.02, 5)
  ), '{}'::uuid[]);
end;
$$;

comment on function public.achats_regles_par_le_releve(uuid) is
  'Les factures d''achat du dossier que le relevé règle (ACHREG-Q2 (B)) : l''accès client qui porte « Achats » et « Dossier », seul ; rend leurs identifiants, triés, et rien d''autre — ni montant, ni date, ni libellé, ni compte. Réglée : les mouvements rapprochés et les parts des virements groupés rapprochés qui la citent, leur somme signée non nulle, le reste au plus l''écart d''alignement (2 %, 5 € au plus) ; un avoir ne l''est jamais. N''écrit rien.';

revoke execute on function public.achats_regles_par_le_releve(uuid) from public, anon;
grant execute on function public.achats_regles_par_le_releve(uuid) to authenticated;

-- ══ 2. La garde de fin : la fonction telle que la migration la pose ══
do $fin$
begin
  if not exists (select 1 from pg_proc p where p.oid = to_regprocedure('public.achats_regles_par_le_releve(uuid)')
                   and p.prosecdef and p.provolatile = 's' and p.prorettype = 'uuid[]'::regtype
                   and p.proconfig = array['search_path=public'])
     or has_function_privilege('anon', 'public.achats_regles_par_le_releve(uuid)', 'execute')
     or not has_function_privilege('authenticated', 'public.achats_regles_par_le_releve(uuid)', 'execute') then
    raise exception 'achats_regles_par_le_releve : la fonction n''est pas celle que la migration pose (ses droits, son retour, son chemin).';
  end if;
end
$fin$;

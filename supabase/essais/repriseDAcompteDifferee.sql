-- ESSAI DE LA REPRISE D'UN ACOMPTE QUI NE RETIENT PLUS SON DOSSIER (la préparée n° 119 `reprise_d_acompte_differee` :
-- supabase/schema/20261228102733_reprise_d_acompte_differee.sql, en production depuis le 28/12/2026, 339 ; son retour : supabase/preparees/retour/). Le défaut, établi le
-- 25/12/2026 par outils/repetition/sauvegardeEnBase.mts sur une copie de la réplique à 334 : un dossier qui porte un acompte et la
-- finale qui le reprend ne se supprimait pas (23503, `facture_lignes_reprise_facture_id_fkey`, l'ordre des déclencheurs des clés).
-- L'ORDRE PHYSIQUE, ÉCARTÉ (25/12/2026) : la cascade du dossier retire ses factures dans l'ordre où son parcours de `factures_emises` les
-- rencontre (leur place dans la table), et le défaut ne paraît que si l'acompte y vient AVANT sa finale. Insérés l'un après l'autre, ils
-- y viennent d'ordinaire dans cet ordre, mais pas toujours : au banc des préparées en chaîne, après les essais qui insèrent et annulent
-- des factures et un nettoyage automatique, l'acompte tombait dans une page plus loin que sa finale, et la mutation M1 ne mordait plus
-- (une fois sur deux). Chacune des deux factures porte donc une ligne qui reprend l'autre : quel que soit leur ordre, la première que la
-- cascade retire est encore reprise par une ligne de la seconde. Un tel cycle, aucune fonction de l'application ne le pose ; l'essai
-- juge la clé, et le cycle contient le cas réel (la finale qui reprend son acompte).
-- SUR UNE RÉPLIQUE SEULEMENT : il crée un cabinet, un dossier et deux factures fictifs (leurs gardes suspendues le temps de l'insertion),
-- supprime le dossier et falsifie la clé pour sa mutation. Joué ENTIER, en une transaction qui s'annule (`begin` … `rollback`), par psql
-- sous le super-utilisateur :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/repriseDAcompteDifferee.sql
-- Sans la migration, une ligne dit que l'essai attend, et une autre que le défaut d'hier se reproduit. À rejouer après toute migration
-- qui touche `facture_lignes`, `factures_emises` ou leurs clés.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien.

begin;

create temp table ra_verdict (rang serial, controle text, observe text, ok boolean);
create temp table ra_mutation (rang serial, mutation text, observe text, mord boolean);

-- Joue une suppression dans une sous-transaction annulée, la clé vérifiée sur-le-champ ; rend « OK », « AUCUNE LIGNE » ou le sqlstate.
create function pg_temp.supprime(p_ordre text) returns text language plpgsql as $$
declare n bigint;
begin
  begin
    execute p_ordre;
    get diagnostics n = row_count;
    set constraints all immediate;
    if n = 0 then return 'AUCUNE LIGNE'; end if;
    raise exception using errcode = 'P0003', message = 'OK';
  exception when sqlstate 'P0003' then return 'OK';
            when others then return sqlstate;
  end;
end
$$;

do $essai$
declare
  c constant uuid := '11900000-0000-4000-8000-0000000000c1';
  d constant uuid := '11900000-0000-4000-8000-0000000000d1';
  a constant uuid := '11900000-0000-4000-8000-0000000000a1';   -- l'acompte, dont une ligne reprend aussi la finale (le cycle)
  b constant uuid := '11900000-0000-4000-8000-0000000000b1';   -- la finale, dont une ligne reprend l'acompte
  differee boolean;
  ailleurs bigint;
  issue text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai supprime un dossier et suspend des gardes ; il ne se joue que sur une réplique.';
  end if;
  select c2.condeferrable and c2.condeferred into differee from pg_constraint c2
   where c2.conname = 'facture_lignes_reprise_facture_id_fkey' and c2.conrelid = 'public.facture_lignes'::regclass;
  select count(*) into ailleurs from public.facture_lignes;
  insert into public.cabinets (id, nom) values (c, 'ESSAI 119');
  insert into public.dossiers (id, nom, cabinet_id) values (d, 'ESSAI 119 ACOMPTE ET FINALE', c);
  -- Les gardes des factures et de leurs lignes suspendues le temps de l'insertion (la transaction s'annule) : l'essai juge la clé, pas
  -- le chemin qui pose une reprise, que facturationEnBase.mts joue par les fonctions de l'application.
  -- La clé différée vérifiée sur-le-champ le temps de l'insertion : un évènement en attente interdirait de rétablir les gardes.
  if differee then set constraints public.facture_lignes_reprise_facture_id_fkey immediate; end if;
  alter table public.factures_emises disable trigger user;
  alter table public.facture_lignes disable trigger user;
  insert into public.factures_emises (id, dossier_id, tiers_nom) values (a, d, 'Client fictif'), (b, d, 'Client fictif');
  insert into public.facture_lignes (facture_id, designation, reprise_facture_id)
    values (b, 'Reprise de l''acompte', a), (a, 'Reprise de la finale (le cycle de l''essai)', b);
  alter table public.factures_emises enable trigger user;
  alter table public.facture_lignes enable trigger user;
  if differee then set constraints public.facture_lignes_reprise_facture_id_fkey deferred; end if;

  issue := pg_temp.supprime(format('delete from public.dossiers where id = %L', d));
  if not differee then
    insert into ra_verdict (controle, observe, ok) values ('RA. la reprise d''un acompte : EN ATTENTE de la migration reprise_d_acompte_differee', 'la clé non différable', true);
    insert into ra_verdict (controle, observe, ok) values ('RA-0. le défaut d''hier se reproduit : le dossier d''un acompte et de sa finale ne se supprime pas (23503)', issue, issue = '23503');
    return;
  end if;
  insert into ra_verdict (controle, observe, ok) values ('RA-1. le dossier d''un acompte et de la finale qui le reprend se supprime', issue, issue = 'OK');
  issue := pg_temp.supprime(format('delete from public.factures_emises where id = %L', a));
  insert into ra_verdict (controle, observe, ok) values ('RA-2. l''acompte seul, que la ligne d''une finale reprend, ne se supprime pas (23503)', issue, issue = '23503');
  insert into ra_verdict (controle, observe, ok) values ('RA-3. la clé reste sans action à la suppression (ni cascade, ni mise à nul)',
    (select confdeltype::text from pg_constraint where conname = 'facture_lignes_reprise_facture_id_fkey'),
    (select confdeltype = 'a' from pg_constraint where conname = 'facture_lignes_reprise_facture_id_fkey'));
  insert into ra_verdict (controle, observe, ok) values ('RA-4. les lignes de l''essai sont là, et aucune autre n''a bougé',
    (select count(*) from public.facture_lignes)::text, (select count(*) from public.facture_lignes) = ailleurs + 2);

  -- La mutation : la clé d'hier, non différable — le premier contrôle doit refuser, quel que soit l'ordre des deux factures dans la
  -- table (le cycle).
  begin
    alter table public.facture_lignes alter constraint facture_lignes_reprise_facture_id_fkey not deferrable initially immediate;
    issue := pg_temp.supprime(format('delete from public.dossiers where id = %L', d));
    raise exception using errcode = 'P0004', message = issue;
  exception when sqlstate 'P0004' then
    insert into ra_mutation (mutation, observe, mord) values ('M1 — la clé non différable : le dossier reste retenu par la reprise (RA-1)', sqlerrm, sqlerrm = '23503');
  end;
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from ra_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from ra_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from ra_verdict) || ' en faute / ' || (select count(*) from ra_verdict) || ' ; '
  || (select count(*) filter (where mord) from ra_mutation) || ' mutations sur ' || (select count(*) from ra_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;

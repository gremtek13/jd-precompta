-- ESSAI DU JOURNAL DES EXPORTS VERS UN LOGICIEL COMPTABLE (EXP-Q3 (A) ; migration `exports_vers_un_logiciel`, PRÉPARÉE le 04/12/2026, en production depuis le 07/12/2026, 298 :
-- supabase/schema/20261207140015_exports_vers_un_logiciel.sql).
-- SUR UNE RÉPLIQUE SEULEMENT : il crée des dossiers fictifs, note des exports et supprime un dossier, puis s'annule. Joué ENTIER,
-- en une transaction qui s'annule (`begin` … `rollback`), par psql et par le super-utilisateur (il remplace des fonctions et des
-- policies dans ses mutations), sans `-1` :
--   psql -v ON_ERROR_STOP=1 -f supabase/essais/exportsVersUnLogiciel.sql
-- Ce qu'il juge, par impersonation (le chef, qui est aussi super-administrateur dans le semis ; un membre de l'équipe assigné
-- au dossier ; le même membre sur un dossier qui ne lui est pas assigné ; un client qui a un accès au dossier ; l'anonyme ;
-- et le propriétaire, sans session) :
--   JX-A. l'accès (EXP-Q8 (A)) : le chef et le membre assigné notent et lisent, l'auteur et l'instant posés par la base ; le
--         membre non assigné, le client et l'anonyme ne notent ni ne lisent rien ; un dossier inconnu et un appel sans session
--         se refusent sous les mêmes mots ; l'accès se juge avant tout le reste ;
--   JX-B. chaque refus de `noter_export_vers_un_logiciel`, sous son code et ses MOTS (ceux de src/lib/journalDesExports.ts,
--         `REFUS_DE_LA_BASE`), dans l'ordre de la fonction ; les bornes acceptées ;
--   JX-C. ce que la fonction écrit : une ligne par export, la même période notée deux fois en deux lignes, l'identifiant et
--         l'instant rendus, le réglage local refermé après l'appel ;
--   JX-D. la garde et les contraintes : aucune écriture directe, sauf la réinsertion du super-administrateur, telle qu'elle a
--         été écrite ; aucune ligne réécrite ni retirée, même par le propriétaire ; une valeur hors de ses bornes écrite en
--         direct ;
--   JX-E. la suppression du dossier : ses exports notés partent avec lui (la cascade), par le propriétaire comme par le chef ;
--   JX-F. le catalogue : la RLS, les deux policies, la garde aux droits de l'appelant (sans la porte), les droits d'exécution,
--         les droits de la table, les colonnes, la clé vers le dossier en cascade.
-- Puis des MUTATIONS de la migration, chacune dans une sous-transaction annulée, qui doivent faire virer un contrôle au rouge.
-- Se lit : toute ligne « en faute » est une faute de la migration ; toute mutation qui « NE MORD PAS » est un contrôle qui ne
-- prouve plus rien. Sans la migration, une ligne dit qu'il attend (EN ATTENTE).

begin;

create temp table jx_verdict (rang serial, controle text, observe text, ok boolean);
create temp table jx_mutation (rang serial, mutation text, observe text, mord boolean);

-- Tente une requête SOUS une identité (nulle : l'anonyme), et l'annule : rend « OK <résultat> » ou « <sqlstate> <message> ».
create function pg_temp.tente(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare
  v_resultat text;
  v_issue text;
begin
  begin
    if p_uid is null then
      set local role anon;
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    else
      set local role authenticated;
      perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    end if;
    execute p_sql into v_resultat;
    v_issue := 'OK ' || coalesce(v_resultat, '');
    raise exception 'ANNULATION_TENTATIVE';
  exception when others then
    if sqlerrm <> 'ANNULATION_TENTATIVE' then
      v_issue := sqlstate || ' ' || sqlerrm;
    end if;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_issue;
end
$$;

-- La même, qui GARDE ce qu'elle a écrit.
create function pg_temp.fait(p_uid uuid, p_sql text) returns text language plpgsql as $$
declare
  v_resultat text;
  v_issue text;
begin
  begin
    set local role authenticated;
    perform set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated')::text, true);
    execute p_sql into v_resultat;
    v_issue := 'OK ' || coalesce(v_resultat, '');
  exception when others then
    v_issue := sqlstate || ' ' || sqlerrm;
  end;
  reset role;
  perform set_config('request.jwt.claims', '', true);
  return v_issue;
end
$$;

-- Le propriétaire, sans session : la requête, annulée.
create function pg_temp.proprietaire(p_sql text) returns text language plpgsql as $$
declare
  v_resultat text;
  v_issue text;
begin
  begin
    perform set_config('request.jwt.claims', '', true);
    execute p_sql into v_resultat;
    v_issue := 'OK ' || coalesce(v_resultat, '');
    raise exception 'ANNULATION_TENTATIVE';
  exception when others then
    if sqlerrm <> 'ANNULATION_TENTATIVE' then
      v_issue := sqlstate || ' ' || sqlerrm;
    end if;
  end;
  return v_issue;
end
$$;

-- L'appel, en texte, pour `tente` et `fait` : ce que src/lib/journalDesExportsLecture.ts envoie. Il rend le nombre de lignes
-- rendues, puis, pour chacune, si l'instant rendu est celui de la transaction.
create function pg_temp.appel(p_dossier uuid, p_logiciel text, p_annee integer, p_du date, p_au date, p_sans boolean,
    p_ecritures integer, p_lignes integer, p_fichier text, p_lignes_empreinte text) returns text language sql as $$
  select format('select count(*) || ''|'' || coalesce(bool_and(r.exporte_le = now())::text, ''-'') from public.noter_export_vers_un_logiciel('
                || '%L::uuid, %L::text, %L::integer, %L::date, %L::date, %L::boolean, %L::integer, %L::integer, %L::text, %L::text) r',
                p_dossier, p_logiciel, p_annee, p_du, p_au, p_sans, p_ecritures, p_lignes, p_fichier, p_lignes_empreinte)
$$;

create function pg_temp.verdict(p_controle text, p_observe text, p_ok boolean) returns void language sql as $$
  insert into jx_verdict (controle, observe, ok) values (p_controle, p_observe, coalesce(p_ok, false))
$$;

do $essai$
declare
  chef   uuid := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  membre uuid := '3e3b0000-0000-4000-8000-000000000001';
  client uuid := '797fe440-df8d-4b8e-828b-d148927bfd60';
  cabinet uuid := 'cab10000-0000-4000-8000-000000000001';
  da uuid := 'e9410000-0000-4000-8000-0000000000a1';   -- assigné au membre, ouvert au client
  dn uuid := 'e9410000-0000-4000-8000-0000000000a2';   -- NON assigné au membre
  dr uuid := 'e9410000-0000-4000-8000-0000000000a3';   -- la restauration, les contraintes
  dc uuid := 'e9410000-0000-4000-8000-0000000000a4';   -- supprimé : la cascade
  di uuid := 'e9410000-0000-4000-8000-0000000000ff';   -- aucun dossier
  -- Les mots du module (src/lib/journalDesExports.ts, REFUS_DE_LA_BASE), au caractère près.
  m_acces text := 'Accès refusé à ce dossier.';
  m_logiciel text := 'Ce logiciel n’a pas de profil d’export dans l’application.';
  m_annee text := 'L’année de l’exercice exporté va de 2000 à 2100.';
  m_periode text := 'La période exportée va d’un jour à un autre de l’exercice de son année, et dit si les à-nouveaux en sont écartés.';
  m_nombres text := 'Un export porte au moins une écriture, et au moins autant de lignes que d’écritures.';
  m_empreintes text := 'Les empreintes d’un export sont deux SHA-256 en hexadécimal minuscule.';
  m_garde text := 'Le journal des exports ne s’écrit que par noter_export_vers_un_logiciel.';
  m_reecrit text := 'Un export noté ne se réécrit pas.';
  m_part text := 'Un export noté ne part qu’avec son dossier.';
  -- Deux empreintes de la forme que le module calcule (un SHA-256 en hexadécimal minuscule).
  f1 text := md5('fichier 1') || md5('fichier 1 bis');
  l1 text := md5('lignes 1') || md5('lignes 1 bis');
  issue text;
  texte text;
  n bigint;
begin
  if to_regclass('public.exports_vers_un_logiciel') is null then
    perform pg_temp.verdict('0. EN ATTENTE de la migration exports_vers_un_logiciel', 'absente : l''essai se joue dès que la migration y est', true);
    return;
  end if;

  -- ── Le jeu, écrit par le propriétaire ──
  insert into dossiers (id, nom, cabinet_id, mode_comptable, statut_tva) values
    (da, 'EXP-Q3 essai A', cabinet, 'tresorerie', 'franchise'), (dn, 'EXP-Q3 essai N', cabinet, 'tresorerie', 'franchise'),
    (dr, 'EXP-Q3 essai R', cabinet, 'engagement', 'redevable'), (dc, 'EXP-Q3 essai C', cabinet, 'tresorerie', 'franchise');
  insert into dossier_assignations (dossier_id, user_id) values (da, membre), (dc, membre);
  insert into memberships (user_id, dossier_id, role, email) values (client, da, 'client', 'essai-expq3@example.test');

  -- ══ JX-A. L'accès (EXP-Q8 (A)) ══
  issue := pg_temp.fait(chef, pg_temp.appel(da, 'acd', 2026, '2026-01-01', '2026-01-31', false, 12, 30, f1, l1));
  perform pg_temp.verdict('JX-A1. le chef note l''export de janvier : une ligne rendue, à l''instant de la transaction', issue, issue = 'OK 1|true');
  select logiciel || '|' || annee || '|' || du || '|' || au || '|' || sans_a_nouveaux || '|' || nb_ecritures || '|' || nb_lignes
      || '|' || (empreinte_du_fichier = f1) || '|' || (empreinte_des_lignes = l1) || '|' || (exporte_par = chef) || '|' || (exporte_le = now())
    into texte from exports_vers_un_logiciel where dossier_id = da;
  perform pg_temp.verdict('JX-A2. … la ligne porte ce qu''il a dit, à son compte et à l''instant de l''écriture', texte,
    texte = 'acd|2026|2026-01-01|2026-01-31|false|12|30|true|true|true|true');
  issue := pg_temp.tente(chef, format('select count(*)::text from exports_vers_un_logiciel where dossier_id = %L', da));
  perform pg_temp.verdict('JX-A3. … et la lit (le contrôle positif)', issue, issue = 'OK 1');
  issue := pg_temp.fait(membre, pg_temp.appel(da, 'acd', 2026, '2026-02-01', '2026-02-28', true, 3, 7, f1, l1));
  perform pg_temp.verdict('JX-A4. le membre de l''équipe assigné au dossier note un export (EXP-Q8 (A), le contrôle positif)', issue, issue = 'OK 1|true');
  select count(*) filter (where exporte_par = membre) || '|' || count(*) into texte from exports_vers_un_logiciel where dossier_id = da;
  perform pg_temp.verdict('JX-A5. … à son compte, à côté de celui du chef', texte, texte = '1|2');
  issue := pg_temp.tente(membre, format('select count(*)::text from exports_vers_un_logiciel where dossier_id = %L', da));
  perform pg_temp.verdict('JX-A6. … et lit les deux', issue, issue = 'OK 2');
  issue := pg_temp.tente(membre, pg_temp.appel(dn, 'acd', 2026, '2026-01-01', '2026-12-31', false, 1, 2, f1, l1));
  perform pg_temp.verdict('JX-A7. le membre ne note rien dans un dossier qui ne lui est pas assigné (42501)', issue, issue = '42501 ' || m_acces);
  perform pg_temp.fait(chef, pg_temp.appel(dn, 'acd', 2026, '2026-01-01', '2026-12-31', false, 1, 2, f1, l1));
  issue := pg_temp.tente(membre, format('select count(*)::text from exports_vers_un_logiciel where dossier_id = %L', dn));
  perform pg_temp.verdict('JX-A8. … ni n''y lit l''export que le chef y a noté', issue, issue = 'OK 0');
  issue := pg_temp.tente(client, pg_temp.appel(da, 'acd', 2026, '2026-03-01', '2026-03-31', false, 1, 2, f1, l1));
  perform pg_temp.verdict('JX-A9. le client qui a un accès au dossier ne note rien (42501)', issue, issue = '42501 ' || m_acces);
  issue := pg_temp.tente(client, 'select (count(*) = 0)::text from exports_vers_un_logiciel');
  perform pg_temp.verdict('JX-A10. … et ne lit aucune ligne de la table (aucune branche client)', issue, issue = 'OK true');
  issue := pg_temp.tente(null, pg_temp.appel(da, 'acd', 2026, '2026-03-01', '2026-03-31', false, 1, 2, f1, l1));
  perform pg_temp.verdict('JX-A11. l''anonyme n''exécute pas la fonction (42501, le droit d''exécution)', issue, issue like '42501 %' and issue <> '42501 ' || m_acces);
  issue := pg_temp.tente(null, 'select (count(*) = 0)::text from exports_vers_un_logiciel');
  perform pg_temp.verdict('JX-A12. … ni ne lit rien de la table', issue, issue = 'OK true');
  issue := pg_temp.tente(chef, pg_temp.appel(di, 'acd', 2026, '2026-03-01', '2026-03-31', false, 1, 2, f1, l1));
  perform pg_temp.verdict('JX-A13. un dossier qui n''existe pas, même pour le super-administrateur : les mêmes mots (42501)', issue, issue = '42501 ' || m_acces);
  issue := pg_temp.proprietaire(pg_temp.appel(da, 'acd', 2026, '2026-03-01', '2026-03-31', false, 1, 2, f1, l1));
  perform pg_temp.verdict('JX-A14. un appel sans session (le propriétaire, un rôle de service) : les mêmes mots (42501)', issue, issue = '42501 ' || m_acces);
  issue := pg_temp.tente(client, pg_temp.appel(da, 'quadra', 1999, '2026-12-31', '2026-01-01', null, 0, 0, 'x', null));
  perform pg_temp.verdict('JX-A15. l''accès se juge avant tout le reste : le client, sur des valeurs toutes fausses (42501)', issue, issue = '42501 ' || m_acces);
  issue := pg_temp.tente(membre, format('select public.noter_export_vers_un_logiciel(null, ''acd'', 2026, ''2026-01-01'', ''2026-01-31'', false, 1, 2, %L, %L)::text', f1, l1));
  perform pg_temp.verdict('JX-A16. un dossier nul : les mêmes mots (42501)', issue, issue = '42501 ' || m_acces);

  -- ══ JX-B. Les refus, dans l'ordre de la fonction ══
  issue := pg_temp.tente(membre, pg_temp.appel(da, 'quadra', 2026, '2026-03-01', '2026-03-31', false, 1, 2, f1, l1));
  perform pg_temp.verdict('JX-B1. un logiciel hors de la liste fermée (22023)', issue, issue = '22023 ' || m_logiciel);
  issue := pg_temp.tente(membre, pg_temp.appel(da, null, 2026, '2026-03-01', '2026-03-31', false, 1, 2, f1, l1));
  perform pg_temp.verdict('JX-B2. … ou nul (22023)', issue, issue = '22023 ' || m_logiciel);
  select string_agg(coalesce(nullif(pg_temp.tente(membre, pg_temp.appel(da, 'acd', a, '2026-03-01', '2026-03-31', false, 1, 2, f1, l1)),
                                    '22023 ' || m_annee), 'refusé'), ',' order by r)
    into texte from (values (1, 1999), (2, 2101), (3, null::integer)) x(r, a);
  perform pg_temp.verdict('JX-B3. une année hors de 2000 à 2100, ou nulle (22023, chaque fois)', texte, texte = 'refusé,refusé,refusé');
  select string_agg(coalesce(nullif(pg_temp.tente(membre, pg_temp.appel(da, 'acd', 2026, d, f, s, 1, 2, f1, l1)),
                                    '22023 ' || m_periode), 'refusé'), ',' order by r)
    into texte from (values (1, null::date, '2026-03-31'::date, false), (2, '2026-03-01', null, false), (3, '2026-03-01', '2026-03-31', null),
                            (4, '2026-04-01', '2026-03-31', false), (5, '2023-12-31', '2026-03-31', false), (6, '2026-12-01', '2027-01-01', false)) x(r, d, f, s);
  perform pg_temp.verdict('JX-B4. une période sans ses bornes, sans le choix des à-nouveaux, inversée, ou hors de l''exercice de son année (22023, chaque fois)', texte,
    texte = 'refusé,refusé,refusé,refusé,refusé,refusé');
  select string_agg(pg_temp.tente(membre, pg_temp.appel(da, 'acd', 2026, d, f, false, 1, 2, f1, l1)), ',' order by r)
    into texte from (values (1, '2024-01-01'::date, '2026-12-31'::date), (2, '2026-06-15', '2026-06-15'), (3, '2025-07-01', '2026-06-30')) x(r, d, f);
  perform pg_temp.verdict('JX-B5. les bornes passent : du 1er janvier de deux ans avant au 31 décembre, un seul jour, un exercice décalé', texte,
    texte = 'OK 1|true,OK 1|true,OK 1|true');
  select string_agg(coalesce(nullif(pg_temp.tente(membre, pg_temp.appel(da, 'acd', 2026, '2026-03-01', '2026-03-31', false, e, l, f1, l1)),
                                    '22023 ' || m_nombres), 'refusé'), ',' order by r)
    into texte from (values (1, 0, 0), (2, 2, 1), (3, null::integer, 2), (4, 1, null::integer), (5, 10000001, 10000001), (6, 1, 100000001), (7, -1, 2)) x(r, e, l);
  perform pg_temp.verdict('JX-B6. des nombres nuls, sans écriture, avec moins de lignes que d''écritures ou au-delà de leurs bornes (22023, chaque fois)', texte,
    texte = 'refusé,refusé,refusé,refusé,refusé,refusé,refusé');
  select string_agg(pg_temp.tente(membre, pg_temp.appel(da, 'acd', 2026, '2026-03-01', '2026-03-31', false, e, l, f1, l1)), ',' order by r)
    into texte from (values (1, 1, 1), (2, 10000000, 100000000)) x(r, e, l);
  perform pg_temp.verdict('JX-B7. … une écriture d''une ligne passe, comme les bornes hautes', texte, texte = 'OK 1|true,OK 1|true');
  select string_agg(coalesce(nullif(pg_temp.tente(membre, pg_temp.appel(da, 'acd', 2026, '2026-03-01', '2026-03-31', false, 1, 2, f, l)),
                                    '22023 ' || m_empreintes), 'refusé'), ',' order by r)
    into texte from (values (1, null::text, l1), (2, f1, null::text), (3, left(f1, 63), l1), (4, f1 || 'a', l1), (5, upper(f1), l1),
                            (6, f1, repeat('g', 64)), (7, f1, ''), (8, f1, ' ' || left(l1, 63))) x(r, f, l);
  perform pg_temp.verdict('JX-B8. une empreinte nulle, courte, longue, en majuscules, hors de l''hexadécimal, vide ou avec une espace (22023, chaque fois)', texte,
    texte = 'refusé,refusé,refusé,refusé,refusé,refusé,refusé,refusé');
  issue := pg_temp.tente(membre, pg_temp.appel(da, 'quadra', 1999, '2026-04-01', '2026-03-31', false, 0, 0, 'x', 'y'));
  perform pg_temp.verdict('JX-B9. l''ordre : le logiciel avant l''année', issue, issue = '22023 ' || m_logiciel);
  issue := pg_temp.tente(membre, pg_temp.appel(da, 'acd', 1999, '2026-04-01', '2026-03-31', false, 0, 0, 'x', 'y'));
  perform pg_temp.verdict('JX-B10. … l''année avant la période', issue, issue = '22023 ' || m_annee);
  issue := pg_temp.tente(membre, pg_temp.appel(da, 'acd', 2026, '2026-04-01', '2026-03-31', false, 0, 0, 'x', 'y'));
  perform pg_temp.verdict('JX-B11. … la période avant les nombres', issue, issue = '22023 ' || m_periode);
  issue := pg_temp.tente(membre, pg_temp.appel(da, 'acd', 2026, '2026-03-01', '2026-03-31', false, 0, 0, 'x', 'y'));
  perform pg_temp.verdict('JX-B12. … et les nombres avant les empreintes', issue, issue = '22023 ' || m_nombres);

  -- ══ JX-C. Ce que la fonction écrit ══
  issue := pg_temp.fait(chef, pg_temp.appel(da, 'acd', 2026, '2026-01-01', '2026-01-31', false, 12, 30, f1, l1));
  select count(*) into n from exports_vers_un_logiciel where dossier_id = da and du = '2026-01-01' and au = '2026-01-31';
  perform pg_temp.verdict('JX-C1. la même période notée deux fois : deux lignes (un export parti ne se remplace pas)', issue || ' ' || n, issue = 'OK 1|true' and n = 2);
  perform pg_temp.verdict('JX-C2. le réglage local de la fonction est refermé après l''appel', coalesce(current_setting('jd.exports_vers_un_logiciel', true), 'nul'),
    coalesce(current_setting('jd.exports_vers_un_logiciel', true), '') = '');
  issue := pg_temp.proprietaire(format($q$insert into exports_vers_un_logiciel (dossier_id, logiciel, annee, du, au, sans_a_nouveaux,
      nb_ecritures, nb_lignes, empreinte_du_fichier, empreinte_des_lignes, exporte_par) values (%L, 'acd', 2026, '2026-05-01', '2026-05-31',
      false, 1, 2, %L, %L, %L) returning 1$q$, da, f1, l1, chef));
  perform pg_temp.verdict('JX-C3. … le propriétaire n''écrit donc rien en direct juste après lui (42501)', issue, issue = '42501 ' || m_garde);
  select count(*) || '|' || count(distinct id) into texte from exports_vers_un_logiciel where dossier_id = da;
  issue := pg_temp.tente(chef, format($q$select (r.id is not null and not exists (select 1 from exports_vers_un_logiciel x where x.id = r.id))::text
      from public.noter_export_vers_un_logiciel(%L::uuid, 'acd', 2026, '2026-06-01'::date, '2026-06-30'::date, false, 1, 2, %L, %L) r$q$, da, f1, l1));
  perform pg_temp.verdict('JX-C4. la fonction rend un identifiant neuf (l''instantané de l''appel ne voit pas encore la ligne)', texte || ' ' || issue, issue = 'OK true');

  -- ══ JX-D. La garde et les contraintes ══
  issue := pg_temp.proprietaire(format($q$insert into exports_vers_un_logiciel (dossier_id, logiciel, annee, du, au, sans_a_nouveaux,
      nb_ecritures, nb_lignes, empreinte_du_fichier, empreinte_des_lignes, exporte_par) values (%L, 'acd', 2026, '2026-05-01', '2026-05-31',
      false, 1, 2, %L, %L, %L) returning 1$q$, dr, f1, l1, chef));
  perform pg_temp.verdict('JX-D1. le propriétaire n''insère pas de ligne en direct (42501)', issue, issue = '42501 ' || m_garde);
  issue := pg_temp.proprietaire(format($q$update exports_vers_un_logiciel set nb_lignes = nb_lignes + 1 where dossier_id = %L returning 1$q$, da));
  perform pg_temp.verdict('JX-D2. … ni n''en réécrit une (23514)', issue, issue = '23514 ' || m_reecrit);
  issue := pg_temp.proprietaire(format($q$with x as (select set_config('jd.exports_vers_un_logiciel', %L, true))
    update exports_vers_un_logiciel set nb_lignes = nb_lignes + 1 where dossier_id = %L and exists (select 1 from x) returning 1$q$, da, da));
  perform pg_temp.verdict('JX-D3. … même sous le réglage local de la fonction (23514)', issue, issue = '23514 ' || m_reecrit);
  issue := pg_temp.proprietaire(format($q$delete from exports_vers_un_logiciel where dossier_id = %L returning 1$q$, da));
  perform pg_temp.verdict('JX-D4. … ni n''en retire une, son dossier encore là (23514)', issue, issue = '23514 ' || m_part);
  issue := pg_temp.proprietaire(format($q$with x as (select set_config('jd.exports_vers_un_logiciel', %L, true))
    insert into exports_vers_un_logiciel (dossier_id, logiciel, annee, du, au, sans_a_nouveaux, nb_ecritures, nb_lignes,
      empreinte_du_fichier, empreinte_des_lignes, exporte_par) select %L, 'acd', 2026, '2026-05-01', '2026-05-31', false, 1, 2, %L, %L, %L
      from x returning 1$q$, dr, dr, f1, l1, chef));
  perform pg_temp.verdict('JX-D5. sous le réglage local de son dossier, l''insertion passe (le chemin de la fonction)', issue, issue = 'OK 1');
  issue := pg_temp.tente(membre, format($q$insert into exports_vers_un_logiciel (dossier_id, logiciel, annee, du, au, sans_a_nouveaux,
      nb_ecritures, nb_lignes, empreinte_du_fichier, empreinte_des_lignes, exporte_par) values (%L, 'acd', 2026, '2026-05-01', '2026-05-31',
      false, 1, 2, %L, %L, %L) returning 1$q$, da, f1, l1, membre));
  perform pg_temp.verdict('JX-D6. le membre n''insère pas de ligne en direct (42501)', issue, issue = '42501 ' || m_garde);
  -- Le membre lit les lignes du dossier (JX-A6) : une mise à jour ou un retrait qui ne rend aucune ligne n'a rien touché.
  issue := pg_temp.tente(membre, format($q$update exports_vers_un_logiciel set nb_lignes = nb_lignes + 1 where dossier_id = %L returning 1$q$, da));
  perform pg_temp.verdict('JX-D7. … ni n''en réécrit une (aucune policy de mise à jour : aucune ligne touchée)', issue, issue = 'OK ');
  issue := pg_temp.tente(membre, format($q$delete from exports_vers_un_logiciel where dossier_id = %L returning 1$q$, da));
  perform pg_temp.verdict('JX-D8. … ni n''en retire une (aucune policy de retrait : aucune ligne retirée)', issue, issue = 'OK ');
  issue := pg_temp.tente(chef, format($q$insert into exports_vers_un_logiciel (id, dossier_id, logiciel, annee, du, au, sans_a_nouveaux,
      nb_ecritures, nb_lignes, empreinte_du_fichier, empreinte_des_lignes, exporte_par, exporte_le)
    values ('e9410000-0000-4000-8000-0000000000e1', %L, 'acd', 2020, '2020-01-01', '2020-12-31', true, 4, 9, %L, %L, %L, '2021-02-03T04:05:06Z')
    returning id || '|' || (exporte_par = %L) || '|' || to_char(exporte_le at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS')$q$, dr, f1, l1, membre, membre));
  perform pg_temp.verdict('JX-D9. le super-administrateur réinsère une ligne telle qu''elle a été écrite (la restauration) : son identifiant, son auteur, son instant', issue,
    issue = 'OK e9410000-0000-4000-8000-0000000000e1|true|2021-02-03 04:05:06');
  issue := pg_temp.tente(chef, format($q$update exports_vers_un_logiciel set nb_lignes = nb_lignes + 1 where dossier_id = %L returning 1$q$, da));
  perform pg_temp.verdict('JX-D10. … mais ne réécrit rien en direct, lui non plus', issue, issue = 'OK ');
  issue := pg_temp.tente(chef, format($q$delete from exports_vers_un_logiciel where dossier_id = %L returning 1$q$, da));
  perform pg_temp.verdict('JX-D11. … ni ne retire rien', issue, issue = 'OK ');
  select string_agg(pg_temp.tente(chef, format($q$insert into exports_vers_un_logiciel (dossier_id, logiciel, annee, du, au, sans_a_nouveaux,
      nb_ecritures, nb_lignes, empreinte_du_fichier, empreinte_des_lignes, exporte_par) values (%L, %L, %s, %L, %L, false, %s, %s, %L, %L, %L)
      returning 1$q$, dr, lo, an, d, f, e, l, fi, li, chef)), ' ; ' order by r)
    into texte from (values
      (1, 'quadra', 2026, '2026-01-01'::date, '2026-01-31'::date, 1, 2, f1, l1),
      (2, 'acd', 1999, '1999-01-01', '1999-01-31', 1, 2, f1, l1),
      (3, 'acd', 2026, '2026-02-01', '2026-01-31', 1, 2, f1, l1),
      (4, 'acd', 2026, '2026-01-01', '2026-01-31', 0, 2, f1, l1),
      (5, 'acd', 2026, '2026-01-01', '2026-01-31', 1, 2, upper(f1), l1),
      (6, 'acd', 2026, '2026-01-01', '2026-01-31', 1, 2, f1, left(l1, 63))) x(r, lo, an, d, f, e, l, fi, li);
  perform pg_temp.verdict('JX-D12. une valeur hors de ses bornes écrite en direct par le super-administrateur : la contrainte de chacune (23514)', texte,
    texte like '23514 %exports_vers_un_logiciel_logiciel% ; 23514 %exports_vers_un_logiciel_annee% ; 23514 %exports_vers_un_logiciel_periode% ; '
      || '23514 %exports_vers_un_logiciel_nombres% ; 23514 %exports_vers_un_logiciel_empreinte_du_fichier% ; 23514 %exports_vers_un_logiciel_empreinte_des_lignes%');

  -- ══ JX-E. La suppression du dossier : la cascade ══
  perform pg_temp.fait(chef, pg_temp.appel(dc, 'acd', 2026, '2026-01-01', '2026-01-31', false, 1, 2, f1, l1));
  perform pg_temp.fait(membre, pg_temp.appel(dc, 'acd', 2026, '2026-02-01', '2026-02-28', false, 1, 2, f1, l1));
  select count(*) into n from exports_vers_un_logiciel where dossier_id = dc;
  issue := pg_temp.proprietaire(format($q$with sup as (delete from dossiers where id = %L returning 1)
    select (select count(*) from sup)::text$q$, dc));
  perform pg_temp.verdict('JX-E1. le propriétaire supprime un dossier qui porte deux exports notés : ils partent avec lui', n || ' ' || issue, n = 2 and issue = 'OK 1');
  issue := pg_temp.tente(chef, format($q$with sup as (delete from dossiers where id = %L returning 1) select (select count(*) from sup)::text$q$, dc));
  perform pg_temp.verdict('JX-E2. … le chef aussi, par la policy des dossiers', issue, issue = 'OK 1');
  select count(*) into n from exports_vers_un_logiciel where dossier_id = dc;
  perform pg_temp.verdict('JX-E3. … et les deux essais se sont annulés : les exports du dossier sont encore là', n::text, n = 2);

  -- ══ JX-F. Le catalogue ══
  select (select relrowsecurity from pg_class where oid = 'public.exports_vers_un_logiciel'::regclass)::text
    || ' ' || (select string_agg(polname || ':' || polcmd::text || ':' || coalesce(pg_get_expr(polqual, polrelid), '-') || ':'
                                 || coalesce(pg_get_expr(polwithcheck, polrelid), '-'), ',' order by polname)
               from pg_policy where polrelid = 'public.exports_vers_un_logiciel'::regclass and not (polname = 'deux_facteurs' and not polpermissive))
    || ' ' || (select string_agg(tgname::text || ':' || tgtype, ',' order by tgname collate "C") from pg_trigger
               where tgrelid = 'public.exports_vers_un_logiciel'::regclass and not tgisinternal)
    into texte;
  perform pg_temp.verdict('JX-F1. la RLS, la lecture du cabinet du dossier et la réinsertion du super-administrateur ; la garde seule, sans la porte, avant chaque écriture et chaque retrait', texte,
    texte = 'true exports_vers_un_logiciel_lecture:r:admin_du_dossier(dossier_id):-,exports_vers_un_logiciel_restauration:a:-:is_super_admin() exports_vers_un_logiciel_garde:31');
  select string_agg(p.proname || ':' || p.prosecdef || ':' || p.provolatile::text || ':' || has_function_privilege('anon', p.oid, 'execute')
                    || '/' || has_function_privilege('authenticated', p.oid, 'execute')
                    || '/' || exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0), ',' order by p.proname)
    into texte from pg_proc p where p.pronamespace = 'public'::regnamespace
     and p.proname in ('noter_export_vers_un_logiciel', 'garder_exports_vers_un_logiciel');
  perform pg_temp.verdict('JX-F2. l''exécution : la fonction au compte connecté seul, aux droits du propriétaire ; la garde à personne, aux droits de l''appelant', texte,
    texte = 'garder_exports_vers_un_logiciel:false:v:false/false/false,noter_export_vers_un_logiciel:true:v:false/true/false');
  select string_agg(distinct a.privilege_type, ',' order by a.privilege_type) into texte
    from pg_class c cross join lateral aclexplode(c.relacl) a
   where c.oid = 'public.exports_vers_un_logiciel'::regclass and a.grantee in ('anon'::regrole, 'authenticated'::regrole);
  perform pg_temp.verdict('JX-F3. les droits de la table : SELECT, INSERT, UPDATE et DELETE seuls (droits_hors_rls)', texte,
    texte = 'DELETE,INSERT,SELECT,UPDATE');
  select (select confdeltype::text from pg_constraint
      where conname = 'exports_vers_un_logiciel_dossier_id_fkey' and conrelid = 'public.exports_vers_un_logiciel'::regclass)
    || ' | ' || (select string_agg(a.attname || ':' || format_type(a.atttypid, a.atttypmod) || ':' || a.attnotnull, ',' order by a.attnum)
                 from pg_attribute a where a.attrelid = 'public.exports_vers_un_logiciel'::regclass and a.attnum > 0 and not a.attisdropped)
    into texte;
  perform pg_temp.verdict('JX-F4. la clé vers le dossier en cascade, les colonnes et leur nullité (aucun texte libre)', texte,
    texte = 'c | id:uuid:true,dossier_id:uuid:true,logiciel:text:true,annee:integer:true,du:date:true,au:date:true,sans_a_nouveaux:boolean:true,'
      || 'nb_ecritures:integer:true,nb_lignes:integer:true,empreinte_du_fichier:text:true,empreinte_des_lignes:text:true,exporte_par:uuid:true,'
      || 'exporte_le:timestamp with time zone:true');
  -- La restrictive de la double authentification ne se juge pas ici : le bloc DF de rls.sql la veut sur chaque table de public
  -- une fois `deux_facteurs_exiges` collée, et deuxFacteursDesTablesNeuves.test.ts lit sa pose sous condition dans la migration.

  -- ══ Les mutations ══
  -- M-JX1 : l'accès ouvert à tout compte connecté.
  begin
    execute replace(pg_get_functiondef('public.noter_export_vers_un_logiciel(uuid, text, integer, date, date, boolean, integer, integer, text, text)'::regprocedure),
      'or not coalesce(public.admin_du_dossier(p_dossier_id), false)', '');
    issue := pg_temp.tente(client, pg_temp.appel(da, 'acd', 2026, '2026-03-01', '2026-03-31', false, 1, 2, f1, l1));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX1 — l''accès sans admin_du_dossier (JX-A9)', issue, issue like 'OK %');
  -- M-JX2 : la garde sans le chemin de l'écriture.
  begin
    execute replace(pg_get_functiondef('public.garder_exports_vers_un_logiciel()'::regprocedure),
      'is distinct from new.dossier_id::text', 'is distinct from new.dossier_id::text and false');
    issue := pg_temp.proprietaire(format($q$insert into exports_vers_un_logiciel (dossier_id, logiciel, annee, du, au, sans_a_nouveaux,
        nb_ecritures, nb_lignes, empreinte_du_fichier, empreinte_des_lignes, exporte_par) values (%L, 'acd', 2026, '2026-05-01', '2026-05-31',
        false, 1, 2, %L, %L, %L) returning 1$q$, dr, f1, l1, chef));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX2 — la garde ouverte à toute insertion directe (JX-D1)', issue, issue = 'OK 1');
  -- M-JX3 : la mise à jour admise (sans sa branche, la garde ne la refuse plus que hors du réglage local : JX-D3 la voit).
  begin
    execute replace(pg_get_functiondef('public.garder_exports_vers_un_logiciel()'::regprocedure), 'if tg_op = ''UPDATE'' then', 'if false then');
    issue := pg_temp.proprietaire(format($q$with x as (select set_config('jd.exports_vers_un_logiciel', %L, true))
      update exports_vers_un_logiciel set nb_lignes = nb_lignes + 1
       where id = (select id from exports_vers_un_logiciel where dossier_id = %L limit 1) and exists (select 1 from x) returning 1$q$, da, da));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX3 — la garde qui laisse réécrire une ligne (JX-D3)', issue, issue = 'OK 1');
  -- M-JX4 : le retrait admis, le dossier encore là.
  begin
    execute replace(pg_get_functiondef('public.garder_exports_vers_un_logiciel()'::regprocedure),
      'if not exists (select 1 from public.dossiers d where d.id = old.dossier_id) then', 'if true then');
    issue := pg_temp.proprietaire(format($q$delete from exports_vers_un_logiciel where id = (select id from exports_vers_un_logiciel where dossier_id = %L limit 1) returning 1$q$, da));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX4 — la garde qui laisse retirer une ligne (JX-D4)', issue, issue = 'OK 1');
  -- M-JX5 : la cascade refusée (la garde qui ne reconnaît plus le dossier parti).
  begin
    execute replace(pg_get_functiondef('public.garder_exports_vers_un_logiciel()'::regprocedure),
      'if not exists (select 1 from public.dossiers d where d.id = old.dossier_id) then', 'if false then');
    issue := pg_temp.proprietaire(format($q$with sup as (delete from dossiers where id = %L returning 1) select (select count(*) from sup)::text$q$, dc));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX5 — la garde qui retient la cascade du dossier (JX-E1)', issue, issue = '23514 ' || m_part);
  -- M-JX6 : la lecture élargie au client du dossier.
  begin
    alter policy exports_vers_un_logiciel_lecture on public.exports_vers_un_logiciel
      using (admin_du_dossier(dossier_id) or exists (select 1 from memberships m where m.dossier_id = exports_vers_un_logiciel.dossier_id and m.user_id = auth.uid()));
    issue := pg_temp.tente(client, format('select count(*)::text from exports_vers_un_logiciel where dossier_id = %L', da));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX6 — la lecture élargie au client du dossier (JX-A10)', issue, issue is distinct from 'OK 0' and issue like 'OK %');
  -- M-JX7 : la porte de la restauration fermée.
  begin
    alter policy exports_vers_un_logiciel_restauration on public.exports_vers_un_logiciel with check (false);
    issue := pg_temp.tente(chef, format($q$insert into exports_vers_un_logiciel (dossier_id, logiciel, annee, du, au, sans_a_nouveaux,
        nb_ecritures, nb_lignes, empreinte_du_fichier, empreinte_des_lignes, exporte_par) values (%L, 'acd', 2026, '2026-05-01', '2026-05-31',
        false, 1, 2, %L, %L, %L) returning 1$q$, dr, f1, l1, chef));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX7 — la porte de la restauration fermée (JX-D9)', issue, issue like '42501 %');
  -- M-JX8 : le réglage local laissé ouvert après l'appel.
  begin
    execute replace(pg_get_functiondef('public.noter_export_vers_un_logiciel(uuid, text, integer, date, date, boolean, integer, integer, text, text)'::regprocedure),
      'perform set_config(''jd.exports_vers_un_logiciel'', '''', true);', 'perform 1;');
    perform pg_temp.fait(chef, pg_temp.appel(da, 'acd', 2026, '2026-07-01', '2026-07-31', false, 1, 2, f1, l1));
    issue := pg_temp.proprietaire(format($q$insert into exports_vers_un_logiciel (dossier_id, logiciel, annee, du, au, sans_a_nouveaux,
        nb_ecritures, nb_lignes, empreinte_du_fichier, empreinte_des_lignes, exporte_par) values (%L, 'acd', 2026, '2026-05-01', '2026-05-31',
        false, 1, 2, %L, %L, %L) returning 1$q$, da, f1, l1, chef));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX8 — le réglage local laissé ouvert après l''appel (JX-C3)', issue, issue = 'OK 1');
  -- M-JX9 : la période non jugée par la fonction (la contrainte la refuse encore, mais plus sous ses mots).
  begin
    execute replace(pg_get_functiondef('public.noter_export_vers_un_logiciel(uuid, text, integer, date, date, boolean, integer, integer, text, text)'::regprocedure),
      'or p_du > p_au', '');
    issue := pg_temp.tente(membre, pg_temp.appel(da, 'acd', 2026, '2026-04-01', '2026-03-31', false, 1, 2, f1, l1));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX9 — la période inversée non jugée par la fonction (JX-B4)', issue, issue is distinct from '22023 ' || m_periode);
  -- M-JX10 : la forme des empreintes non jugée par la fonction.
  begin
    execute replace(pg_get_functiondef('public.noter_export_vers_un_logiciel(uuid, text, integer, date, date, boolean, integer, integer, text, text)'::regprocedure),
      'or p_empreinte_du_fichier !~ ''^[0-9a-f]{64}$''', '');
    issue := pg_temp.tente(membre, pg_temp.appel(da, 'acd', 2026, '2026-03-01', '2026-03-31', false, 1, 2, upper(f1), l1));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX10 — l''empreinte du fichier non jugée par la fonction (JX-B8)', issue, issue is distinct from '22023 ' || m_empreintes);
  -- M-JX11 et M-JX12 : une policy de mise à jour ou de retrait ouverte au cabinet du dossier (la garde la refuserait encore,
  -- mais le contrôle doit voir que la RLS ne filtre plus).
  begin
    create policy jx_mutation_maj on public.exports_vers_un_logiciel for update to authenticated
      using (admin_du_dossier(dossier_id)) with check (admin_du_dossier(dossier_id));
    issue := pg_temp.tente(membre, format($q$update exports_vers_un_logiciel set nb_lignes = nb_lignes + 1 where dossier_id = %L returning 1$q$, da));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX11 — une policy de mise à jour au cabinet du dossier (JX-D7)', issue, issue is distinct from 'OK ');
  begin
    create policy jx_mutation_retrait on public.exports_vers_un_logiciel for delete to authenticated using (admin_du_dossier(dossier_id));
    issue := pg_temp.tente(membre, format($q$delete from exports_vers_un_logiciel where dossier_id = %L returning 1$q$, da));
    raise exception 'ANNULATION_MUTATION';
  exception when others then if sqlerrm <> 'ANNULATION_MUTATION' then issue := sqlstate || ' ' || sqlerrm; end if;
  end;
  insert into jx_mutation (mutation, observe, mord) values ('M-JX12 — une policy de retrait au cabinet du dossier (JX-D8)', issue, issue is distinct from 'OK ');
end
$essai$;

select 'INVARIANTS' as tableau, controle as ligne, case when ok then 'juste' else '*** EN FAUTE ***' end as resultat, observe as detail
  from jx_verdict
union all
select 'MUTATIONS', mutation, case when mord then 'le contrôle mord' else '*** NE MORD PAS ***' end, observe
  from jx_mutation
union all
select 'BILAN', 'invariants et mutations',
  (select count(*) filter (where not ok) from jx_verdict) || ' en faute / ' || (select count(*) from jx_verdict) || ' ; '
  || (select count(*) filter (where mord) from jx_mutation) || ' mutations sur ' || (select count(*) from jx_mutation) || ' qui mordent', ''
order by 1 desc, 2;

rollback;

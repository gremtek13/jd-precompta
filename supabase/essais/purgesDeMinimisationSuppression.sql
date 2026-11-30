-- LES DEUX PURGES DE MINIMISATION (RGPD5-Q1 ET RGPD5-Q2 ; la migration `purges_de_minimisation`, en production depuis le
-- 29/11/2026, 270, supabase/schema/20261129160000_…). Le récit : HISTORIQUE.md, « 29/11/2026 — VERS-Q1, SAUVQ1-Q1, RGPD5 ET PIECE-Q1 ».
-- SUR UNE RÉPLIQUE SEULEMENT : il insère un dossier, deux exercices validés, trois imports du facturé et leurs empreintes, trois
-- conversations de l'assistant, puis en RETIRE par les deux purges. À rejouer, par psql (`-f`, pas `-1` : le fichier ouvre et
-- ANNULE sa propre transaction), après toute migration qui touche les deux purges, `garder_factures_assurance_maladie`,
-- `importer_factures_assurance_maladie`, `lots_teletransmission_importes` ou `agent_conversations`.
--
-- Ce qui se prouve ici, par impersonation : seul le cabinet du dossier compte et purge (le client d'essai et l'anonyme en 42501) ;
-- une empreinte ne se purge que si toutes les années de son import sont validées depuis un an (2024 validé il y a deux ans : oui ;
-- un import qui déborde sur 2025, validé il y a six mois : non) ; l'import et ses totaux restent ; une seconde purge ne retire
-- rien ; sans la porte de la purge, la garde du facturé refuse le retrait direct d'une empreinte ; une conversation ne se retire
-- qu'entière, et seulement si son DERNIER message a plus de douze mois. Deux mutations mordent : la sélection des imports sans
-- son année, et celle des conversations jugée sur leur premier message. Après la purge (17 à 19, RGPD5Q1-Q1) : un lot créé dans
-- la période de l'import purgé se refuse (22023), sous les mots du corps de la fonction d'import en base — ceux de BOR3, qui
-- parlent d'un import restauré, ou ceux de `message_de_l_import_apres_la_purge` (en production depuis le 30/11/2026, 272), qui disent la purge ; un lot de la
-- période d'un import qui garde son registre, ou hors de toute période, s'importe.
begin;
create temp table essai_pm (rang int, controle text, attendu text, observe text, ok boolean) on commit drop;
grant all on essai_pm to public;

create function pg_temp.essayer(qui text, requete text) returns text language plpgsql as $f$
declare
  v text;
begin
  begin
    if qui = 'anon' then
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      execute 'set local role anon';
    elsif qui is not null then
      perform set_config('request.jwt.claims', json_build_object('sub', qui, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';
    end if;
    execute requete into v;
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return 'OK:' || coalesce(v, '∅');
  exception when others then
    execute 'reset role';
    perform set_config('request.jwt.claims', '', true);
    return sqlstate || ':' || sqlerrm;
  end;
end
$f$;

create function pg_temp.noter(p_rang int, p_controle text, p_attendu text, p_observe text) returns void
language sql as $f$ insert into essai_pm values (p_rang, p_controle, p_attendu, p_observe, p_observe like p_attendu || '%') $f$;

do $essai$
declare
  cabinet constant uuid := 'cab10000-0000-4000-8000-000000000001';
  d constant uuid := 'c0de1129-0000-4000-8000-0000000000d3';
  i1 constant uuid := 'c0de1129-0000-4000-8000-0000000000e1';
  i2 constant uuid := 'c0de1129-0000-4000-8000-0000000000e2';
  i3 constant uuid := 'c0de1129-0000-4000-8000-0000000000e3';
  c1 constant uuid := 'c0de1129-0000-4000-8000-0000000000f1';
  c2 constant uuid := 'c0de1129-0000-4000-8000-0000000000f2';
  c3 constant uuid := 'c0de1129-0000-4000-8000-0000000000f3';
  super constant text := 'bd6bd047-0ef0-4c9d-a319-1b642aaf2162';
  client constant text := '797fe440-df8d-4b8e-828b-d148927bfd60';
  r text;
begin
  if not exists (select 1 from pg_roles where rolname = 'proprietaire') then
    raise exception 'ESSAI_HORS_REPLIQUE : cet essai insère un dossier, des exercices validés, des imports et des conversations, puis en retire ; il ne se joue que sur une réplique ; le rôle proprietaire, que toute réplique porte, est absent : rien n''est écrit.';
  end if;
  if to_regprocedure('public.purger_empreintes_des_lots(uuid)') is null then
    insert into essai_pm values (0, 'PM. EN ATTENTE de la migration purges_de_minimisation', 'la migration', 'absente', true);
    return;
  end if;
  insert into dossiers (id, nom, cabinet_id, mode_comptable, compte_notes_de_frais) values (d, 'ESSAI PM', cabinet, 'tresorerie', '455000');
  -- Deux exercices validés, leurs filets écartés le temps de les insérer : 2024 il y a deux ans, 2025 il y a six mois.
  alter table exercices_valides disable trigger user;
  insert into exercices_valides (dossier_id, annee, valide_le, valide_par, mode_comptable, nb_lignes, nb_ecritures, total_debit,
      total_credit, empreinte, forme_empreinte, declaration)
    values (d, 2024, now() - interval '2 years', super::uuid, 'tresorerie', 0, 0, 0, 0, repeat('0', 64), 2, '{}'::jsonb),
           (d, 2025, now() - interval '6 months', super::uuid, 'tresorerie', 0, 0, 0, 0, repeat('0', 64), 2, '{}'::jsonb);
  alter table exercices_valides enable trigger user;
  -- Trois imports du facturé, chacun par la porte de son import : mars 2024 (deux lots), décembre 2024 à janvier 2025 (un lot),
  -- février 2025 (un lot).
  perform set_config('jd.factures_assurance_maladie', i1::text, true);
  insert into imports_factures_assurance_maladie (id, dossier_id, premier_lot_le, dernier_lot_le, nombre_de_lots, nombre_de_factures, importe_par, importe_le)
    values (i1, d, '2024-03-01', '2024-03-31', 2, 4, super::uuid, now());
  insert into factures_assurance_maladie (id, dossier_id, import_id, date_creation_lot, part, montant_centimes, nombre_de_lots, nombre_de_factures)
    values (gen_random_uuid(), d, i1, '2024-03-01', 'obligatoire', 10000, 2, 4);
  insert into lots_teletransmission_importes (dossier_id, import_id, empreinte) values (d, i1, decode(repeat('01', 32), 'hex')), (d, i1, decode(repeat('02', 32), 'hex'));
  perform set_config('jd.factures_assurance_maladie', i2::text, true);
  insert into imports_factures_assurance_maladie (id, dossier_id, premier_lot_le, dernier_lot_le, nombre_de_lots, nombre_de_factures, importe_par, importe_le)
    values (i2, d, '2024-12-15', '2025-01-10', 1, 1, super::uuid, now());
  insert into lots_teletransmission_importes (dossier_id, import_id, empreinte) values (d, i2, decode(repeat('03', 32), 'hex'));
  perform set_config('jd.factures_assurance_maladie', i3::text, true);
  insert into imports_factures_assurance_maladie (id, dossier_id, premier_lot_le, dernier_lot_le, nombre_de_lots, nombre_de_factures, importe_par, importe_le)
    values (i3, d, '2025-02-01', '2025-02-28', 1, 1, super::uuid, now());
  insert into lots_teletransmission_importes (dossier_id, import_id, empreinte) values (d, i3, decode(repeat('04', 32), 'hex'));
  perform set_config('jd.factures_assurance_maladie', '', true);
  -- Trois conversations : c1 tout entière de plus de douze mois ; c2 commencée il y a treize mois, reprise hier ; c3 récente.
  insert into agent_conversations (dossier_id, conversation_id, role, texte, created_at) values
    (d, c1, 'user', 'ESSAI PM QUESTION', now() - interval '14 months'), (d, c1, 'assistant', 'ESSAI PM RÉPONSE', now() - interval '13 months'),
    (d, c2, 'user', 'ESSAI PM QUESTION', now() - interval '13 months'), (d, c2, 'assistant', 'ESSAI PM RÉPONSE', now() - interval '1 day'),
    (d, c3, 'user', 'ESSAI PM QUESTION', now() - interval '2 months');

  perform pg_temp.noter(1, 'le cabinet compte les empreintes purgeables : celles de mars 2024 seules', 'OK:2',
    pg_temp.essayer(super, format('select public.empreintes_des_lots_purgeables(%L)::text', d)));
  perform pg_temp.noter(2, 'le client d''essai ne compte pas', '42501',
    pg_temp.essayer(client, format('select public.empreintes_des_lots_purgeables(%L)::text', d)));
  perform pg_temp.noter(3, 'le client d''essai ne purge pas', '42501',
    pg_temp.essayer(client, format('select public.purger_empreintes_des_lots(%L)::text', d)));
  perform pg_temp.noter(4, 'l''anonyme ne purge pas', '42501',
    pg_temp.essayer('anon', format('select public.purger_empreintes_des_lots(%L)::text', d)));
  begin
    delete from lots_teletransmission_importes where import_id = i1;
    r := 'OK';
  exception when others then
    r := sqlstate;
  end;
  perform pg_temp.noter(5, 'sans la porte, la garde du facturé refuse le retrait direct d''une empreinte', '23514', r);
  perform pg_temp.noter(6, 'la purge retire les deux empreintes de mars 2024', 'OK:2',
    pg_temp.essayer(super, format('select public.purger_empreintes_des_lots(%L)::text', d)));
  perform pg_temp.noter(7, 'les empreintes d''un import qui touche 2025 restent', '2',
    (select count(*)::text from lots_teletransmission_importes where dossier_id = d));
  perform pg_temp.noter(8, 'les trois imports et leurs totaux restent', '3 1',
    (select count(*)::text from imports_factures_assurance_maladie where dossier_id = d) || ' '
      || (select count(*)::text from factures_assurance_maladie where dossier_id = d));
  perform pg_temp.noter(9, 'une seconde purge ne retire rien', 'OK:0',
    pg_temp.essayer(super, format('select public.purger_empreintes_des_lots(%L)::text', d)));
  perform pg_temp.noter(10, 'la porte refermée après la purge', 'fermée',
    case when coalesce(current_setting('jd.factures_assurance_maladie', true), '') = '' then 'fermée' else 'ouverte' end);

  perform pg_temp.noter(11, 'le cabinet compte une conversation purgeable', 'OK:1',
    pg_temp.essayer(super, format('select public.conversations_de_l_assistant_purgeables(%L)::text', d)));
  perform pg_temp.noter(12, 'le client d''essai ne purge pas les conversations', '42501',
    pg_temp.essayer(client, format('select count(*)::text from public.purger_conversations_de_l_assistant(%L)', d)));
  perform pg_temp.noter(13, 'la purge retire une conversation, ses deux messages', 'OK:1 2',
    pg_temp.essayer(super, format('select conversations || '' '' || messages from public.purger_conversations_de_l_assistant(%L)', d)));
  perform pg_temp.noter(14, 'restent la conversation reprise hier, entière, et la récente', '2 1',
    (select count(*) filter (where conversation_id = c2)::text || ' ' || count(*) filter (where conversation_id = c3)::text
       from agent_conversations where dossier_id = d));

  -- 15. Mutation : la sélection des imports sans son année validée, le débordement sur 2025 se purgerait.
  begin
    create or replace function public.imports_aux_empreintes_purgeables(p_dossier_id uuid) returns setof uuid
    language sql stable set search_path = public as $m$
      select i.id from public.imports_factures_assurance_maladie i
       where i.dossier_id = p_dossier_id and exists (select 1 from public.lots_teletransmission_importes l where l.import_id = i.id)
         and exists (select 1 from public.exercices_valides e where e.dossier_id = i.dossier_id
                      and e.annee = extract(year from i.premier_lot_le)::integer and e.valide_le <= now() - interval '1 year')
    $m$;
    r := pg_temp.essayer(super, format('select public.empreintes_des_lots_purgeables(%L)::text', d));
    raise exception using errcode = 'P0042', message = r;
  exception when sqlstate 'P0042' then
    perform pg_temp.noter(15, 'mutation : sans juger toutes ses années, un import qui touche 2025 se purgerait (la mutation mord)', 'OK:1', sqlerrm);
  end;
  -- 16. Mutation : les conversations jugées sur leur premier message, celle reprise hier se purgerait.
  begin
    create or replace function public.conversations_purgeables(p_dossier_id uuid) returns setof uuid
    language sql stable set search_path = public as $m$
      select c.conversation_id from public.agent_conversations c where c.dossier_id = p_dossier_id
       group by c.conversation_id having min(c.created_at) < now() - interval '12 months'
    $m$;
    r := pg_temp.essayer(super, format('select public.conversations_de_l_assistant_purgeables(%L)::text', d));
    raise exception using errcode = 'P0042', message = r;
  exception when sqlstate 'P0042' then
    perform pg_temp.noter(16, 'mutation : jugée sur son premier message, la conversation reprise hier se purgerait (la mutation mord)', 'OK:1', sqlerrm);
  end;

  -- 17 à 19. L'import de mars 2024, purgé, garde sa période sans registre (RGPD5Q1-Q1).
  perform pg_temp.noter(17, 'après la purge, un lot créé dans la période de l''import purgé se refuse, sous les mots du corps de la fonction d''import en base',
    '22023:' || case (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
                       where p.oid = 'public.importer_factures_assurance_maladie(uuid, jsonb)'::regprocedure)
      when '7a4d62773ec7914e7cc9259b3de82db2' then 'Un import restauré, dont la sauvegarde ne porte pas le registre des lots, couvre le 15/03/2024 : le retirer d''abord, puis réimporter ses bordereaux.'
      when '32882a0c7e7b34a069720f807e57de3d' then 'Un lot de l''envoi, créé le 15/03/2024, tombe dans la période d''un import sans registre de ses lots : la base ne peut pas dire s''il y est déjà, et un lot ne s''importe pas deux fois. Si cet import a été restauré d''une sauvegarde, qui ne porte pas ce registre, il se retire, puis tous ses bordereaux se réimportent ; si ses empreintes ont été purgées, ses exercices validés depuis un an au moins, il garde sa période, qui n''accepte plus de lot.'
      else 'un corps de la fonction d''import que l''essai ne connaît pas' end,
    pg_temp.essayer(super, format('select i.nombre_de_lots::text from public.importer_factures_assurance_maladie(%L, %L::jsonb) i', d,
      '{"version": 1, "lots": [{"numero": 900301, "cree_le": "2024-03-15", "caisse": 691, "nombre_de_factures": 1}], "agregats": []}')));
  perform pg_temp.noter(18, 'un lot de la période d''un import qui garde son registre (décembre 2024) s''importe', 'OK:1',
    pg_temp.essayer(super, format('select i.nombre_de_lots::text from public.importer_factures_assurance_maladie(%L, %L::jsonb) i', d,
      '{"version": 1, "lots": [{"numero": 900302, "cree_le": "2024-12-20", "caisse": 691, "nombre_de_factures": 1}], "agregats": []}')));
  perform pg_temp.noter(19, 'un lot hors de toute période (juin 2024) s''importe', 'OK:1',
    pg_temp.essayer(super, format('select i.nombre_de_lots::text from public.importer_factures_assurance_maladie(%L, %L::jsonb) i', d,
      '{"version": 1, "lots": [{"numero": 900303, "cree_le": "2024-06-15", "caisse": 691, "nombre_de_factures": 1}], "agregats": []}')));
end
$essai$;

select rang, ok, controle, attendu, observe from essai_pm order by rang;
select count(*) filter (where not ok) as en_faute, count(*) as verdicts from essai_pm;
rollback;

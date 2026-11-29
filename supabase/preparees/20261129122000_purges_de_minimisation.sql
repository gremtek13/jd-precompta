-- LES DEUX PURGES DE MINIMISATION : LES EMPREINTES DES LOTS DE TÉLÉTRANSMISSION ET LES CONVERSATIONS DE L'ASSISTANT (RGPD5-Q1 (A)
-- et RGPD5-Q2 (A), tranchées par le cabinet le 29/11/2026, à la recommandation) — PRÉPARÉE le 29/11/2026, PAS APPLIQUÉE. Le
-- constat : HISTORIQUE.md, « 28/11/2026 — RGPD.MD ET PLAN_DE_REPRISE.MD CONFRONTÉS AU DÉPÔT » ; le registre : RGPD.md, §5 ; le
-- récit : « 29/11/2026 — VERS-Q1, SAUVQ1-Q1, RGPD5 ET PIECE-Q1 ». Son retour :
-- supabase/preparees/retour/20261129122100_retour_purges_de_minimisation.sql. Son essai :
-- supabase/essais/purgesDeMinimisationSuppression.sql (sur une réplique). Le module qui la redit : src/lib/purgesDeMinimisation.ts
-- (`PURGES_DE_MINIMISATION_PREVUES`, baissé), confronté à ce texte par src/lib/purgesDeMinimisation.test.ts.
--
-- LES DÉCISIONS. RGPD5-Q1 (A) : les agrégats de l'assurance maladie (paiements et facturé) se gardent avec le dossier, puisqu'ils
-- justifient les recettes ; les empreintes HMAC des lots (`lots_teletransmission_importes`), qui ne servent qu'à refuser un lot
-- importé deux fois, se purgent un an après la validation de leur exercice. RGPD5-Q2 (A) : les conversations de l'assistant
-- (`agent_conversations`, texte libre qui peut nommer un patient ou un tiers) se gardent douze mois, puis se purgent sur un clic
-- du cabinet.
--
-- CE QU'ELLE POSE, aux droits du propriétaire, au cabinet du dossier seul (`admin_du_dossier`, le super-administrateur compris),
-- vérifié avant toute lecture (42501), le chemin fixé :
--   1. `empreintes_des_lots_purgeables(p_dossier_id)` et `purger_empreintes_des_lots(p_dossier_id)` : le nombre d'empreintes
--      qu'une purge retirerait, et la purge, qui rend le nombre retiré. Une empreinte se purge quand TOUTES les années que son
--      import couvre (du premier au dernier lot) sont des exercices validés depuis un an au moins (`exercices_valides.valide_le`).
--      Le retrait passe par la porte que la garde du facturé ouvre au retrait d'un import (`jd.factures_assurance_maladie`), import
--      par import, sans réécrire la garde ; l'import et ses totaux restent.
--   2. `conversations_de_l_assistant_purgeables(p_dossier_id)` et `purger_conversations_de_l_assistant(p_dossier_id)` : le nombre
--      de conversations dont le DERNIER message a plus de douze mois, et la purge, qui retire tous leurs messages et rend les deux
--      nombres. Une conversation se retire entière : la couper laisserait une réponse sans sa question.
--   3. `imports_aux_empreintes_purgeables(p_dossier_id)` et `conversations_purgeables(p_dossier_id)`, les deux sélections, qu'aucun
--      rôle de l'API n'exécute : le compte et la purge jugent par la même.
--
-- CE QUI A ÉTÉ CHOISI, ET POURQUOI :
--   - un clic du cabinet pour les deux, rien de seul : aucune tâche planifiée ne tourne dans l'application, et une purge se dit
--     avant de partir (RGPD.md, §5 : « rien ne se purge seul ») ;
--   - l'horloge de la base, jamais celle de l'appelant : un navigateur à la date fausse ne purge rien de plus ;
--   - un import purgé garde sa période : la fonction d'import refuse déjà tout lot créé dans la période d'un import sans registre
--     (le cas d'un import restauré), si bien qu'un lot purgé ne se réimporte pas en double ; son message parle d'un import
--     restauré (RGPD5Q1-Q1, posée au cabinet).
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, aucune policy, aucune garde ; `garder_factures_assurance_maladie` et
-- `admin_du_dossier` sont appelées, jamais réécrites (la garde de tête vérifie leurs corps à l'empreinte). L'application n'offre
-- aucune purge tant que `PURGES_DE_MINIMISATION_PREVUES` est baissé.
--
-- À COLLER : ses deux purges retirent des lignes (`delete`), ce qui retient l'outil. Le cabinet la colle dans l'éditeur SQL,
-- dans une transaction, avec la ligne d'historique que l'outil aurait posée. VERSION PROVISOIRE, HORS DE L'EXPORT. Ni barre
-- oblique inverse, ni retour chariot.

-- ══ 0. La garde de tête ══════════
do $garde$
declare
  v_nombre integer;
begin
  if to_regprocedure('public.purger_empreintes_des_lots(uuid)') is not null
     or to_regprocedure('public.purger_conversations_de_l_assistant(uuid)') is not null
     or to_regprocedure('public.imports_aux_empreintes_purgeables(uuid)') is not null then
    raise exception 'La migration purges_de_minimisation est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  select count(*) into v_nombre from pg_attribute a
   where not a.attisdropped
     and ((a.attrelid = 'public.lots_teletransmission_importes'::regclass and a.attname in ('dossier_id', 'import_id'))
       or (a.attrelid = 'public.imports_factures_assurance_maladie'::regclass and a.attname in ('id', 'dossier_id', 'premier_lot_le', 'dernier_lot_le'))
       or (a.attrelid = 'public.exercices_valides'::regclass and a.attname in ('dossier_id', 'annee', 'valide_le'))
       or (a.attrelid = 'public.agent_conversations'::regclass and a.attname in ('dossier_id', 'conversation_id', 'created_at')));
  if v_nombre <> 12 then
    raise exception 'Une colonne que cette migration lit manque (% sur 12) : relire la base.', v_nombre;
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.garder_factures_assurance_maladie()'))
       is distinct from '6e9c549411efffe3768cfcf398f8d4c2'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.admin_du_dossier(uuid)'))
       is distinct from '30e9b7246cb939741fe58f4ffc27adf4' then
    raise exception 'garder_factures_assurance_maladie ou admin_du_dossier n''est plus celle que cette migration suppose (empreintes 6e9c5494… et 30e9b724…) : la relire avant d''appliquer cette migration.';
  end if;
end
$garde$;

-- ══ 1. Les deux sélections ══════════
-- Un import dont TOUTES les années, du premier au dernier lot, sont des exercices validés depuis un an au moins, et qui porte
-- encore des empreintes.
create function public.imports_aux_empreintes_purgeables(p_dossier_id uuid) returns setof uuid
language sql
stable
set search_path = public
as $$
  select i.id
    from public.imports_factures_assurance_maladie i
   where i.dossier_id = p_dossier_id
     and exists (select 1 from public.lots_teletransmission_importes l where l.import_id = i.id)
     and not exists (
       select 1
         from generate_series(extract(year from i.premier_lot_le)::integer, extract(year from i.dernier_lot_le)::integer) a(annee)
        where not exists (select 1 from public.exercices_valides e
                           where e.dossier_id = i.dossier_id and e.annee = a.annee
                             and e.valide_le <= now() - interval '1 year'))
   order by i.id
$$;

-- Une conversation dont le dernier message a plus de douze mois.
create function public.conversations_purgeables(p_dossier_id uuid) returns setof uuid
language sql
stable
set search_path = public
as $$
  select c.conversation_id
    from public.agent_conversations c
   where c.dossier_id = p_dossier_id
   group by c.conversation_id
  having max(c.created_at) < now() - interval '12 months'
   order by c.conversation_id
$$;

comment on function public.imports_aux_empreintes_purgeables(uuid) is
  'RGPD5-Q1 : les imports du facturé dont toutes les années sont des exercices validés depuis un an au moins, et qui portent encore des empreintes de lots.';
comment on function public.conversations_purgeables(uuid) is
  'RGPD5-Q2 : les conversations de l''assistant dont le dernier message a plus de douze mois.';

revoke execute on function public.imports_aux_empreintes_purgeables(uuid) from public, anon, authenticated;
revoke execute on function public.conversations_purgeables(uuid) from public, anon, authenticated;

-- ══ 2. Les empreintes des lots (RGPD5-Q1) ══════════
create function public.empreintes_des_lots_purgeables(p_dossier_id uuid) returns integer
  language plpgsql
  stable
  security definer
  set search_path = public
as $$
begin
  if auth.uid() is null or p_dossier_id is null or not public.admin_du_dossier(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  return (select count(*)::integer from public.lots_teletransmission_importes l
           where l.import_id in (select public.imports_aux_empreintes_purgeables(p_dossier_id)));
end
$$;

create function public.purger_empreintes_des_lots(p_dossier_id uuid) returns integer
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_import uuid;
  v_retirees integer := 0;
  v_nombre integer;
begin
  if auth.uid() is null or p_dossier_id is null or not public.admin_du_dossier(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  for v_import in select public.imports_aux_empreintes_purgeables(p_dossier_id) loop
    -- La porte que la garde du facturé ouvre au retrait d'un import, pour cet import seul.
    perform set_config('jd.factures_assurance_maladie', v_import::text, true);
    delete from public.lots_teletransmission_importes l where l.import_id = v_import and l.dossier_id = p_dossier_id;
    get diagnostics v_nombre = row_count;
    v_retirees := v_retirees + v_nombre;
  end loop;
  perform set_config('jd.factures_assurance_maladie', '', true);
  return v_retirees;
end
$$;

comment on function public.empreintes_des_lots_purgeables(uuid) is
  'RGPD5-Q1 : le nombre d''empreintes de lots qu''une purge retirerait maintenant — celles des imports dont toutes les années sont des exercices validés depuis un an au moins. Au cabinet du dossier seul (42501).';
comment on function public.purger_empreintes_des_lots(uuid) is
  'RGPD5-Q1 : retire les empreintes des lots des imports dont toutes les années sont des exercices validés depuis un an au moins, par la porte du retrait d''un import ; l''import et ses totaux restent. Rend le nombre retiré. Au cabinet du dossier seul (42501).';

-- ══ 3. Les conversations de l'assistant (RGPD5-Q2) ══════════
create function public.conversations_de_l_assistant_purgeables(p_dossier_id uuid) returns integer
  language plpgsql
  stable
  security definer
  set search_path = public
as $$
begin
  if auth.uid() is null or p_dossier_id is null or not public.admin_du_dossier(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  return (select count(*)::integer from public.conversations_purgeables(p_dossier_id));
end
$$;

create function public.purger_conversations_de_l_assistant(p_dossier_id uuid)
  returns table (conversations integer, messages integer)
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_conversations integer;
  v_messages integer;
begin
  if auth.uid() is null or p_dossier_id is null or not public.admin_du_dossier(p_dossier_id) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  select count(*)::integer into v_conversations from public.conversations_purgeables(p_dossier_id);
  delete from public.agent_conversations c
   where c.dossier_id = p_dossier_id
     and c.conversation_id in (select public.conversations_purgeables(p_dossier_id));
  get diagnostics v_messages = row_count;
  return query select v_conversations, v_messages;
end
$$;

comment on function public.conversations_de_l_assistant_purgeables(uuid) is
  'RGPD5-Q2 : le nombre de conversations de l''assistant dont le dernier message a plus de douze mois. Au cabinet du dossier seul (42501).';
comment on function public.purger_conversations_de_l_assistant(uuid) is
  'RGPD5-Q2 : retire entières les conversations de l''assistant dont le dernier message a plus de douze mois ; rend le nombre de conversations et de messages retirés. Au cabinet du dossier seul (42501).';

-- ══ 4. Les droits d'exécution ══════════
revoke execute on function public.empreintes_des_lots_purgeables(uuid) from public, anon;
revoke execute on function public.purger_empreintes_des_lots(uuid) from public, anon;
revoke execute on function public.conversations_de_l_assistant_purgeables(uuid) from public, anon;
revoke execute on function public.purger_conversations_de_l_assistant(uuid) from public, anon;
grant execute on function public.empreintes_des_lots_purgeables(uuid) to authenticated;
grant execute on function public.purger_empreintes_des_lots(uuid) to authenticated;
grant execute on function public.conversations_de_l_assistant_purgeables(uuid) to authenticated;
grant execute on function public.purger_conversations_de_l_assistant(uuid) to authenticated;

-- ══ 5. La garde de fin ══════════
-- Relu au catalogue : les quatre fonctions du cabinet aux droits du propriétaire, le chemin fixé, exécutées par authenticated, ni
-- par l'anonyme ni par PUBLIC ; les deux sélections aux droits de l'appelant, qu'aucun rôle de l'API n'exécute.
do $fin$
begin
  if (select count(*) from pg_proc p
       where p.oid in ('public.empreintes_des_lots_purgeables(uuid)'::regprocedure, 'public.purger_empreintes_des_lots(uuid)'::regprocedure,
                       'public.conversations_de_l_assistant_purgeables(uuid)'::regprocedure,
                       'public.purger_conversations_de_l_assistant(uuid)'::regprocedure)
         and p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
         and not has_function_privilege('anon', p.oid, 'execute')
         and has_function_privilege('authenticated', p.oid, 'execute')
         and not exists (select 1 from aclexplode(p.proacl) a where a.grantee = 0)) <> 4 then
    raise exception 'Les quatre fonctions des purges n''ont pas les droits que la migration pose.';
  end if;
  if (select count(*) from pg_proc p
       where p.oid in ('public.imports_aux_empreintes_purgeables(uuid)'::regprocedure, 'public.conversations_purgeables(uuid)'::regprocedure)
         and not p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search_path=%')
         and not has_function_privilege('anon', p.oid, 'execute')
         and not has_function_privilege('authenticated', p.oid, 'execute')) <> 2 then
    raise exception 'Les deux sélections des purges n''ont pas les droits que la migration pose.';
  end if;
end
$fin$;

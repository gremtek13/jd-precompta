-- RETOUR ARRIÈRE DE `exports_vers_un_logiciel` (EXP-Q3 (A), le journal des exports ; conception 57, § 11) — DESTRUCTIF, À
-- ACCORDER PAR LE CABINET, À COLLER dans l'éditeur SQL de Supabase, dans une transaction, avec sa ligne d'historique (le texte
-- retire une table, sa garde et une fonction). La migration : supabase/schema/20261207200000_exports_vers_un_logiciel.sql
-- (préparée le 04/12/2026, en production depuis le 07/12/2026, 298) ; le récit : HISTORIQUE.md, « 04/12/2026 — EXP-Q3 : LE JOURNAL DES EXPORTS
-- (PRÉPARÉE, PAS APPLIQUÉE) ».
--
-- L'ORDRE : D'ABORD l'application, son drapeau baissé (`JOURNAL_DES_EXPORTS_PREVU`, le fichier de la migration sorti de
-- l'export) et remise en ligne — levé, une sauvegarde lirait le journal et l'écran appellerait la fonction —, PUIS ce texte.
--
-- CE QU'IL REND : la base d'avant la migration ; aucune fonction d'hier n'a été remplacée, et aucun export n'en dépend (le
-- fichier part sans le journal ; l'écran dit alors, comme hier, que l'application ne garde pas la trace des périodes).
--
-- CE QU'IL RETIRE — ce qu'il DÉTRUIRAIT : la table `exports_vers_un_logiciel` et ce qu'elle porte (chaque export noté : son
-- dossier, son logiciel, sa période, ses nombres, ses deux empreintes, qui et quand), ses policies (la restrictive
-- `deux_facteurs` comprise, si la double authentification est en base), son index, sa garde et son déclencheur ;
-- `noter_export_vers_un_logiciel`, `garder_exports_vers_un_logiciel`. Il SE REFUSE tant que le journal porte une ligne : le
-- perdre est une décision du cabinet, qui le garderait d'abord (une sauvegarde du dossier, le drapeau encore levé) — sans lui,
-- l'écran ne dirait plus qu'une période a déjà été exportée.
--
-- Ni barre oblique inverse, ni retour chariot. Après lui : la signature d'avant la migration (`signature.sql`), l'essai
-- `exportsVersUnLogiciel.sql` EN ATTENTE, et les trois contrôles de l'export.

-- ══ 0. La garde ══════════
do $garde$
declare
  v_lignes bigint;
begin
  if to_regclass('public.exports_vers_un_logiciel') is null then
    raise exception 'La migration exports_vers_un_logiciel n''est pas en base (ou ce retour est déjà fait) : rien à défaire.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.noter_export_vers_un_logiciel(uuid,text,integer,date,date,boolean,integer,integer,text,text)'))
       is distinct from '583d41f8da43e47e05bc49334ac9a2d6'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure('public.garder_exports_vers_un_logiciel()'))
       is distinct from '1c9ca2c79b0bd93361aa56dc06564407' then
    raise exception 'Les fonctions du journal des exports ne sont plus celles que la migration a posées : relire la base avant ce retour.';
  end if;
  select count(*) into v_lignes from public.exports_vers_un_logiciel;
  if v_lignes > 0 then
    raise exception 'Le journal des exports porte % ligne(s) : ce retour le détruirait. Le cabinet décide d''abord de son sort (une sauvegarde du dossier), puis un retour qui le retire en connaissance de cause.', v_lignes;
  end if;
end
$garde$;

-- ══ 1. La fonction qui note, la table (ses policies, son déclencheur, son index partent avec elle), puis la fonction de sa
-- garde ══════════
drop function public.noter_export_vers_un_logiciel(uuid, text, integer, date, date, boolean, integer, integer, text, text);
drop table public.exports_vers_un_logiciel;
drop function public.garder_exports_vers_un_logiciel();

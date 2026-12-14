-- RETOUR DE `envois_reserves_et_issue_inconnue` (supabase/schema/20261214161347_envois_reserves_et_issue_inconnue.sql, appliquée
-- par l'outil le 14/12/2026, en production depuis, 321 ; MAIL-PLAFOND-Q1 (A), MAIL-ISSUE-Q1 (A)) : le compteur des envois, sa garde
-- et ses deux fonctions retirés, et la colonne `emails_envoyes.issue_inconnue` avec sa contrainte. À COLLER : il retire une table,
-- des fonctions et une colonne (« drop »), que l'outil d'application retient ; dans une transaction, sur l'accord du cabinet, APRÈS
-- que la constante de send-email est rebaissée (`ENVOIS_RESERVES_EN_BASE`, et son jumeau src/lib/envoisReserves.ts) et la fonction
-- redéployée (sinon chaque envoi d'un accès client rendrait 503, et un envoi à l'issue inconnue ne se noterait plus) ; le fichier de
-- la migration quitte alors supabase/schema/. Ce qu'il détruit : le compteur des envois du jour (le plafond se relit au journal, comme avant)
-- et la marque des envois à l'issue inconnue — ces lignes du journal restent, sans identifiant de Resend, lues comme des envois
-- partis. Aucune autre donnée d'un dossier. La migration se réapplique ensuite telle quelle.

do $garde$
begin
  if to_regclass('public.envois_du_jour') is null
     or not exists (select 1 from pg_attribute a where a.attrelid = 'public.emails_envoyes'::regclass
                     and a.attname = 'issue_inconnue' and not a.attisdropped) then
    raise exception 'La migration envois_reserves_et_issue_inconnue n''est pas en base : rien à retirer.';
  end if;
  if exists (select 1 from pg_constraint c where c.confrelid = 'public.envois_du_jour'::regclass) then
    raise exception 'Une clé étrangère d''ailleurs cite le compteur des envois : relire la base avant de le retirer.';
  end if;
  if exists (select 1 from pg_depend d
              join pg_attribute a on a.attrelid = d.refobjid and a.attnum = d.refobjsubid
             where d.refobjid = 'public.emails_envoyes'::regclass and a.attname = 'issue_inconnue'
               and d.classid <> 'pg_constraint'::regclass and d.classid <> 'pg_attrdef'::regclass) then
    raise exception 'Un objet d''ailleurs dépend de la colonne emails_envoyes.issue_inconnue : relire la base avant de la retirer.';
  end if;
end
$garde$;

drop function public.rendre_un_envoi(uuid, date);
drop function public.reserver_un_envoi(uuid, integer);
drop table public.envois_du_jour;
drop function public.garder_envois_du_jour();
alter table public.emails_envoyes drop constraint emails_envoyes_issue_inconnue_sans_resend;
alter table public.emails_envoyes drop column issue_inconnue;

do $fin$
begin
  if to_regclass('public.envois_du_jour') is not null
     or exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
                 and p.proname in ('reserver_un_envoi', 'rendre_un_envoi', 'garder_envois_du_jour'))
     or exists (select 1 from pg_attribute a where a.attrelid = 'public.emails_envoyes'::regclass
                 and a.attname = 'issue_inconnue' and not a.attisdropped) then
    raise exception 'Le retour de envois_reserves_et_issue_inconnue n''a pas tout retiré.';
  end if;
end
$fin$;

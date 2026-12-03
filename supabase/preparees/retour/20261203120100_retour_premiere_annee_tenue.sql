-- RETOUR DE `premiere_annee_tenue` (NEUF3-Q3 (A), supabase/preparees/20261203120000_premiere_annee_tenue.sql).
-- À COLLER par le cabinet dans l'éditeur SQL de Supabase, dans une transaction : il retire une colonne et sa contrainte, ce que
-- l'outil d'application retient. CE QU'IL DÉTRUIT : la colonne `dossiers.premiere_annee_tenue`, et avec elle l'année que le cabinet a dite
-- pour chaque dossier — une décision de sa part qu'aucune relecture ne rendrait (rien ne la déduit des pièces ni du relevé). C'est
-- pourquoi sa garde refuse dès qu'un seul dossier en porte une : l'application pose l'année à chaque dossier qu'elle crée, donc ce
-- retour ne sert qu'avant le premier dossier créé après l'application ; au-delà, retirer ces années est une décision du cabinet, qui
-- se prend à part (et qui commence par les remettre à « non dit »).
-- Il rend la base d'avant. Le module (`PREMIERE_ANNEE_TENUE_PREVUE`, src/lib/premiereAnneeTenue.ts) se baisse AVANT lui : levé,
-- « Nouveau dossier » écrirait une colonne absente, et la base refuserait la création de tout dossier. Puis le fichier de la
-- migration quitte supabase/schema/ ; le socle ne bouge pas (`dossiers` n'en est pas).
--
-- La garde : la colonne et sa borne sont celles de la migration, et aucun dossier ne porte d'année.
do $garde$
declare
  v_portees bigint;
begin
  if (select format_type(a.atttypid, a.atttypmod) || ' ' || a.attnotnull::text || ' ' || a.atthasdef::text
        from pg_catalog.pg_attribute a
       where a.attrelid = 'public.dossiers'::regclass and a.attname = 'premiere_annee_tenue' and not a.attisdropped)
     is distinct from 'integer false false'
     or (select string_agg(pg_get_constraintdef(c.oid), ' ; ') from pg_catalog.pg_constraint c
          where c.conrelid = 'public.dossiers'::regclass and c.conname = 'dossiers_premiere_annee_tenue_bornee')
     is distinct from 'CHECK (((premiere_annee_tenue >= 2000) AND (premiere_annee_tenue <= 2100)))' then
    raise exception 'Retour de NEUF3-Q3 : la colonne premiere_annee_tenue ou sa borne ne sont pas celles de la migration (absentes ou changées) : rien n''est retiré.';
  end if;
  select count(*) into v_portees from public.dossiers where premiere_annee_tenue is not null;
  if v_portees > 0 then
    raise exception 'Retour de NEUF3-Q3 : % dossier(s) portent une première année tenue, que ce retour effacerait sans retour possible : rien n''est retiré.',
      v_portees using errcode = '23514';
  end if;
end
$garde$;

alter table public.dossiers drop constraint dossiers_premiere_annee_tenue_bornee;
alter table public.dossiers drop column premiere_annee_tenue;

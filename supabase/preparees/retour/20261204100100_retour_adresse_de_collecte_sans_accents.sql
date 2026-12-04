-- RETOUR DE `adresse_de_collecte_sans_accents` (CODEMAIL, supabase/preparees/20261204100000_adresse_de_collecte_sans_accents.sql).
-- Il rend le corps d'hier de `generate_code_email`, caractère pour caractère (aux fins de ligne Windows près, que le collage d'origine
-- portait et que l'empreinte écarte, comme signature.sql) : les dossiers créés APRÈS lui retrouvent les codes d'hier, accents
-- remplacés par des tirets. CE QU'IL NE DÉTRUIT PAS : aucun code. Un dossier créé sous la migration garde le code qu'elle lui a
-- donné (`demonstration-…`), et son adresse continue de recevoir : le retour ne touche aucune ligne. Par l'outil (aucune instruction
-- de retrait ni de vidage, aucune barre oblique inverse). Puis le fichier de la migration quitte supabase/schema/, et l'instruction
-- du socle se re-rend depuis la base.
--
-- La garde : le corps en place est celui de la migration, ses attributs et son déclencheur intacts.
do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.generate_code_email()')) is distinct from '047e953c4a32828c8654cc688b2f46eb' then
    raise exception 'Retour de CODEMAIL : generate_code_email n''est pas celle que la migration a posée (absente, changée, ou déjà rendue) : rien n''est changé.';
  end if;
  if (select p.prosecdef::text || ' ' || p.provolatile::text || ' ' || coalesce(array_to_string(p.proconfig, ';'), '-')
        from pg_catalog.pg_proc p where p.oid = to_regprocedure('public.generate_code_email()'))
     is distinct from 'false v search_path=public, pg_temp' then
    raise exception 'Retour de CODEMAIL : les attributs de generate_code_email ont changé : rien n''est changé.';
  end if;
end
$garde$;

CREATE OR REPLACE FUNCTION public.generate_code_email()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
begin
  if new.code_email is null then
    new.code_email := lower(regexp_replace(coalesce(new.nom, 'dossier'), '[^a-zA-Z0-9]+', '-', 'g')) || '-' || substr(new.id::text, 1, 6);
  end if;
  return new;
end;
$function$;

do $fin$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.generate_code_email()')) is distinct from '990ac43ef6ed06d4516fcb67eecc512d' then
    raise exception 'Retour de CODEMAIL : le corps rendu n''est pas celui d''hier.';
  end if;
end
$fin$;

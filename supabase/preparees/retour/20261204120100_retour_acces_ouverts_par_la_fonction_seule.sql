-- RETOUR DE `acces_ouverts_par_la_fonction_seule` (supabase/preparees/20261204120000) : la policy d'insertion d'un accès
-- rendue telle qu'hier — à tout compte qui suit le dossier, `to public`. Rien n'est effacé : aucune ligne, aucun accès.
-- Sa garde refuse de jouer si la policy n'est pas celle que la migration a posée.

do $garde$
declare
  v_controle text;
  v_roles text;
begin
  select pg_get_expr(p.polwithcheck, p.polrelid), p.polroles::regrole[]::text into v_controle, v_roles
    from pg_policy p
   where p.polrelid = 'public.memberships'::regclass and p.polname = 'memberships_write' and p.polcmd = 'a';
  if v_controle is distinct from 'is_super_admin()' or v_roles is distinct from '{authenticated}' then
    raise exception 'La policy memberships_write n''est pas celle que pose acces_ouverts_par_la_fonction_seule : rien n''est rendu.';
  end if;
end
$garde$;

alter policy memberships_write on public.memberships to public with check (admin_du_dossier(dossier_id));

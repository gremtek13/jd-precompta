-- RETOUR DE `purges_de_minimisation` (RGPD5-Q1 et RGPD5-Q2 ; supabase/schema/20261129160000_purges_de_minimisation.sql, en
-- production depuis le 29/11/2026, 270, collée). À
-- jouer seulement si la migration doit être défaite, APRÈS avoir baissé `PURGES_DE_MINIMISATION_PREVUES`. Il retire les six
-- fonctions et rien d'autre : aucune ligne ne part. CE QU'IL NE REND PAS : ce qu'une purge a déjà retiré (des empreintes de lots,
-- des conversations) ne revient pas — la sauvegarde quotidienne de la base seule le porte. Il retire des fonctions : À COLLER.
-- Ni barre oblique inverse, ni retour chariot.
do $garde$
begin
  if to_regprocedure('public.purger_empreintes_des_lots(uuid)') is null then
    raise exception 'La migration purges_de_minimisation n''est pas en base : rien à défaire.';
  end if;
end
$garde$;

drop function public.purger_conversations_de_l_assistant(uuid);
drop function public.conversations_de_l_assistant_purgeables(uuid);
drop function public.purger_empreintes_des_lots(uuid);
drop function public.empreintes_des_lots_purgeables(uuid);
drop function public.conversations_purgeables(uuid);
drop function public.imports_aux_empreintes_purgeables(uuid);

do $fin$
begin
  if exists (select 1 from pg_proc p where p.pronamespace = 'public'::regnamespace
              and p.proname in ('purger_conversations_de_l_assistant', 'conversations_de_l_assistant_purgeables',
                                'purger_empreintes_des_lots', 'empreintes_des_lots_purgeables', 'conversations_purgeables',
                                'imports_aux_empreintes_purgeables')) then
    raise exception 'Le retour de purges_de_minimisation n''a pas tout défait.';
  end if;
end
$fin$;

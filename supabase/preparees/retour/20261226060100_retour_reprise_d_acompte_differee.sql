-- LE RETOUR DE LA PRÉPARÉE n° 119, `reprise_d_acompte_differee` (supabase/schema/20261228102733_reprise_d_acompte_differee.sql, en production depuis le 28/12/2026, 339).
-- Par l'outil. Il rend `facture_lignes_reprise_facture_id_fkey` non différable : la suppression d'un dossier qui porte un acompte et la
-- finale qui le reprend se refuse de nouveau (23503), selon l'ordre des déclencheurs. Il ne rend rien d'autre, et ne retire aucune ligne.
do $garde$
begin
  if not exists (select 1 from pg_constraint c where c.conname = 'facture_lignes_reprise_facture_id_fkey'
                   and c.conrelid = 'public.facture_lignes'::regclass and c.condeferrable and c.condeferred) then
    raise exception 'Le retour de reprise_d_acompte_differee ne se joue pas : la clé n''est pas celle que la 119 a posée.';
  end if;
end
$garde$;

alter table public.facture_lignes
  alter constraint facture_lignes_reprise_facture_id_fkey not deferrable initially immediate;

comment on constraint facture_lignes_reprise_facture_id_fkey on public.facture_lignes is null;

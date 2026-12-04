-- LE RETOUR DE `cases_scm_et_etablissement` (supabase/preparees/20261204235500_cases_scm_et_etablissement.sql) : la liste
-- fermée des codes de `saisies_2035` redevient celle du 07/11/2026, et le commentaire de la table aussi, au caractère près.
--
-- IL NE RETIRE AUCUNE LIGNE. Une saisie de CD, CG, BE ou CM (même vidée à zéro : l'écran ne retire jamais une ligne, il la
-- met à zéro) violerait la contrainte d'hier : le retour se refuse alors, et le dit. Retirer ces lignes serait une
-- suppression, que le cabinet décide et colle lui-même ; celles d'un exercice validé ne se retirent plus du tout (la garde
-- du gel, 23514), et le retour devient impossible dès qu'un exercice qui en porte est validé. Le verrou d'abord : rien ne
-- s'écrit entre le constat et la contrainte.

lock table public.saisies_2035 in access exclusive mode;

do $garde$
declare
  v_def text;
  v_n bigint;
begin
  select pg_get_constraintdef(c.oid) into v_def from pg_constraint c
    where c.conrelid = 'public.saisies_2035'::regclass and c.conname = 'saisies_2035_code';
  if v_def is distinct from 'CHECK ((code = ANY (ARRAY[''CC''::text, ''CD''::text, ''CG''::text, ''BE''::text, ''CL''::text, ''CS''::text, ''CT''::text, ''AW''::text, ''CO''::text, ''CU''::text, ''CQ''::text, ''DF''::text, ''DG''::text, ''CI''::text, ''CJ''::text, ''AX''::text, ''DH''::text, ''CM''::text, ''DE''::text, ''DB''::text])))' then
    raise exception 'Retour de cases_scm_et_etablissement : la contrainte saisies_2035_code n''est pas celle que la migration a posée : rien à défaire, ou la relire contre la base.';
  end if;
  select count(*) into v_n from public.saisies_2035 where code in ('CD', 'CG', 'BE', 'CM');
  if v_n > 0 then
    raise exception 'Retour de cases_scm_et_etablissement : % saisie(s) de CD, CG, BE ou CM existent ; la contrainte d''hier les refuserait. Les retirer est une suppression que le cabinet décide, avant ce retour.', v_n;
  end if;
end
$garde$;

alter table public.saisies_2035
  drop constraint saisies_2035_code,
  add constraint saisies_2035_code check (code in (
    'CC', 'CL', 'CS', 'CT', 'AW', 'CO', 'CU', 'CQ', 'DF', 'DG', 'CI', 'CJ', 'AX', 'DH', 'DE', 'DB'));

comment on table public.saisies_2035 is
  'Les cases de la 2035 que la comptabilité ne donne pas, saisies par le cabinet (2035S3 à S5) : CC, CL et ses douze « dont », DE, et le reste de DB. Une ligne par dossier, exercice et case ; le client n''y lit rien.';

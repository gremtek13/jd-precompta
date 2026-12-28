-- RETOUR DE 20261228190650_empreinte_du_fichier_d_un_releve (BANQUENEUF4-Q1 (A), la n° 191, en production depuis le 28/12/2026, 341 :
-- supabase/schema/20261228190650_empreinte_du_fichier_d_un_releve.sql) — À COLLER, et seulement sur
-- l'accord du cabinet : il DÉTRUIT la colonne `controles_releves_bancaires.empreinte_du_fichier`, sa contrainte, son commentaire, et
-- les empreintes que les imports y ont posées depuis la migration. Ce qu'il rend : la base d'avant, où le contrôle d'un relevé ne garde
-- que le nom de son fichier, et où la piste d'audit du solde d'ouverture d'un compte ajouté dit « empreinte de son fichier non gardée
-- par la base ». Rien d'autre ne se perd : les contrôles, leurs mouvements et leurs soldes restent. Relever d'abord les empreintes (un
-- SELECT sur la colonne) si le cabinet veut les garder hors de la base. Baisser d'abord `EMPREINTE_DU_RELEVE_PREVUE`
-- (src/lib/empreinteDuReleve.ts) : l'import ne la nomme plus, la piste ne la lit plus.

do $garde$
begin
  perform set_config('lock_timeout', '3s', true);
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                   and a.attname = 'empreinte_du_fichier' and not a.attisdropped) then
    raise exception 'retour_empreinte_du_fichier_d_un_releve : la migration empreinte_du_fichier_d_un_releve n''est pas en base.';
  end if;
  if (select pg_get_constraintdef(c.oid) from pg_constraint c
       where c.conrelid = 'public.controles_releves_bancaires'::regclass and c.conname = 'controles_releves_bancaires_empreinte_du_fichier')
     is distinct from 'CHECK ((empreinte_du_fichier ~ ''^[0-9a-f]{64}$''::text))' then
    raise exception 'retour_empreinte_du_fichier_d_un_releve : la colonne en base n''est plus celle que la migration a posée : relire le retour contre la base.';
  end if;
  -- Une vue, une fonction en SQL pur ou une policy qui nommerait la colonne la retiendrait : le retour se refuse alors plutôt que
  -- d'emporter l'objet qui la lit (aucune cascade).
  if exists (select 1 from pg_depend d
              where d.refobjid = 'public.controles_releves_bancaires'::regclass
                and d.refobjsubid = (select a.attnum from pg_attribute a where a.attrelid = 'public.controles_releves_bancaires'::regclass
                                       and a.attname = 'empreinte_du_fichier')
                and d.classid <> 'pg_constraint'::regclass) then
    raise exception 'retour_empreinte_du_fichier_d_un_releve : un objet de la base lit la colonne : relire le retour contre la base.';
  end if;
end
$garde$;

alter table public.controles_releves_bancaires drop column empreinte_du_fichier;

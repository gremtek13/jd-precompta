-- RETOUR DE 20261224200000_solde_d_ouverture_d_un_compte_ajoute (BANQUE-NEUF-Q1 (A), la n° 69, préparée sous 20261222100000, en production depuis le 29/12/2026, 349, collée) — À COLLER, et seulement
-- sur l'accord du cabinet : il DÉTRUIT la colonne `ecritures_brouillon.compte_bancaire_ajoute_id` (son index, sa clé étrangère, sa
-- contrainte « sans autre source » et ses paires avec les autres sources du brouillon), les trois déclencheurs de sa garde et ses
-- trois fonctions. Ce qu'il rend : la base d'avant, où le solde d'ouverture d'un compte bancaire ajouté ne s'écrit pas. Il se
-- refuse tant qu'une ligne du brouillon porte cette source : les relever (un SELECT), les retirer par la fonction (une composition
-- vide), puis le coller ; une ligne validée ne se retire pas : ce retour ne se joue alors pas. Baisser d'abord
-- `SOLDE_D_OUVERTURE_PREVU` (src/lib/soldeDOuvertureDUnCompteAjoute.ts).

do $garde$
declare
  v_f text;
begin
  if not exists (select 1 from pg_attribute a where a.attrelid = 'public.ecritures_brouillon'::regclass
                  and a.attname = 'compte_bancaire_ajoute_id' and not a.attisdropped) then
    raise exception 'retour_solde_d_ouverture_d_un_compte_ajoute : la migration solde_d_ouverture_d_un_compte_ajoute n''est pas en base.';
  end if;
  -- Les fonctions que la migration a posées, à l'empreinte de leur corps : un corps changé depuis se relit avant de le retirer.
  select string_agg(f.nom, ', ') into v_f from (values
    ('public.ecrire_solde_d_ouverture(uuid, uuid, jsonb)', '8655be9568e37469cfc9f581d435a9f6'),
    ('public.garder_ecriture_solde_d_ouverture()', '3d64f8d20aaa45c274a0186f2d8be7f8'),
    ('public.solde_d_ouverture_attendu(uuid, uuid)', 'fccbb795a029125d002993e9f4d42e92')
  ) as f(nom, empreinte)
  where (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p where p.oid = to_regprocedure(f.nom)) is distinct from f.empreinte;
  if v_f is not null then
    raise exception 'retour_solde_d_ouverture_d_un_compte_ajoute : une fonction en base n''est plus celle que la migration a posée (%) : relire le retour contre la base.', v_f;
  end if;
  if exists (select 1 from public.ecritures_brouillon e where e.compte_bancaire_ajoute_id is not null) then
    raise exception 'retour_solde_d_ouverture_d_un_compte_ajoute : des soldes d''ouverture de comptes ajoutés sont au brouillon ; les relever et les retirer d''abord.';
  end if;
end
$garde$;

drop trigger ecritures_brouillon_solde_d_ouverture on public.ecritures_brouillon;
drop trigger ecritures_brouillon_solde_d_ouverture_modification on public.ecritures_brouillon;
drop trigger ecritures_brouillon_solde_d_ouverture_retrait on public.ecritures_brouillon;
drop function public.garder_ecriture_solde_d_ouverture();
drop function public.ecrire_solde_d_ouverture(uuid, uuid, jsonb);
drop function public.solde_d_ouverture_attendu(uuid, uuid);
-- Les contraintes de ses paires avec les sources sœurs (EL2, MCB5g et la sortie en clair ; INV2, LIA2, AFF2 si l'une d'elles est
-- en base, quel que soit l'ordre des collages) et sa source seule : la colonne retirée les emporterait avec son index et sa clé
-- étrangère, le retour les nomme (le patron du retour de la 30).
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_libre_hors_du_solde_d_ouverture;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_ouverture_hors_du_solde_d_ouverture;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_sortie_hors_du_solde_d_ouverture;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_inventaire_hors_du_solde_d_ouverture;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_stock_hors_du_solde_d_ouverture;
alter table public.ecritures_brouillon drop constraint if exists ecritures_brouillon_affectation_hors_du_solde_d_ouverture;
alter table public.ecritures_brouillon drop constraint ecritures_brouillon_solde_d_ouverture_sans_autre_source;
alter table public.ecritures_brouillon drop column compte_bancaire_ajoute_id;

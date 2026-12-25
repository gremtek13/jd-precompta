-- LE RETOUR DE LA MIGRATION n° 76, `banque_propre_des_pieces` (préparée sous `20261225120000` ; en production depuis le 25/12/2026,
-- par l'outil, 336 : supabase/schema/20261225111243_banque_propre_des_pieces.sql ; le retour de la 75, 337, se joue avant lui). PAR
-- L'OUTIL : aucune instruction de retrait ni de vidage, aucune barre oblique inverse. Il rend `garder_comptes_des_pieces` telle que
-- PC4 (`regler_le_plan_du_dossier`, 254) l'a posée (md5 f6915d0b…) : une ligne de pièce au 512 propre du compte de son mouvement se
-- refuse de nouveau (23514), et une pièce payée par un second compte au 512 propre ne s'écrit plus. Il ne se joue que sur le corps
-- que la 76 a posé : une migration plus récente qui l'aurait remplacé se retire avant.
-- CE QU'IL LAISSE (relecture adverse du 25/12/2026) : les lignes que la 76 a laissé écrire au 512 propre restent en base, mais la
-- garde rendue les refuse de nouveau à toute insertion, sans exemption — la restauration d'une sauvegarde qui en porte s'arrête au
-- lot du brouillon (23514, le dossier créé : la restauration interrompue, RESTAU-Q2), et « Régénérer » une telle pièce retire ses
-- lignes puis se voit refuser la nouvelle écriture. Les compter avant de le jouer — zéro, il ne laisse rien derrière lui :
--   select count(*) from public.ecritures_brouillon e join public.lignes_bancaires l on l.id = e.ligne_bancaire_id
--    where e.piece_id is not null and e.compte = public.compte_de_banque_du_mouvement(l.id)
--      and e.compte is distinct from public.compte_du_role(e.dossier_id, 'banque');

do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.garder_comptes_des_pieces()'))
     is distinct from '118b73c0a858c7a235328f3f275f0f61' then
    raise exception 'Le retour de banque_propre_des_pieces ne se joue pas : garder_comptes_des_pieces n''est pas celle que la 76 a posée (absente, d''avant elle, ou remplacée depuis).';
  end if;
end
$garde$;

-- ══ garder_comptes_des_pieces, rendue telle que PC4 l'a posée ══════════
create or replace function public.garder_comptes_des_pieces() returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_compte text;
begin
  select r.role into v_role
    from public.roles_comptables r cross join unnest(r.racines) as u(racine)
   where r.role in ('banque', 'caisse', 'tva_deductible', 'tva_immobilisations', 'tva_collectee', 'fournisseurs',
                    'fournisseurs_immobilisations', 'clients', 'exploitant', 'associe', 'autres_debiteurs_crediteurs')
     and left(new.compte, length(u.racine)) = u.racine
   order by r.ordre limit 1;
  if not found then
    return new;
  end if;
  perform pg_advisory_xact_lock_shared(public.cle_validation(new.dossier_id));
  v_compte := public.compte_du_role(new.dossier_id, v_role);
  if new.compte = v_compte then
    return new;
  end if;
  if exists (select 1 from public.pieces p join public.categories c on c.id = p.categorie_id
              where p.id = new.piece_id and c.compte_comptable = new.compte) then
    return new;
  end if;
  raise exception 'Une ligne de pièce au compte « % » : sous cette racine, le plan de ce dossier tient le rôle « % » au compte « % ».',
    new.compte, v_role, v_compte using errcode = '23514';
end
$$;
revoke execute on function public.garder_comptes_des_pieces() from public, anon, authenticated;

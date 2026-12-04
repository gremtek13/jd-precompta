-- RETOUR DE `refus_libere_le_justificatif` (supabase/schema/20261204203955, 295, NDFREF-Q1 (A)) : les corps d'hier de
-- `garder_note_de_frais` et de `refuser_note_de_frais`, et leurs commentaires, tels que `notes_de_frais` (288) les a posés.
-- Rien n'est effacé : aucune ligne, aucune table. Les notes refusées dont le justificatif a été libéré le restent (la garde
-- d'hier n'exige rien d'une note refusée sans pièce) ; le refus suivant, lui, garde de nouveau sa pièce.
-- Sa garde refuse de jouer si les deux corps ne sont pas ceux que la migration a posés.

do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.garder_note_de_frais()')) is distinct from '3964d0f0ddb39a1984deacf836804e83'
     or (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.refuser_note_de_frais(uuid, integer, text)')) is distinct from '7e9c2dc30dfe52035b3fd33f6252965a' then
    raise exception 'Les fonctions des notes de frais ne sont pas celles que pose refus_libere_le_justificatif : rien n''est rendu.';
  end if;
end
$garde$;

create or replace function public.garder_note_de_frais() returns trigger
language plpgsql
set search_path = public
as $$
declare
  v_passage text[];
begin
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.dossiers d where d.id = old.dossier_id) then
      return old;
    end if;
    raise exception 'Une note de frais ne part qu''avec son dossier : un brouillon se retire, une note soumise reste.'
      using errcode = '23514';
  end if;
  if tg_op = 'INSERT' then
    if coalesce(current_setting('jd.notes_de_frais', true), '') <> new.id::text and not public.is_super_admin() then
      raise exception 'Une note de frais ne s''écrit que par ses fonctions.' using errcode = '42501';
    end if;
  else
    if coalesce(current_setting('jd.notes_de_frais', true), '') <> old.id::text then
      raise exception 'Une note de frais ne s''écrit que par ses fonctions.' using errcode = '42501';
    end if;
    if new.id <> old.id or new.dossier_id <> old.dossier_id or new.auteur <> old.auteur or new.cree_le <> old.cree_le then
      raise exception 'L''auteur, le dossier et la création d''une note de frais ne changent pas.' using errcode = '23514';
    end if;
    if not ((old.etat = 'brouillon' and new.etat in ('brouillon', 'soumise', 'retiree'))
            or (old.etat = 'soumise' and new.etat in ('approuvee', 'refusee'))
            or (old.etat = 'approuvee' and new.etat = 'remboursee')) then
      raise exception 'Une note de frais passe d''un brouillon à soumise ou retirée, de soumise à approuvée ou refusée, d''approuvée à remboursée : rien d''autre.'
        using errcode = '23514';
    end if;
    -- Une note soumise ne se réécrit pas : seul son passage suivant s'y ajoute.
    if old.etat <> 'brouillon' then
      v_passage := case new.etat
                     when 'approuvee' then array['approuvee_par', 'approuvee_le']
                     when 'refusee' then array['refusee_par', 'refusee_le', 'motif_refus']
                     else array['remboursee_par', 'remboursee_le', 'date_remboursement', 'moyen_remboursement'] end;
      if (to_jsonb(new) - array['etat', 'version', 'modifiee_le'] - v_passage)
         <> (to_jsonb(old) - array['etat', 'version', 'modifiee_le'] - v_passage) then
        raise exception 'Une note de frais soumise ne se réécrit pas : seul son passage suivant s''y ajoute.' using errcode = '23514';
      end if;
    end if;
  end if;
  if new.piece_id is not null
     and not exists (select 1 from public.pieces p where p.id = new.piece_id and p.dossier_id = new.dossier_id) then
    raise exception 'Une note de frais cite un justificatif de son dossier.' using errcode = '23514';
  end if;
  return new;
end
$$;

comment on function public.garder_note_de_frais() is
  'La garde de notes_de_frais (étape B7) : une ligne ne s''écrit que par ses fonctions (jd.notes_de_frais) ou par la restauration du super-administrateur (42501) ; l''auteur, le dossier et la création ne changent pas, les passages suivent leur liste, une note soumise ne se réécrit pas, le justificatif est de son dossier, une ligne ne part qu''avec son dossier (23514).';

create or replace function public.refuser_note_de_frais(p_note_id uuid, p_version_lue integer, p_motif text) returns public.notes_de_frais
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_note public.notes_de_frais;
begin
  select n.* into v_note from public.notes_de_frais n where n.id = p_note_id;
  if v_note.id is null
     or not (public.admin_du_dossier(v_note.dossier_id)
             or (public.client_du_dossier(v_note.dossier_id, 'achats')
                 and (v_note.etat not in ('brouillon', 'retiree') or v_note.auteur = auth.uid()))) then
    raise exception 'Accès refusé à cette note de frais.' using errcode = '42501';
  end if;
  select n.* into v_note from public.notes_de_frais n where n.id = p_note_id for update;
  if v_note.etat <> 'soumise' then
    raise exception 'Seule une note soumise s''approuve ou se refuse.' using errcode = '22023';
  end if;
  if v_note.version is distinct from p_version_lue then
    raise exception 'Cette note de frais a changé depuis sa lecture : la relire avant de l''écrire.' using errcode = '22023';
  end if;
  if p_motif is null or btrim(p_motif) = '' or length(p_motif) > 200 or p_motif ~ '[[:cntrl:]]' then
    raise exception 'Le motif du refus tient sur une ligne, d''un à deux cents caractères.' using errcode = '22023';
  end if;
  perform set_config('jd.notes_de_frais', v_note.id::text, true);
  update public.notes_de_frais set etat = 'refusee', refusee_par = auth.uid(), refusee_le = now(), motif_refus = p_motif,
         version = version + 1, modifiee_le = now()
   where id = v_note.id
  returning * into v_note;
  perform set_config('jd.notes_de_frais', '', true);
  return v_note;
end;
$$;

comment on function public.refuser_note_de_frais(uuid, integer, text) is
  'Refuse une note de frais soumise, à la version lue, sous un motif d''une ligne que son auteur lit (étape B7) : l''accès « Achats » du dossier ou le cabinet du dossier ; signée et datée. Rend la note.';

comment on column public.notes_de_frais.piece_id is
  'Le justificatif : une pièce que l''auteur a déposée dans le dossier par le chemin d''aujourd''hui, encore à valider à l''enregistrement et à la soumission, qu''une seule note cite ; aucun pour des kilomètres. Libéré au retrait du brouillon.';

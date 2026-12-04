-- NDFREF — LE REFUS D'UNE NOTE DE FRAIS LIBÈRE SON JUSTIFICATIF. PRÉPARÉE le 04/12/2026, PAS APPLIQUÉE : elle attend la réponse
-- du cabinet à NDFREF-migration (page « Arbitrages du cabinet »). La décision : NDFREF-Q1 (A), « Le refus libère le justificatif »
-- (question posée par la relecture adverse des cinq migrations du 03/12/2026). Le récit : HISTORIQUE.md, « 04/12/2026 — NDFREF-Q1
-- (A) : LE REFUS D'UNE NOTE DE FRAIS LIBÈRE SON JUSTIFICATIF (PRÉPARÉE, PAS APPLIQUÉE) » ; l'essai :
-- supabase/essais/refusLibereLeJustificatif.sql (EN ATTENTE sans elle) ; le retour :
-- supabase/preparees/retour/20261204130100_retour_refus_libere_le_justificatif.sql.
--
-- LE CAS. Une note de frais (B7, `notes_de_frais`, en production depuis le 03/12/2026) cite son justificatif, une pièce que son
-- auteur a déposée (`piece_id`) ; tant qu'une note la cite, la garde `garder_piece_d_une_note_de_frais` refuse que la pièce se
-- supprime ou change de dossier. Retirer un brouillon la libère (`retirer_note_de_frais` pose `piece_id = null`) ; refuser une
-- note soumise ne la libérait pas : la pièce restait liée à une note qui ne comptera jamais, insupprimable jusqu'à la suppression
-- du dossier, même déposée par erreur et portant les données d'un patient.
--
-- CE QU'ELLE CHANGE :
--   1. `refuser_note_de_frais` pose aussi `piece_id = null` dans le même geste : le motif, l'auteur et la date du refus restent,
--      la pièce reste au dossier, encore « à valider », et redevient supprimable — ou le justificatif d'une autre note
--      (`enregistrer_note_de_frais` l'accepte : déposée par l'auteur, à valider, qu'aucune note ne cite). Ses contrôles, leur
--      ordre et leurs mots sont ceux d'hier ;
--   2. `garder_note_de_frais` — le passage de soumise à refusée peut changer `piece_id`, et, À LA MISE À JOUR, une note refusée ne
--      garde jamais de justificatif (23514, « Le refus d'une note de frais libère son justificatif. ») ; une note refusée ne change
--      plus que pour libérer le sien (refusée → refusée, `piece_id` vidé, rien d'autre que la version et `modifiee_le`). Le reste
--      de la garde à l'identique, ses mots compris (supabase/essais/notesDeFrais.sql les lit) ;
--   3. les notes déjà refusées qui citent une pièce sont libérées, une à une, sous le réglage de la fonction, la version portée d'un
--      pas (en production le 04/12/2026 : aucune note de frais, lu par une requête en lecture ; la boucle ne fait rien) ;
--   4. les commentaires de la colonne `piece_id` et des deux fonctions.
--
-- CE QU'ELLE NE CHANGE PAS : aucune table, colonne, contrainte, policy ni droit ; les cinq autres fonctions des notes ; la garde
-- des pièces. Pas de contrainte CHECK « refusée sans justificatif » : la restauration d'une sauvegarde d'avant (une note refusée
-- qui cite sa pièce, réinsérée par le super-administrateur) la violerait et s'arrêterait ; la garde ne juge donc le justificatif
-- d'une note refusée qu'à la MISE À JOUR, et une telle note restaurée garde sa pièce comme hier.
--
-- L'EXPORT, LE JOUR DE L'APPLICATION : le fichier entre dans supabase/schema/ sous la version de sa ligne d'historique, texte
-- inchangé ; puis les trois contrôles de supabase/schema/README.md (dérive, socle, inventaire : deux corps changent, aucun objet).
--
-- COMMENT ELLE S'APPLIQUE : aucune instruction de retrait ni de vidage ; le mot « DELETE » n'y est que la branche de la garde
-- d'hier (`tg_op = 'DELETE'`), que le détecteur d'`apply_migration` accepte (B7 l'a portée par l'outil, 288) ; aucune barre
-- oblique inverse, aucune table créée — PAR L'OUTIL. Indépendante des autres migrations préparées : aucune ne touche ces deux
-- fonctions.

-- ══ 0. La garde de tête : les deux corps remplacés sont ceux de la production, ou rien ═════════════════════════════════════════
-- Les corps de `notes_de_frais` (288), lus en production le 04/12/2026 : fe8acf73… (la garde) et 591b0a09… (le refus). Un autre
-- corps — une autre migration passée avant elle, ou celle-ci déjà appliquée — : elle se refuse.
do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.garder_note_de_frais()')) is distinct from 'fe8acf734b0e7afbfb0788871759bd3b' then
    raise exception 'NDFREF : garder_note_de_frais n''est plus celle que cette migration remplace (absente, changée, ou déjà remplacée) : rien n''est changé.';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_catalog.pg_proc p
       where p.oid = to_regprocedure('public.refuser_note_de_frais(uuid, integer, text)')) is distinct from '591b0a09123f942fd9ecc20cf9840b64' then
    raise exception 'NDFREF : refuser_note_de_frais n''est plus celle que cette migration remplace (absente, changée, ou déjà remplacée) : rien n''est changé.';
  end if;
  if (select string_agg(t.tgname || ' ' || t.tgenabled::text, ' ; ' order by t.tgname) from pg_catalog.pg_trigger t
       where t.tgfoid = to_regprocedure('public.garder_note_de_frais()') and not t.tgisinternal)
     is distinct from 'notes_de_frais_garde O' then
    raise exception 'NDFREF : le déclencheur notes_de_frais_garde n''est plus celui que cette migration suppose : rien n''est changé.';
  end if;
end
$garde$;

-- ══ 1. La garde de la table ════════════════════════════════════════════════════════════════════════════════════════════════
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
    -- NDFREF-Q1 (A) : une note refusée ne change plus que pour libérer son justificatif.
    if not ((old.etat = 'brouillon' and new.etat in ('brouillon', 'soumise', 'retiree'))
            or (old.etat = 'soumise' and new.etat in ('approuvee', 'refusee'))
            or (old.etat = 'approuvee' and new.etat = 'remboursee')
            or (old.etat = 'refusee' and new.etat = 'refusee' and old.piece_id is not null and new.piece_id is null)) then
      raise exception 'Une note de frais passe d''un brouillon à soumise ou retirée, de soumise à approuvée ou refusée, d''approuvée à remboursée : rien d''autre.'
        using errcode = '23514';
    end if;
    -- Une note soumise ne se réécrit pas : seul son passage suivant s'y ajoute. Le refus libère le justificatif (NDFREF-Q1 (A)).
    if old.etat <> 'brouillon' then
      v_passage := case
                     when old.etat = 'refusee' then array['piece_id']
                     when new.etat = 'approuvee' then array['approuvee_par', 'approuvee_le']
                     when new.etat = 'refusee' then array['refusee_par', 'refusee_le', 'motif_refus', 'piece_id']
                     else array['remboursee_par', 'remboursee_le', 'date_remboursement', 'moyen_remboursement'] end;
      if (to_jsonb(new) - array['etat', 'version', 'modifiee_le'] - v_passage)
         <> (to_jsonb(old) - array['etat', 'version', 'modifiee_le'] - v_passage) then
        raise exception 'Une note de frais soumise ne se réécrit pas : seul son passage suivant s''y ajoute.' using errcode = '23514';
      end if;
    end if;
    if new.etat = 'refusee' and new.piece_id is not null then
      raise exception 'Le refus d''une note de frais libère son justificatif.' using errcode = '23514';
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
  'La garde de notes_de_frais (étape B7 ; NDFREF-Q1 (A)) : une ligne ne s''écrit que par ses fonctions (jd.notes_de_frais) ou par la restauration du super-administrateur (42501) ; l''auteur, le dossier et la création ne changent pas, les passages suivent leur liste, une note soumise ne se réécrit pas, le refus libère le justificatif et une note refusée ne change plus que pour libérer le sien, le justificatif est de son dossier, une ligne ne part qu''avec son dossier (23514).';

-- ══ 2. Le refus libère le justificatif ═════════════════════════════════════════════════════════════════════════════════════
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
  -- NDFREF-Q1 (A) : le justificatif est libéré ; la pièce reste au dossier, supprimable, ou le justificatif d'une autre note.
  perform set_config('jd.notes_de_frais', v_note.id::text, true);
  update public.notes_de_frais set etat = 'refusee', refusee_par = auth.uid(), refusee_le = now(), motif_refus = p_motif,
         piece_id = null, version = version + 1, modifiee_le = now()
   where id = v_note.id
  returning * into v_note;
  perform set_config('jd.notes_de_frais', '', true);
  return v_note;
end;
$$;

comment on function public.refuser_note_de_frais(uuid, integer, text) is
  'Refuse une note de frais soumise, à la version lue, sous un motif d''une ligne que son auteur lit (étape B7) : l''accès « Achats » du dossier ou le cabinet du dossier ; signée et datée ; son justificatif est libéré, la pièce restant au dossier (NDFREF-Q1 (A)). Rend la note.';

comment on column public.notes_de_frais.piece_id is
  'Le justificatif : une pièce que l''auteur a déposée dans le dossier par le chemin d''aujourd''hui, encore à valider à l''enregistrement et à la soumission, qu''une seule note cite ; aucun pour des kilomètres. Libéré au retrait du brouillon et au refus de la note (NDFREF-Q1 (A)).';

-- ══ 3. Les notes déjà refusées libèrent leur justificatif ══════════════════════════════════════════════════════════════════
-- Une à une, sous le réglage que la garde exige, comme leurs fonctions ; la version d'un pas. Aucune en production le 04/12/2026.
do $liberation$
declare
  v_id uuid;
begin
  for v_id in select n.id from public.notes_de_frais n where n.etat = 'refusee' and n.piece_id is not null order by n.id loop
    perform set_config('jd.notes_de_frais', v_id::text, true);
    update public.notes_de_frais set piece_id = null, version = version + 1, modifiee_le = now() where id = v_id;
  end loop;
  perform set_config('jd.notes_de_frais', '', true);
end
$liberation$;

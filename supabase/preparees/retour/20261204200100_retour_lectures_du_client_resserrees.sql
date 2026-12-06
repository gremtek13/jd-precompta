-- RETOUR DE `lectures_du_client_resserrees` (B6c, 297, rangée dans supabase/schema/) : les vingt et une policies, les quatre
-- fonctions et les commentaires d'hier, au mot près (le texte que le catalogue rendait avant elle, tout qualifié), puis les
-- deux fonctions neuves retirées, `fichier_neuf_de_l_appelant` (que ne lisent plus les dépôts d'hier) et
-- `fichier_de_ses_depots` (une fois la lecture du seau rendue). Un ÉLARGISSEMENT : tout accès client relit le dossier entier,
-- case ou non, et dépose de nouveau une ligne sans rien juger de son fichier — À ACCORDER PAR LE CABINET ; le texte retire
-- deux fonctions, le cabinet le COLLE, dans une transaction, avec sa ligne d'historique. Rien n'est effacé d'autre : aucune ligne, aucune colonne, aucune table. À jouer
-- AVANT le retour de B6a (supabase/preparees/retour/20261204164100), qui retire la case et `lit_le_dossier` qu'elle lit.
-- Sa garde refuse de jouer si une policy ou une fonction n'est pas celle que la migration a posée.

do $garde$
declare
  v_attendue record;
  v_empreinte text;
  v_chemin text := current_setting('search_path');
begin
  if to_regprocedure('public.fichier_de_ses_depots(text)') is null then
    raise exception 'La migration lectures_du_client_resserrees n''est pas en base : rien n''est rendu.';
  end if;
  for v_attendue in select * from (values
      ('public.couverture_du_releve(uuid)', '6644243629fc7c29f678237ff66a5158'),
      ('public.pieces_jointes_ecartees_du_client(uuid)', '5014c40d0a10b815022e9fc186657ca9'),
      ('public.honoraires_deposes_au_dossier(uuid)', '9f569493f477de24be4eb1799e990468'),
      ('public.repondre_a_la_demande(uuid,text,uuid,uuid)', 'ceb06f533d205c5c7ab5c3a2597bd251'),
      ('public.fichier_de_ses_depots(text)', '39c28e565d2b6aefaf7b7e7f98dbab4d'),
      ('public.fichier_neuf_de_l_appelant(text)', 'c81bcf613600533bf326baf08b03f148')
    ) as t(signature, empreinte) loop
    select md5(replace(p.prosrc, chr(13), '')) into v_empreinte from pg_proc p where p.oid = to_regprocedure(v_attendue.signature);
    if v_empreinte is distinct from v_attendue.empreinte then
      raise exception 'La fonction % n''est pas celle que pose lectures_du_client_resserrees (empreinte attendue %…) : rien n''est rendu.',
        v_attendue.signature, left(v_attendue.empreinte, 8);
    end if;
  end loop;
  perform set_config('search_path', 'public', true);
  for v_attendue in select * from (values
      ('public.pieces', 'pieces_select', 'r:p:authenticated:826dfb8ab0727ba2e76496b49afd69d0:-'),
      ('public.pieces', 'pieces_insert', 'a:p:authenticated:-:f67cea6cc5a580635d44b328ae60e8b1'),
      ('public.piece_textes_ocr', 'piece_textes_ocr_select', 'r:p:authenticated:709ae00dcf4ff8f25cf9ace699c03ee2:-'),
      ('public.piece_textes_ocr', 'piece_textes_ocr_insert', 'a:p:authenticated:-:0e9d7b3f11bce00eaaad75e7bf22fd68'),
      ('public.piece_commentaires', 'piece_commentaires_select', 'r:p:authenticated:8312f9b609e8d8473b6f614ebf87419a:-'),
      ('public.piece_commentaires', 'piece_commentaires_insert', 'a:p:authenticated:-:a4a033354346cdac43732817ce508f8b'),
      ('public.documents_divers', 'membres peuvent lire leurs documents', 'r:p:authenticated:f18a2d428cfe8fc03af3fb84cda77370:-'),
      ('public.documents_divers', 'membres peuvent deposer des documents', 'a:p:authenticated:-:c490ba9ae81846e957cf342ad779acbc'),
      ('public.cotisations_declarees', 'membres peuvent lire leurs cotisations', 'r:p:authenticated:562ab10e6fedd4c7d69974581ec9999e:-'),
      ('public.references_annuelles', 'membres peuvent lire leurs references annuelles', 'r:p:authenticated:562ab10e6fedd4c7d69974581ec9999e:-'),
      ('public.references_postes_annuels', 'membres peuvent lire leurs references postes', 'r:p:authenticated:562ab10e6fedd4c7d69974581ec9999e:-'),
      ('public.informations_dossier', 'membres peuvent lire leurs informations', 'r:p:authenticated:562ab10e6fedd4c7d69974581ec9999e:-'),
      ('public.informations_dossier', 'membres peuvent deposer leurs informations', 'a:p:authenticated:-:562ab10e6fedd4c7d69974581ec9999e'),
      ('public.informations_dossier', 'membres peuvent modifier leurs informations', 'w:p:authenticated:562ab10e6fedd4c7d69974581ec9999e:562ab10e6fedd4c7d69974581ec9999e'),
      ('public.tiers_categories', 'tiers_categories_select', 'r:p:authenticated:7d38afb89ce1ae2be6c52f0e5090c1e4:-'),
      ('public.categories', 'categories_select', 'r:p:authenticated:1295eda17f9cc1bbe1c9b36feaf738d3:-'),
      ('public.sous_dossiers', 'sous_dossiers_select', 'r:p:authenticated:7d38afb89ce1ae2be6c52f0e5090c1e4:-'),
      ('public.demandes_cabinet', 'demandes_cabinet_lecture_membre', 'r:p:authenticated:562ab10e6fedd4c7d69974581ec9999e:-'),
      ('public.demandes_reponses', 'demandes_reponses_lecture_membre', 'r:p:authenticated:562ab10e6fedd4c7d69974581ec9999e:-'),
      ('public.relances_demandes', 'relances_demandes_lecture_membre', 'r:p:authenticated:562ab10e6fedd4c7d69974581ec9999e:-'),
      ('storage.objects', 'pieces_storage_select', 'r:p:authenticated:509652d19bcb6ff7a8de7ba1ca1e8b7a:-')
    ) as t(relation, nom, signature) loop
    select p.polcmd::text || ':' || case when p.polpermissive then 'p' else 'r' end || ':'
           || (select string_agg(case when o = 0 then 'public' else o::regrole::text end, ',' order by 1) from unnest(p.polroles) o) || ':'
           || coalesce(md5(pg_get_expr(p.polqual, p.polrelid)), '-') || ':' || coalesce(md5(pg_get_expr(p.polwithcheck, p.polrelid)), '-')
      into v_empreinte
      from pg_policy p
     where p.polrelid = v_attendue.relation::regclass and p.polname = v_attendue.nom;
    if v_empreinte is distinct from v_attendue.signature then
      raise exception 'La policy « % » de % n''est pas celle que pose lectures_du_client_resserrees (%) : rien n''est rendu.',
        v_attendue.nom, v_attendue.relation, coalesce(v_empreinte, 'absente');
    end if;
  end loop;
  perform set_config('search_path', v_chemin, true);
end
$garde$;

-- ══ 1. Les policies d'hier, hors du seau ══════════
alter policy categories_select on public.categories to authenticated
  using (((dossier_id IS NULL) OR public.admin_du_dossier(dossier_id) OR (EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = categories.dossier_id) AND (m.user_id = auth.uid()))))));

alter policy "membres peuvent lire leurs cotisations" on public.cotisations_declarees to public
  using ((EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = cotisations_declarees.dossier_id) AND (m.user_id = auth.uid())))));

alter policy demandes_cabinet_lecture_membre on public.demandes_cabinet to authenticated
  using (public.client_du_dossier(dossier_id, 'membre'::text));

alter policy demandes_reponses_lecture_membre on public.demandes_reponses to authenticated
  using (public.client_du_dossier(dossier_id, 'membre'::text));

alter policy "membres peuvent deposer des documents" on public.documents_divers to public
  with check ((EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = documents_divers.dossier_id) AND (m.user_id = auth.uid())))));

alter policy "membres peuvent lire leurs documents" on public.documents_divers to public
  using ((EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = documents_divers.dossier_id) AND (m.user_id = auth.uid())))));

alter policy "membres peuvent deposer leurs informations" on public.informations_dossier to public
  with check ((EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = informations_dossier.dossier_id) AND (m.user_id = auth.uid())))));

alter policy "membres peuvent lire leurs informations" on public.informations_dossier to public
  using ((EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = informations_dossier.dossier_id) AND (m.user_id = auth.uid())))));

alter policy "membres peuvent modifier leurs informations" on public.informations_dossier to public
  using ((EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = informations_dossier.dossier_id) AND (m.user_id = auth.uid())))))
  with check ((EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = informations_dossier.dossier_id) AND (m.user_id = auth.uid())))));

alter policy piece_commentaires_insert on public.piece_commentaires to public
  with check (((auteur_id = auth.uid()) AND ((origine = 'cabinet'::text) = public.admin_du_dossier(dossier_id)) AND (public.admin_du_dossier(dossier_id) OR (EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = piece_commentaires.dossier_id) AND (m.user_id = auth.uid()))))) AND (((piece_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.pieces p
  WHERE ((p.id = piece_commentaires.piece_id) AND (p.dossier_id = piece_commentaires.dossier_id))))) OR ((document_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.documents_divers d
  WHERE ((d.id = piece_commentaires.document_id) AND (d.dossier_id = piece_commentaires.dossier_id))))))));

alter policy piece_commentaires_select on public.piece_commentaires to public
  using ((public.admin_du_dossier(dossier_id) OR (EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = piece_commentaires.dossier_id) AND (m.user_id = auth.uid()))))));

alter policy piece_textes_ocr_insert on public.piece_textes_ocr to public
  with check (((public.admin_du_dossier(dossier_id) OR (EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = piece_textes_ocr.dossier_id) AND (m.user_id = auth.uid()))))) AND (((piece_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.pieces p
  WHERE ((p.id = piece_textes_ocr.piece_id) AND (p.dossier_id = piece_textes_ocr.dossier_id))))) OR ((document_id IS NOT NULL) AND (EXISTS ( SELECT 1
   FROM public.documents_divers d
  WHERE ((d.id = piece_textes_ocr.document_id) AND (d.dossier_id = piece_textes_ocr.dossier_id))))))));

alter policy piece_textes_ocr_select on public.piece_textes_ocr to public
  using ((public.admin_du_dossier(dossier_id) OR (EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = piece_textes_ocr.dossier_id) AND (m.user_id = auth.uid()))))));

alter policy pieces_insert on public.pieces to authenticated
  with check ((public.admin_du_dossier(dossier_id) OR ((EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = pieces.dossier_id) AND (m.user_id = ( SELECT auth.uid() AS uid))))) AND (source = 'upload'::text) AND (statut = 'a_valider'::text) AND (categorie_id IS NULL) AND (superpdp_invoice_id IS NULL) AND (lisible_path IS NULL) AND ((uploaded_by IS NULL) OR (uploaded_by = ( SELECT auth.uid() AS uid))))));

alter policy pieces_select on public.pieces to public
  using ((public.admin_du_dossier(dossier_id) OR (EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = pieces.dossier_id) AND (m.user_id = auth.uid()))))));

alter policy "membres peuvent lire leurs references annuelles" on public.references_annuelles to public
  using ((EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = references_annuelles.dossier_id) AND (m.user_id = auth.uid())))));

alter policy "membres peuvent lire leurs references postes" on public.references_postes_annuels to public
  using ((EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = references_postes_annuels.dossier_id) AND (m.user_id = auth.uid())))));

alter policy relances_demandes_lecture_membre on public.relances_demandes to authenticated
  using (public.client_du_dossier(dossier_id, 'membre'::text));

alter policy sous_dossiers_select on public.sous_dossiers to public
  using ((public.admin_du_dossier(dossier_id) OR (EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = sous_dossiers.dossier_id) AND (m.user_id = auth.uid()))))));

alter policy tiers_categories_select on public.tiers_categories to public
  using ((public.admin_du_dossier(dossier_id) OR (EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE ((m.dossier_id = tiers_categories.dossier_id) AND (m.user_id = auth.uid()))))));

-- ══ 2. Les quatre fonctions d'hier, à tout accès ══════════
create or replace function public.couverture_du_releve(p_dossier_id uuid) returns date[]
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'membre')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  return coalesce((
    select array_agg(m.mois order by m.mois)
      from (select distinct date_trunc('month', l.date::timestamp)::date as mois
              from public.lignes_bancaires l where l.dossier_id = p_dossier_id) m
     where not exists (
       select 1
         from public.comptes_bancaires c
        where c.dossier_id = p_dossier_id
          -- le compte attend un relevé de ce mois : jusqu'à sa clôture,
          and (c.clos_le is null or date_trunc('month', c.clos_le::timestamp)::date >= m.mois)
          -- depuis son ouverture ; sans date, le principal toujours, un autre compte depuis son premier mouvement,
          and (case when c.ouvert_le is not null then date_trunc('month', c.ouvert_le::timestamp)::date <= m.mois
                    when c.principal then true
                    else (select date_trunc('month', min(p.date)::timestamp)::date
                            from public.lignes_bancaires p where p.compte_bancaire_id = c.id) <= m.mois end)
          -- et n'y porte aucun mouvement.
          and not exists (select 1 from public.lignes_bancaires a
                           where a.compte_bancaire_id = c.id
                             and a.date >= m.mois and a.date < (m.mois + interval '1 month')::date)
     )
  ), '{}'::date[]);
end;
$$;

comment on function public.couverture_du_releve(uuid) is
  'Les mois (premier jour) où le relevé du dossier porte au moins un mouvement, sans montant ni libellé. Lisible par le cabinet et par tout accès au dossier ; refuse (42501) qui n''y a pas accès.';

create or replace function public.pieces_jointes_ecartees_du_client(p_dossier_id uuid) returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'membre')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'jour', (e.recue_le at time zone 'Europe/Paris')::date,
             'raison', e.raison,
             'octets', e.octets)
           order by e.recue_le desc, e.id)
      from public.pieces_jointes_ecartees e
     where e.dossier_id = p_dossier_id
       and e.recue_le >= now() - interval '90 days'
  ), '[]'::jsonb);
end;
$$;

comment on function public.pieces_jointes_ecartees_du_client(uuid) is
  'Les pièces jointes écartées d''un dossier reçues depuis 90 jours, telles que le client les lit dans « Mes pièces » (ligne 22.9) : un tableau, du plus récent au plus ancien, de {jour (à Paris), raison, octets} — jamais l''identifiant, l''empreinte, la marque « vue » ni son auteur. Réservée au cabinet du dossier et à tout accès client du dossier (42501 sinon) ; n''écrit rien.';

create or replace function public.honoraires_deposes_au_dossier(p_dossier_id uuid)
returns table (piece_id uuid, nature text, depose_le timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not (public.admin_du_dossier(p_dossier_id) or public.client_du_dossier(p_dossier_id, 'membre')) then
    raise exception 'Accès refusé à ce dossier.' using errcode = '42501';
  end if;
  return query
    select h.piece_id, f.type, h.depose_le
      from public.honoraires_deposes h
      join public.factures_emises f on f.id = h.facture_id
      join public.pieces p on p.id = h.piece_id and p.dossier_id = p_dossier_id
     where h.dossier_client_id = p_dossier_id
     order by h.depose_le, h.piece_id;
end
$$;

comment on function public.honoraires_deposes_au_dossier(uuid) is null;

create or replace function public.repondre_a_la_demande(p_demande_id uuid, p_texte text, p_piece_id uuid, p_document_id uuid)
  returns public.demandes_reponses
  language plpgsql
  security definer
  set search_path = public
as $$
declare
  v_demande public.demandes_cabinet;
  v_id uuid := gen_random_uuid();
  v_empreinte text;
  v_trouve boolean := false;
  v_ligne public.demandes_reponses;
begin
  select d.* into v_demande from public.demandes_cabinet d where d.id = p_demande_id;
  if v_demande.id is null or not public.client_du_dossier(v_demande.dossier_id, 'membre') then
    raise exception 'Accès refusé à cette demande.' using errcode = '42501';
  end if;
  if p_texte is null and p_piece_id is null and p_document_id is null then
    raise exception 'Une réponse porte un texte, un fichier, ou les deux.' using errcode = '22023';
  end if;
  if p_texte is not null and (btrim(p_texte) = '' or char_length(p_texte) > 4000) then
    raise exception 'Le texte d''une réponse est un texte de quatre mille caractères au plus, qui ne soit pas vide.' using errcode = '22023';
  end if;
  if p_piece_id is not null and p_document_id is not null then
    raise exception 'Une réponse joint une pièce ou un document, pas les deux.' using errcode = '22023';
  end if;
  if v_demande.close_le is not null then
    raise exception 'Cette demande est close : ton cabinet n''attend plus de réponse.' using errcode = '22023';
  end if;
  if p_piece_id is not null then
    select true, p.storage_hash into v_trouve, v_empreinte from public.pieces p
     where p.id = p_piece_id and p.dossier_id = v_demande.dossier_id and p.uploaded_by = auth.uid()
       and p.created_at >= v_demande.ouverte_le
       and not exists (select 1 from public.demandes_reponses r where r.piece_id = p_piece_id);
  elsif p_document_id is not null then
    select true, d.storage_hash into v_trouve, v_empreinte from public.documents_divers d
     where d.id = p_document_id and d.dossier_id = v_demande.dossier_id and d.created_at >= v_demande.ouverte_le
       and not exists (select 1 from public.demandes_reponses r where r.document_id = p_document_id);
  end if;
  if (p_piece_id is not null or p_document_id is not null) and not coalesce(v_trouve, false) then
    raise exception 'Ce fichier n''est pas un dépôt que tu as fait pour cette demande.' using errcode = '22023';
  end if;
  perform set_config('jd.demandes_reponses', v_id::text, true);
  insert into public.demandes_reponses (id, dossier_id, demande_id, auteur, texte, fichier, piece_id, document_id, fichier_sha256)
  values (v_id, v_demande.dossier_id, p_demande_id, auth.uid(), p_texte,
          case when p_piece_id is not null then 'piece' when p_document_id is not null then 'document' end,
          p_piece_id, p_document_id, v_empreinte)
  returning * into v_ligne;
  perform set_config('jd.demandes_reponses', '', true);
  return v_ligne;
end;
$$;

comment on function public.repondre_a_la_demande(uuid, text, uuid, uuid) is
  'Répond à une demande ouverte du cabinet (étape B2) : un texte, un dépôt fait depuis l''ouverture de la demande (une pièce de l''appelant, ou un document du dossier), ou les deux. Réservée aux accès du dossier (42501, aussi pour une demande inconnue) ; ses refus en 22023 ; rend la réponse.';

comment on function public.lit_le_dossier(uuid) is
  'Vrai si l''appelant lit tout ce dossier : son cabinet (super-administrateur compris), ou un accès client qui porte « Dossier » (étape B6). Préparé pour B6c : aucune policy ne le lit encore. N''écrit rien.';

comment on function public.fichier_designe(text) is
  'Vrai quand une ligne désigne le chemin dans le seau des pièces — le fichier ou la version lisible d''une pièce, le fichier d''un document divers —, cherchée dans toutes les lignes ; nul pour qui ne lit pas les fichiers du dossier du chemin (son cabinet, un membre), et pour un chemin qui ne commence pas par un dossier. Un fichier figé (fichier_fige) est toujours désigné. La policy pieces_storage_orphelin_du_deposant ne laisse le client retirer que ce qu''aucune ligne ne désigne (DEPOT-CLIENT-Q1).';

-- ══ 3. La lecture du seau d'hier, puis les deux fonctions neuves retirées (plus rien ne les lit) ══════════
alter policy pieces_storage_select on storage.objects to public
  using (((bucket_id = 'pieces'::text) AND (public.admin_du_dossier(((storage.foldername(name))[1])::uuid) OR (EXISTS ( SELECT 1
   FROM public.memberships m
  WHERE (((m.dossier_id)::text = (storage.foldername(objects.name))[1]) AND (m.user_id = auth.uid())))))));

drop function public.fichier_de_ses_depots(text);
drop function public.fichier_neuf_de_l_appelant(text);

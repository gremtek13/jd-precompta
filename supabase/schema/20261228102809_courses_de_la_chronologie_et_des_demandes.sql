-- LES COURSES DE LA CHRONOLOGIE DES VENTES ET DES RÉPONSES AUX DEMANDES (préparée n° 122 ; l'établissement du 25/12/2026 sur une
-- réplique : supabase/essais/coursesADeuxSessionsEtendues.sql, scénarios F4 et D2). PRÉPARÉE le 25/12/2026, PAS APPLIQUÉE, par
-- l'outil (`apply_migration` : aucune suppression). Son retour : supabase/preparees/retour/20261226100100_retour_courses_de_la_chronologie_et_des_demandes.sql ;
-- son essai : supabase/essais/coursesADeuxSessionsEtendues.sql (une réplique), qui dit sous elle F4 et D2, puis
-- signeEtChronologieALaValidation.sql, documentsCabinet.sql et documentsCabinetSuppression.sql.
--
-- LES DÉFAUTS. (F4) La règle FACT2-Q4 — depuis l'espace client, rien ne se date d'avant la plus récente des factures et des
-- avoirs validés du DOSSIER, toutes séries confondues — se juge dans `garder_signe_et_chronologie_a_la_validation`, sous le seul
-- verrou de la série de qui valide : le cabinet (la série du mandataire) et le client (la sienne) validant en même temps ne
-- s'attendent pas, et le client valide une facture du 02/06 pendant que le cabinet en valide une du 03/06 ; sans course, elle se
-- refuse. La chronologie de la SÉRIE (CGI, ann. II, art. 242 nonies A, I, 7°) tient, elle, sous le verrou du compteur. (D2) La
-- réponse du client lit sa demande sans la verrouiller : le cabinet la clôt pendant la réponse, et la réponse s'écrit sur une
-- demande close, ce que la fonction refuse sans course.
--
-- CE QU'ELLE POSE, et rien d'autre : les deux fonctions remplacées, leurs corps ceux de la production (md5 774cb1b8… et ceb06f53…,
-- vérifiés par la garde de tête) au caractère près, sauf, pour la garde de la chronologie, son verrou consultatif par dossier
-- (`jd.chronologie_des_ventes:<dossier>`), pris en tête de toute validation ; pour la réponse, la demande lue `for share`. Ni droit,
-- ni policy, ni table : `create or replace` garde les droits et les commentaires.
--
-- LE COÛT. Les validations d'un même dossier se suivent, du cabinet et du client, toutes séries : une validation est un geste
-- d'un clic, la file ne dure que sa transaction. Une réponse et une clôture de la même demande se suivent.
--
-- L'ORDRE DES VERROUS (relecture adverse du 25/12/2026, au catalogue de la production à 337). Une facture ou un avoir ne se valide
-- que par `enregistrer_facture` (la garde des factures validées exige `jd.validation_facture`), UNE fois par transaction :
-- `facturer_devis`, `facturer_acompte_devis` et `facturer_honoraires` l'appellent sans valider, l'import des factures reprises (A8)
-- INSÈRE des `importee`, que ce déclencheur (BEFORE UPDATE, vers `validee`) ne voit pas, et `valider_exercice` ne valide aucune
-- facture. Son ordre est donc le même partout : (1) la ligne de la facture `for update` — pour un avoir, la facture d'origine ;
-- (2) le devis `for update` (P5b), s'il y en a un ; (3) la ligne du compteur de la série `for update` (`numerotation_suivante`) ;
-- puis, dans l'ordre des noms des déclencheurs : `garder_la_numerotation` (aucun verrou sur ce chemin), (4) CE verrou,
-- (5) `fixer_source_de_la_vente` — la ligne du dossier `for share` (une facture), puis `cle_validation` partagé (une source).
-- Seule la validation prend (4), après un seul compteur : qui le tient n'attend plus de compteur ; il n'attend que (5), que tient
-- en exclusif la seule `valider_exercice`, qui n'attend rien de ce qu'une validation tient (elle ne verrouille ni facture, ni
-- compteur, ni ce verrou). Un cycle demanderait une session qui, tenant le dossier ou `cle_validation` en exclusif, attende une
-- facture ou un compteur : la suppression du dossier seule le fait, et elle interblocait déjà avec une validation sans la 122 (le
-- détecteur le tranche, 40P01, rien n'attend sans fin). La réponse : (a) la demande `for share` ; (b) l'insertion de la réponse
-- (la clé de `demande_id`, `for key share`, compatible) ; `clore_demande` ne tient rien avant sa mise à jour (`for no key update`),
-- deux réponses partagent leur verrou, aucune ne le relève : aucun cycle.

do $garde$
begin
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.garder_signe_et_chronologie_a_la_validation()')) is distinct from '774cb1b8ebe6cf47900e71571c30e74b' then
    raise exception 'courses_de_la_chronologie_et_des_demandes ne s''applique pas : garder_signe_et_chronologie_a_la_validation n''est pas celle qu''elle remplace (absente, ou changée depuis).';
  end if;
  if (select md5(replace(p.prosrc, chr(13), '')) from pg_proc p
       where p.oid = to_regprocedure('public.repondre_a_la_demande(uuid, text, uuid, uuid)')) is distinct from 'ceb06f533d205c5c7ab5c3a2597bd251' then
    raise exception 'courses_de_la_chronologie_et_des_demandes ne s''applique pas : repondre_a_la_demande n''est pas celle qu''elle remplace (absente, ou changée depuis).';
  end if;
end
$garde$;

CREATE OR REPLACE FUNCTION public.garder_signe_et_chronologie_a_la_validation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_numero text;
  v_date date;
begin
  -- 0. LE VERROU DE LA CHRONOLOGIE DU DOSSIER (la préparée n° 122, F4 de coursesADeuxSessionsEtendues.sql) : toute validation d'une
  -- facture ou d'un avoir du dossier le prend, du cabinet comme du client, jusqu'à la fin de sa transaction ; le client qui valide
  -- pendant une validation du cabinet dans une AUTRE série (deux compteurs, deux verrous) l'attend, puis lit au 2 ce qu'elle a validé.
  -- Pris après le verrou de la série (`numerotation_suivante`, appelée avant l'écriture) : toujours dans cet ordre, aucun interblocage.
  perform pg_advisory_xact_lock(hashtextextended('jd.chronologie_des_ventes:' || new.dossier_id::text, 0));
  -- 1. Une FACTURE au total négatif, pour tout auteur (FACT2-Q3 ; `refusDuTotalNegatif`).
  if new.type = 'facture' and new.montant_ttc < 0 then
    raise exception 'Le total TTC de cette facture est négatif : une facture ne peut pas valoir un montant à rendre. Pour défaire tout ou partie d’une facture déjà validée, établis un avoir qui la cite ; sinon, corrige les lignes.'
      using errcode = '22023';
  end if;
  -- 2. La chronologie du dossier, toutes séries confondues, pour un accès « Ventes » qui n'est pas du cabinet (FACT2-Q4).
  if not public.admin_du_dossier(new.dossier_id) and public.client_du_dossier(new.dossier_id, 'ventes') then
    select f.numero, f.date_emission into v_numero, v_date
      from public.factures_emises f
     where f.dossier_id = new.dossier_id and f.id <> new.id and f.statut = 'validee'
     order by f.date_emission desc, f.numero collate "C" desc
     limit 1;
    if new.date_emission < v_date then
      raise exception 'La date d''émission, le %, précède celle de % (le %), la plus récente des factures et des avoirs validés du dossier, toutes séries confondues : depuis l''espace client, rien ne se date d''avant ce qui est déjà validé. Une date du % ou d''après se valide.',
        to_char(new.date_emission, 'DD/MM/YYYY'), v_numero, to_char(v_date, 'DD/MM/YYYY'), to_char(v_date, 'DD/MM/YYYY')
        using errcode = '22023';
    end if;
  end if;
  return new;
end
$function$;

CREATE OR REPLACE FUNCTION public.repondre_a_la_demande(p_demande_id uuid, p_texte text, p_piece_id uuid, p_document_id uuid)
 RETURNS demandes_reponses
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_demande public.demandes_cabinet;
  v_id uuid := gen_random_uuid();
  v_empreinte text;
  v_trouve boolean := false;
  v_ligne public.demandes_reponses;
begin
  -- La demande lue `for share` (la préparée n° 122, D2 de coursesADeuxSessionsEtendues.sql) : sa clôture (`clore_demande`, une mise
  -- à jour de la ligne) engagée avant attend-elle la fin de la réponse, ou la réponse la sienne, puis relit `close_le` validé.
  select d.* into v_demande from public.demandes_cabinet d where d.id = p_demande_id for share;
  if v_demande.id is null or not public.client_du_dossier(v_demande.dossier_id, 'dossier') then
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
$function$;

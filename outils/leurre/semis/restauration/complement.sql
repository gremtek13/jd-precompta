-- LE COMPLÉMENT DU SEMIS DE `restauration.sql` (SUR UNE RÉPLIQUE SEULEMENT, par le super-utilisateur ; le banc des migrations
-- préparées, outils/preparees/banc.py, le pose sur une copie jetable APRÈS « Démonstration », collée comme le cabinet l'a
-- collée : tableau.json, « semis » de restauration).
--
-- Ce que l'essai veut trouver dans le dossier qu'il restaure (ses contrôles d'après le verdict, « rien n'est prouvé » sinon) :
-- un dossier basculé et daté, des factures sources figées, leurs encaissements, un mouvement classé par eux, leurs écritures
-- et les champs du FEC d'un BNC — ce que « Démonstration » porte, écrit par les fonctions de l'application — ; et ce qu'elle ne
-- porte pas, que ce complément ajoute : les autres mentions de l'identité du dossier, une facture dont la ligne porte sa
-- provenance (unité, référence, nature), un encaissement par compensation et son compte de contrepartie écrit, une pièce
-- désignée exemplaire d'une facture, une pièce déclarée vente hors des factures, un accès « Ventes », un contrôle de relevé qui
-- garde la convention de son solde d'ouverture, un texte lu. Chaque geste passe la fonction de l'application, sous la session
-- du chef du cabinet, comme `demonstration.sql` ; trois écritures n'ont pas de fonction ouverte au cabinet et se posent comme
-- la base les reçoit : l'accès (une insertion du super-administrateur seule, ACCES1, ce que fait la restauration), le texte lu
-- (écrit par `receive-email` sous la clé du service) et la convention du solde (posée à l'import du relevé, que ce semis ne
-- rejoue pas). Une écriture qui porte `facture_id`, la quatrième, ne s'écrit qu'en engagement (une facture source ne se compte
-- pas à son émission en trésorerie, que « Démonstration » tient) : elle se pose sur la copie, les gardes écartées le temps de
-- la poser (session_replication_role), comme l'en-tête de `restauration.sql` le dit des passages d'hier — l'essai recopie des
-- lignes, il ne porte pas les déclencheurs.
--
-- Puis la copie désigne ce dossier à l'essai (`essai.restauration_dossier`, un réglage de la base, que `restauration.sql` lit
-- avant de prendre `test`). TOUT EST FICTIF : « Démonstration » est fictive, les mentions, la ligne, le texte et les montants
-- sont inventés ici ; l'accès est celui du client d'essai de la réplique.
begin;
do $semis$
declare
  d constant uuid := 'de300000-0000-4000-8000-000000003025';
  v_origine text := current_user;
  v_chef uuid; v_client memberships; v_contact uuid; v_facture uuid; v_enc uuid; v_exemplaire uuid; v_hors uuid; v_lignes jsonb;
  v_n integer;
begin
  if not exists (select 1 from dossiers where id = d and ventes_par_les_factures) then
    raise exception 'Le complément de restauration suppose « Démonstration » collée, basculée.';
  end if;
  select a.user_id into strict v_chef from cabinet_admins a join dossiers x on x.cabinet_id = a.cabinet_id
   where x.id = d and a.role = 'comptable_en_chef';
  select c.id into strict v_contact from contacts c where c.dossier_id = d and c.nom = 'Atelier Bois Imaginaire SARL';
  perform set_config('request.jwt.claims', json_build_object('sub', v_chef, 'role', 'authenticated', 'aal', 'aal2')::text, true);
  perform set_config('request.jwt.claim.sub', v_chef::text, true);
  perform set_config('role', 'authenticated', true);

  -- Les autres mentions de l'identité, comme la carte de l'identité du dossier les écrit.
  update dossiers set mentions_identite = 'Membre d''une association agréée fictive' where id = d;

  -- Une facture source, validée, sa ligne portant sa provenance.
  select f.facture_id into strict v_facture from enregistrer_facture(d, null,
    $J${"type":"facture","tiers_nom":"Atelier Bois Imaginaire SARL","type_client":"assujetti","tiers_siren":"111111118","tiers_siret":null,"tiers_adresse":"3 allée des Exemples\n99999 Ville-Fictive","tiers_email":null,"tiers_adresse_electronique":null,"code_service":null,"numero_engagement":null,"nature_operation":"services","montant_ht":60,"montant_tva":0,"montant_ttc":60,"date_emission":"2026-11-30","date_echeance":"2027-01-29","mentions_legales":"Exonération de TVA, art. 261, 4, 1° du CGI.\nEn cas de retard de paiement, une pénalité égale à trois fois le taux d'intérêt légal sera exigible, ainsi qu'une indemnité forfaitaire pour frais de recouvrement de 40 €.","emetteur_nom":"Démonstration","emetteur_siret":"12345678200010","emetteur_adresse":"12 rue des Exemples\n99999 Ville-Fictive"}$J$::jsonb
      || jsonb_build_object('contact_id', v_contact),
    $J$[{"designation":"Séance de masso-kinésithérapie sur site, décembre 2026","quantite":1,"prix_unitaire_ht":60,"taux_tva":0,"unite":"HUR","reference":"SEANCE-SITE","nature":"services"}]$J$::jsonb,
    true) f;

  -- Son encaissement par compensation, son compte de contrepartie choisi, puis son écriture, telle que la base la recompose.
  select e.id into strict v_enc from enregistrer_encaissement(d, v_facture, '2026-11-30', 60, 'compensation', null,
    $J$[{"taux":0,"montant":60}]$J$::jsonb) e;
  perform choisir_compte_contrepartie(d, v_enc, '467000');
  -- L'écriture, l'application la compose (lib/ecrituresVentesFacturees.ts) ; ici, la recomposition de la base, qui la juge,
  -- lue hors de la session (elle n'est ouverte à aucun rôle de l'API) : chaque ligne « date|compte|sens|centimes|mouvement ».
  perform set_config('role', v_origine, true);
  select jsonb_agg(jsonb_build_object('date', x[1], 'compte', x[2], 'sens', x[3], 'montant', x[4]::numeric / 100,
                                      'ligne_bancaire_id', nullif(x[5], ''), 'libelle', 'Compensation, facture fictive'))
    into strict v_lignes
    from ecriture_attendue_vente_facturee(d, 'encaissement', v_enc) a, unnest(a.lignes) l, string_to_array(l, '|') x;
  perform set_config('role', 'authenticated', true);
  perform ecrire_vente_facturee(d, 'encaissement', v_enc, v_lignes);

  -- Deux pièces de vente : l'une désignée exemplaire de la facture, l'autre déclarée vente hors des factures.
  insert into pieces (dossier_id, storage_path, nom_fichier, date_piece, tiers, montant_ttc, type_piece, statut)
    values (d, d || '/restauration-exemplaire.pdf', 'exemplaire-fictif.pdf', '2026-11-30', 'Atelier Bois Imaginaire SARL', 60,
            'vente', 'a_valider')
    returning id into strict v_exemplaire;
  perform designer_exemplaire_facture(d, v_exemplaire, v_facture);
  insert into pieces (dossier_id, storage_path, nom_fichier, date_piece, tiers, montant_ttc, type_piece, statut)
    values (d, d || '/restauration-hors-des-factures.pdf', 'vente-fictive.pdf', '2026-11-29', 'Vente fictive', 25, 'vente',
            'a_valider')
    returning id into strict v_hors;
  perform declarer_vente_hors_des_factures(d, v_hors);

  perform set_config('role', v_origine, true);

  -- Un accès « Ventes » du client d'essai (l'insertion du super-administrateur, celle de la restauration).
  select m.* into strict v_client from memberships m join dossiers x on x.id = m.dossier_id
   where x.cabinet_id = (select cabinet_id from dossiers where id = d) order by m.created_at, m.id limit 1;
  insert into memberships (user_id, dossier_id, role, email, droit_ventes)
    values (v_client.user_id, d, v_client.role, v_client.email, true);

  -- Le texte lu de l'exemplaire (receive-email l'écrit sous la clé du service), et la convention du solde du dernier relevé.
  insert into piece_textes_ocr (piece_id, dossier_id, texte) values (v_exemplaire, d, 'FACTURE fictive — séance sur site — 60,00 €');
  update controles_releves_bancaires set convention_du_solde = 'veille_au_soir'
   where id = (select c.id from controles_releves_bancaires c where c.dossier_id = d order by c.periode_fin desc, c.id limit 1);
  get diagnostics v_n = row_count;
  if v_n <> 1 then raise exception 'Le complément de restauration : aucun contrôle de relevé dans « Démonstration ».'; end if;

  -- L'écriture d'une facture source à son émission, que seule l'engagement écrit : posée les gardes écartées.
  set local session_replication_role = replica;
  insert into ecritures_brouillon (dossier_id, date, compte, libelle, montant, sens, statut, facture_id)
    values (d, '2026-11-30', '706000', 'Facture fictive, à son émission', 60, 'credit', 'proposee', v_facture);
  set local session_replication_role = origin;

  execute format('alter database %I set essai.restauration_dossier = %L', current_database(), d);
end $semis$;
commit;

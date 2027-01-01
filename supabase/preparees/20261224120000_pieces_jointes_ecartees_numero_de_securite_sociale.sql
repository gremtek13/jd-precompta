-- « NUMERO_DE_SECURITE_SOCIALE » : LA SIXIÈME RAISON D'UNE PIÈCE JOINTE ÉCARTÉE À LA RÉCEPTION PAR E-MAIL (PATIENT-DOC-Q1 (A),
-- préparée le 24/12/2026 ; la préparée 71). PRÉPARÉE, PAS APPLIQUÉE : à COLLER par le cabinet dans l'éditeur SQL de Supabase,
-- dans une transaction, avec sa ligne d'historique — elle retire une contrainte CHECK avant de la reposer, ce que l'outil
-- d'application retient (CLAUDE.md, « Quand `apply_migration` attend une confirmation »). Son retour :
-- retour/20261224120100_retour_pieces_jointes_ecartees_numero_de_securite_sociale.sql. Son essai :
-- supabase/essais/numerosDeSecuriteSocialeALaReception.sql (EN ATTENTE tant qu'elle n'est pas en base).
--
-- LE BESOIN. Une feuille de soins, une ordonnance, un décompte de mutuelle ou un état des paiements nominatif, reçus à l'adresse
-- de collecte d'un dossier, passaient par la lecture d'extract-piece (Textract, puis le modèle de citation) et se déposaient, leur
-- texte lu compris ; l'application n'est pas hébergée pour des données de santé (RGPD.md § 8.7). Sa constante levée,
-- extract-piece refuse la lecture qui porte un numéro de sécurité sociale à clé juste (422 `numero_de_securite_sociale`), et
-- receive-email, la sienne levée (`NUMEROS_DE_SECURITE_SOCIALE_ECARTES_A_LA_RECEPTION`), écarte la pièce jointe sans la déposer
-- et la dit au cabinet comme les autres (ligne 22.7) — sous une raison que la contrainte d'aujourd'hui refuse : « bordereau »
-- mentirait au cabinet (le remède d'un bordereau, l'import de ses totaux, ne vaut pas pour une ordonnance), et « format » ou
-- « depot » feraient renvoyer au client le même document.
--
-- CE QUE CETTE MIGRATION CHANGE. La raison `numero_de_securite_sociale` s'ajoute aux cinq d'aujourd'hui : la liste des raisons,
-- `pieces_jointes_ecartees_raison`, est remplacée sous le même nom par une liste plus large ; et les commentaires de la table et
-- de la colonne la nomment. Son poids est CONNU et positif (le fichier a été lu) : les deux contraintes du poids,
-- `pieces_jointes_ecartees_octets` (zéro pour une pièce jointe vide, et pour elle seule) et `pieces_jointes_ecartees_poids_connu`
-- (un poids inconnu pour `depot` seule), la tiennent déjà, et ne changent pas.
--
-- CE QU'ELLE NE CHANGE PAS. La garde `garder_piece_jointe_ecartee`, `marquer_pieces_jointes_vues`, `pieces_jointes_ecartees_du_client`
-- (qui rend la raison telle quelle : l'écran du client la lit d'avance, lib/piecesJointesEcarteesClient.ts), les policies, les
-- droits, la clé d'idempotence (dossier, empreinte). Ni table, ni fonction, ni policy : rien que la contrainte et deux commentaires.
--
-- DESTRUCTIVE AU SENS DES RÈGLES DU DÉPÔT, SANS PERTE : un `drop constraint`, reposé aussitôt sous le même nom, plus large. Aucune
-- donnée n'est retirée ni réécrite ; toute ligne d'aujourd'hui satisfait la contrainte d'après.
--
-- L'ORDRE DE MISE EN PRODUCTION (le jour du oui) : cette migration d'abord ; puis la constante de receive-email levée, receive-email
-- redéployée ; puis le drapeau de l'application (src/lib/numerosDeSecuriteSocialeDrapeau.ts) et la constante d'extract-piece levés
-- dans un même commit, extract-piece redéployée depuis lui. Le retour, à rebours : le drapeau et extract-piece rebaissés et
-- redéployés, puis receive-email, puis le retour de cette migration, qui refuse tant qu'une ligne porte la raison. Il se joue
-- AVANT le retour de 249 (BOR6), qui se refuse tant qu'elle est en base : joué avant lui, ce dernier effacerait sa raison sans un
-- mot (prep-71#1, 01/01/2027).

-- LA GARDE DE TÊTE : la table et la liste des cinq raisons de 249 (BOR6), telles qu'elles sont en production le 24/12/2026 ; une
-- seconde application se refuse.
do $garde$
declare
  liste text;
begin
  if to_regclass('public.pieces_jointes_ecartees') is null then
    raise exception 'La table pieces_jointes_ecartees, que cette migration suppose, n''est pas en base.';
  end if;
  select pg_get_constraintdef(k.oid) into liste from pg_constraint k
   where k.conrelid = 'public.pieces_jointes_ecartees'::regclass and k.conname = 'pieces_jointes_ecartees_raison';
  if liste like '%numero_de_securite_sociale%' then
    raise exception 'La migration pieces_jointes_ecartees_numero_de_securite_sociale est déjà en base : elle ne s''applique pas deux fois.';
  end if;
  if liste is distinct from 'CHECK ((raison = ANY (ARRAY[''format''::text, ''taille''::text, ''depot''::text, ''vide''::text, ''bordereau''::text])))' then
    raise exception 'La liste des raisons n''est plus celle que pose 249 (les cinq de BOR6) : la migration se reprend sur la contrainte du jour.';
  end if;
end
$garde$;

alter table public.pieces_jointes_ecartees drop constraint pieces_jointes_ecartees_raison;
alter table public.pieces_jointes_ecartees
  add constraint pieces_jointes_ecartees_raison check (raison in ('format', 'taille', 'depot', 'vide', 'bordereau', 'numero_de_securite_sociale'));

comment on table public.pieces_jointes_ecartees is
  'Les pièces jointes que la réception par e-mail (receive-email) a écartées, par format ou par taille (ligne 22.7), dont le dépôt a échoué (ligne 22.8), arrivées vides (ligne 22.91), qui ont la forme d''un bordereau de télétransmission (BOR6), ou dont la lecture porte un numéro de sécurité sociale (PATIENT-DOC-Q1) : le dossier, l''instant, la raison, le poids, l''empreinte des identifiants Resend qui rend l''écriture idempotente, et la marque « vue » du cabinet — jamais le nom du fichier, son extension, l''expéditeur ni l''objet. Le cabinet la lit ; le client ne la lit pas : il en reçoit, par pieces_jointes_ecartees_du_client seule, le jour, la raison et le poids de celles des 90 derniers jours (ligne 22.9).';
comment on column public.pieces_jointes_ecartees.raison is
  'format : un format qu''une pièce n''a pas ; taille : au-delà de la borne d''une pièce ; depot : le format et le poids allaient — ou la pièce jointe n''a pas pu être lue —, et la réception n''a pas pu la déposer ; vide : la pièce jointe est arrivée vide (0 octet), il n''y avait rien à déposer ; bordereau : un PDF qui a la forme d''un bordereau de télétransmission (des noms de patients), écarté avant tout dépôt ; numero_de_securite_sociale : une pièce jointe dont la lecture porte un numéro de sécurité sociale à clé juste (une feuille de soins, une ordonnance, un décompte), refusée par extract-piece et écartée avant tout dépôt.';

-- RETOUR DE `pieces_jointes_ecartees_numero_de_securite_sociale` (PATIENT-DOC-Q1 (A), la préparée 71,
-- supabase/preparees/20261224120000_pieces_jointes_ecartees_numero_de_securite_sociale.sql) — À COLLER par le cabinet dans
-- l'éditeur SQL de Supabase, dans une transaction : il retire une contrainte avant de la reposer, ce que l'outil d'application
-- retient. Il rend la liste des cinq raisons d'avant et les commentaires de BOR6. extract-piece puis receive-email se redéploient
-- AVANT lui, leurs constantes baissées.
--
-- La garde : une ligne `numero_de_securite_sociale` ne se supprime jamais ici ; tant qu'il en existe, rien n'est retiré, et leur
-- nombre est dit.
do $garde$
declare
  n bigint;
begin
  select count(*) into n from public.pieces_jointes_ecartees where raison = 'numero_de_securite_sociale';
  if n > 0 then
    raise exception 'Retour de PATIENT-DOC-Q1 : des pièces jointes écartées portent la raison « numero_de_securite_sociale » (%) : rien n''est retiré.', n;
  end if;
end
$garde$;

alter table public.pieces_jointes_ecartees drop constraint pieces_jointes_ecartees_raison;
alter table public.pieces_jointes_ecartees
  add constraint pieces_jointes_ecartees_raison check (raison in ('format', 'taille', 'depot', 'vide', 'bordereau'));

comment on table public.pieces_jointes_ecartees is
  'Les pièces jointes que la réception par e-mail (receive-email) a écartées, par format ou par taille (ligne 22.7), dont le dépôt a échoué (ligne 22.8), arrivées vides (ligne 22.91), ou qui ont la forme d''un bordereau de télétransmission (BOR6) : le dossier, l''instant, la raison, le poids, l''empreinte des identifiants Resend qui rend l''écriture idempotente, et la marque « vue » du cabinet — jamais le nom du fichier, son extension, l''expéditeur ni l''objet. Le cabinet la lit ; le client ne la lit pas : il en reçoit, par pieces_jointes_ecartees_du_client seule, le jour, la raison et le poids de celles des 90 derniers jours (ligne 22.9).';
comment on column public.pieces_jointes_ecartees.raison is
  'format : un format qu''une pièce n''a pas ; taille : au-delà de la borne d''une pièce ; depot : le format et le poids allaient — ou la pièce jointe n''a pas pu être lue —, et la réception n''a pas pu la déposer ; vide : la pièce jointe est arrivée vide (0 octet), il n''y avait rien à déposer ; bordereau : un PDF qui a la forme d''un bordereau de télétransmission (des noms de patients), écarté avant tout dépôt.';

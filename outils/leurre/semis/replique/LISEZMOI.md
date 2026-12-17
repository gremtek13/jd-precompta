# Le semis fictif de la réplique

Ces trois fichiers sèment la réplique locale d'où se tirent les copies sur lesquelles se rejouent les essais de la base
(`supabase/essais/`) et le banc du leurre (`outils/leurre/banc.py`). Ils **reflètent la forme de la production, jamais
ses données** : les identifiants des dossiers d'essai que les essais nomment, des comptes et des drapeaux relevés en
lecture seule, et des valeurs inventées (adresses en `.example.test`, montants, libellés, dates). Rien n'y est recopié
de la production, et aucun secret n'y entre.

Sur une RÉPLIQUE seulement, par le super-utilisateur, base `mere`, dans cet ordre :

1. `1_semis_replique.sql` — sur la réplique mère portée au schéma : les comptes, le cabinet et ses modules, les quatre
   dossiers d'essai (`test`, celui du client, deux bacs à sable), un accès au client d'essai, quatre pièces, un taux et
   deux natures communes, dont celle au 215400 que la production porte et que « Démonstration » exige (posée depuis le
   17/12/2026 : une copie semée avant, comme `copie_semee_324`, la reçoit à la main, par la ligne que le banc du leurre
   donne en s'arrêtant).
2. `2_semis_correctif_c10.sql` — seulement sur une copie semée par le brouillon du 14/12/2026 (six dossiers, le second
   accès du client) : il la ramène à ce que sème le 1. Une réplique semée par le 1 d'aujourd'hui s'en passe.
3. `3_semis_factures_324.sql` — après les migrations jusqu'à 324 : trois factures validées par `enregistrer_facture`
   (une dans `test`, deux dans le dossier du client), aucune bascule, aucune transmission, aucun encaissement, et le
   texte lu d'une pièce de `test`. Cinq essais cherchent ces factures (`abandonTransmission`, `encaissementsFactures`,
   `statutsFacturesRecus`, `transmissionsEncaissements`, `transmissionsFactures`), comme le semis du journal de
   `rls.sql` (`../journal.sql`).

Les semis des familles du banc (`../jeu_de_depart.sql`, `../journal.sql`, `../notes.sql`, `../second_acces.sql`) se
jouent ensuite, sur chaque copie, par le banc lui-même. Une forme de la production qui change (une bascule, un accès
« Ventes ») se reporte ici après l'avoir relue, et jamais d'après une supposition.

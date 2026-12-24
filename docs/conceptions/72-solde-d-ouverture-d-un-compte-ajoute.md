# 72 — Le solde d'ouverture d'un compte bancaire ajouté

Décision du cabinet du 21/12/2026, BANQUE-NEUF-Q1 (A) : « un geste du cabinet « solde d'ouverture d'un compte ajouté », écrit face
au compte de l'exploitant » ; à écrire après le MVP, avant la validation de 2027 du premier dossier. Lot du 22/12/2026 : cette
conception, le module pur (`src/lib/soldeDOuvertureDUnCompteAjoute.ts`, son test), la préparée 69
`solde_d_ouverture_d_un_compte_ajoute` (§ 5), pas appliquée, derrière `SOLDE_D_OUVERTURE_PREVU` BAISSÉ. Rien à l'écran.

## 0. En dix lignes

- Le défaut (relecture du 20/12/2026, par le code) : un compte bancaire entré au dossier après la validation d'une année, dont le
  premier relevé part d'un solde non nul, ouvre son 512 à zéro. Ce solde n'est dans aucun compte ; au 31 décembre le 512 s'écarte
  du relevé de ce solde, et la validation se retient (`banque-au-releve-retenue`, VALID-BANQUE-Q1 ; en base, `banque-partagee`
  quand le compte s'écrit encore au 512 du principal, 264) — sans remède : la balance reprise se refuse après une validation, une
  écriture libre ne touche pas la banque (EL-Q4).
- Le geste : une écriture, datée du jour où le compte ENTRE au dossier (sa date d'ouverture, `comptes_bancaires.ouvert_le`), qui
  porte au 512 où sa banque s'écrit ce jour-là le solde que son relevé dit au début de ce jour, face au compte du rôle `exploitant`
  du plan (108000 par défaut) : un apport de l'exploitant (PCG, art. 1211-10), ou, pour un découvert, l'inverse.
- Le montant n'est jamais saisi : la base le RECOMPOSE du relevé, comme l'ouverture éclatée (258) ; l'application compose, la base
  vérifie en multiensemble, au centime, puis écrit d'un tenant (`ecrire_solde_d_ouverture`).
- Ni recette ni dépense : la 2035, la CA3 et la concordance n'en lisent rien. Au FEC, une écriture au journal OD.
- Une source neuve du brouillon, `ecritures_brouillon.compte_bancaire_ajoute_id`, sans autre source, gardée par sa fonction.

## 1. Les sources

- **PCG, art. 1211-10** (numérotation au 1er janvier 2026, ancien art. 941-10) : le compte 108 « Compte de l'exploitant », que
  l'application emploie déjà pour un apport de l'exploitant (une cotisation payée depuis le compte personnel, CLAUDE.md), et dont le
  solde est viré au 101 à l'ouverture suivante (`reportDesSoldes.ts`). Le compte ajouté était hors du patrimoine professionnel
  jusqu'à son entrée : son solde y entre comme un apport, il ne corrige pas l'exercice validé.
- **Code de commerce, art. L123-19** (le bilan d'ouverture correspond au bilan de clôture) : l'exercice validé n'est pas rouvert ;
  ses soldes reportés restent ceux de sa clôture. Le solde du compte ajouté entre DANS l'exercice ouvert, à sa date.
- **REL-BQ1** (n° 55, `convention_du_solde`) : le solde initial d'un relevé est celui du début de son premier jour (le matin, ou la
  veille au soir : le même instant pour l'écriture, qui précède les opérations de ce jour).
- **MCB-Q7, MCBR2-Q1** : un compte autre que le principal tient son 512 propre depuis un 1er janvier ; avant, sa banque s'écrit au
  512 du rôle `banque` (`compte_de_banque_du_mouvement`). La fiche avertit déjà d'un compte ouvert dans un exercice validé et au
  512 propre au lendemain (`avertissementDuSoldeHorsDesComptes`).
- Non lu, à confirmer : le paragraphe du BOFiP (BOI-BNC-BASE-10-20) qui range un compte bancaire dans le patrimoine professionnel
  d'un titulaire de BNC ; le geste ne tranche pas l'affectation, le cabinet la déclare par la date d'ouverture du compte.

## 2. Ce que le geste écrit

Pour un compte C du dossier, à la date E = `C.ouvert_le`, une écriture de deux lignes, au statut « proposée » :

| ligne | compte | sens | montant |
| --- | --- | --- | --- |
| banque | le 512 de C ce jour-là : le sien si E ≥ `compte_propre_depuis`, sinon celui du rôle `banque` | débit si S > 0, crédit sinon | abs(S) |
| exploitant | `compte_du_role(dossier, 'exploitant')` | l'inverse | abs(S) |

S : le solde initial, en centimes entiers, du relevé contrôlé de C qui COMMENCE le jour E et qui boucle (`coherent`) ; plusieurs
relevés de ce jour : un seul solde, sinon refus. Libellé des deux lignes : « Solde d'ouverture du 512xxx au JJ/MM/AAAA » — le 512
propre de C, jamais son libellé (texte libre que le client « Banque » lit). S nul : rien à écrire.

- **Journal et FEC** (lot 3) : OD (la numérotation de `valider_exercice` n'accepte pas AN pour le brouillon, MCB5G-Q1) ; PieceRef
  « Relevé au JJ/MM/AAAA », PieceDate E ; la clé `solde-d-ouverture|<compte>|<date>` ; une écriture par compte.
- **Piste d'audit** (lot 3) : le justificatif est le relevé de ce jour (période, solde initial, empreinte du fichier) ; la ligne de
  banque n'est pas une rupture (comme l'éclatement).
- **Report** : validée avec l'exercice de E, elle entre au 512 reporté ; le 108 passe au 101 à l'ouverture suivante.

## 3. Ses refus, dans l'ordre de `solde_d_ouverture_attendu`

1. `compte` (23503) — C n'est pas un compte du dossier.
2. `principal` (23514) — le principal suit le compte de banque du plan : son solde d'ouverture est l'ouverture du dossier.
3. `engagement` (23514) — pour l'instant, un dossier tenu en trésorerie seulement (BANQUENEUF-Q2).
4. `sans_ouverture` (23514) — C ne dit pas sa date d'ouverture : la dire dans sa fiche, le jour où il entre au dossier.
5. `fige` (23514) — E tombe dans un exercice validé (`exercice_fige`) : le compte y serait tenu, son solde ne s'y écrit plus ; s'il
   n'entre au dossier qu'ensuite, dire ce jour dans sa fiche (le cas de MCBR2-Q1).
6. `a_la_reprise` (23514) — E au plus tard le jour de la balance reprise : son solde est dans la reprise.
7. `inconnu` (23514) — aucun relevé contrôlé qui boucle ne commence le jour E.
8. `plusieurs` (23514) — les relevés de ce jour disent des soldes différents.

Le clic (`ecrire_solde_d_ouverture`) : l'accès (42501), le verrou partagé de la validation, le compte verrouillé (deux clics concurrents se suivent), la forme (22023), puis, pour une
composition non vide, les refus ci-dessus et la conformité (22023, « le recomposer »). Une composition VIDE retire, sans
recomposer : un retrait n'écrit rien d'invérifié, et des lignes que la recomposition refuse désormais (une date d'ouverture
effacée, un relevé retiré) se retirent encore. Une ligne validée ne se retire pas (`garder_ecritures_validees`).

## 4. Son effet sur la banque, l'ouverture et la validation

- **La preuve du relevé et le 512 par compte** : le 512 de C au 31 décembre = S + ses mouvements = le solde du relevé ; l'écart de
  `banque-au-releve-retenue` tombe. Sous le 512 du principal (E avant `compte_propre_depuis`), la somme des soldes du 512 partagé
  fait le 512 reporté : le filet de la base (264) passe.
- **L'ouverture suivante** : C est tenu dans l'exercice de E (`ouvert_le` au plus tard le 31 décembre) ; quand il prend son 512
  propre le 1er janvier suivant, l'éclatement y passe son solde au relevé du 31 décembre, face au 512 du rôle qui le porte désormais
  (258, 261) : juste.
- **Avant la validation** (lot 3, `lib/prealablesValidation.ts`, aux mots de ce module) : un préalable BLOQUANT
  `soldes-d-ouverture-a-reprendre` quand, dans l'exercice, le solde d'un compte est à écrire, à réécrire ou à retirer, ou que ses
  lignes ne se recomposent plus ; `ouverture-sans-reprise` ne nomme plus un compte dont le geste porte l'ouverture.
  Un refus sans ligne écrite (`inconnu`, `plusieurs`) ne retient rien de plus : la couverture et le 31 décembre le disent déjà.
- **La base** ne refuse pas la validation d'un exercice au solde manquant (BANQUENEUF-Q4) : la retenue est d'écran, comme
  VALID-BANQUE-Q1 ; la base garantit l'écriture elle-même (sa composition au clic, sa garde, son exercice figé).

## 5. La préparée 69 `solde_d_ouverture_d_un_compte_ajoute` (20261222100000)

- `ecritures_brouillon.compte_bancaire_ajoute_id` (→ `comptes_bancaires`, sans action), son index ;
  `ecritures_brouillon_solde_d_ouverture_sans_autre_source` (les neuf sources d'hier nulles) ; les paires EN CLAIR envers les sources
  neuves en base (écriture libre, ouverture éclatée, sortie), et, sous condition, envers INV2, LIA2 et AFF2, au nom et au texte que
  celles-ci posent quand elles viennent après (amendées, leurs retours nommant la paire). Le retour de la sortie (n° 30) se refuse
  tant que la 69 est en base : sa paire lit `sortie_id`.
- `solde_d_ouverture_attendu(dossier, compte)` (aucun rôle de l'API) ; `ecrire_solde_d_ouverture(dossier, compte, lignes)` (le
  cabinet du dossier) ; `garder_ecriture_solde_d_ouverture` (une ligne de la source ne s'écrit, ne se modifie ni ne se retire que
  par sa fonction, la restauration du super-administrateur exceptée avant tout exercice validé ; le compte est du dossier).
- Ni table, ni policy, ni droit ouvert au client. La fonction du clic nomme la suppression des lignes qu'elle remplace : elle SE
  COLLE (l'outil la retient). Son retour retire la colonne : à coller, sur l'accord du cabinet, et refusé tant qu'une ligne la porte.
- **Un préalable au collage** : sa clé est la seconde entre le brouillon et les comptes bancaires, et PostgREST refuse alors un
  embarquement qui ne nomme pas sa relation (PGRST201). `agent-comptable` embarque le compte de l'ouverture éclatée depuis le
  brouillon (`lister_ecritures`) : il la nomme depuis le 22/12/2026 (`!ecritures_brouillon_ouverture_compte_bancaire`, le nom relevé
  sur la réplique égale à la production ; le faux PostgREST des Edge Functions lit l'indice), et il est redéployé AVANT la séance.
  L'application n'embarque rien entre ces deux tables.

## 6. Ce qui se dit avant le clic (lot 3, la carte « Comptes bancaires » de l'onglet Informations)

« Solde d'ouverture » sur la ligne d'un compte autre que le principal, l'état tiré de `etatDuSoldeDOuverture` : à écrire, à jour, à
réécrire, à retirer, retenu (le refus, aux mots de la base), figé. La confirmation nomme le jour, le relevé, le montant, le 512 et
le compte de l'exploitant, et dit ce qu'elle n'établit pas : « si cet argent vient d'un autre compte du dossier (un virement
interne), ou si le compte servait l'activité avant ce jour, ne pas l'écrire : importer ses relevés depuis le jour où il sert
l'activité, et dire ce jour dans sa fiche ».

## 7. Les lots

1. **Fait (22/12/2026)** : cette conception ; le module ; la préparée 69, son retour, son essai, son entrée au tableau ; INV2, LIA2
   et AFF2 amendées, avec leurs retours et celui de la 30 ; le drapeau baissé (une feuille, `lib/soldeDOuvertureDrapeau.ts`) ; la
   relation au graphe de la sauvegarde derrière lui ; « Retirer ce compte » qui compte la clé neuve (lue sous le drapeau) ;
   l'embarquement nommé de l'assistant.
2. L'assistant redéployé, sa jumelle `SOLDE_D_OUVERTURE_PREVU` BAISSÉE (sa relation nommée : sans elle, la seconde clé de la 69
   rend son embarquement ambigu, PGRST201) ; puis la préparée collée par le cabinet (fiche BANQUENEUF-migration), rangée dans
   l'export, les trois contrôles (la colonne est jugée à part par le bloc PIÈCES DE VENTE, comme l'ouverture éclatée).
3. Sous le drapeau : la lecture (la colonne demandée avec le brouillon), le FEC et la numérotation (sans eux, une ligne de la source
   reste hors de la numérotation et `valider_exercice` refuse), la piste d'audit, le préalable, la carte (faits le 24/12/2026), l'assistant (sa copie, faite le 24/12/2026 : levée,
   `lister_ecritures` lit la colonne et nomme la ligne par sa date et son montant) ;
   « Retirer ce compte » (MCB6-Q1) dit avant le clic qu'un compte dont le solde d'ouverture est écrit ne se retire pas (la clé, sans
   action, le refuse en 23503) : retirer d'abord ce solde (une composition vide), s'il n'est pas validé.
4. Le drapeau levé dans le commit qui range la migration, l'assistant redéployé.

## 8. Questions au cabinet

- **BANQUENEUF-Q1** — le compte principal entré après une année validée sans relevé : hors du geste (recommandé : (A), hors du geste,
  la balance reprise ou les soldes reportés portent le principal).
- **BANQUENEUF-Q2** — un dossier en engagement, ou une société : la contrepartie (recommandé : (A), refuser pour l'instant).
- **BANQUENEUF-Q3** — le jour d'entrée : la date d'ouverture déclarée du compte, et un relevé qui commence ce jour-là (recommandé : (A)).
- **BANQUENEUF-Q4** — un filet en base à la validation, comme MCB5G-Q2 (recommandé : (B), pas maintenant).
- **BANQUENEUF-Q5** — figer la date d'ouverture d'un compte dont le solde d'ouverture est validé (recommandé : (A), plus tard, dans
  le lot de la carte).

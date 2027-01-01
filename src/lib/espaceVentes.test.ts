import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { avisDeLaRelanceDUneFactureDejaPayee } from './factureDejaPayee'
import {
  FENETRE_RETENUE_APRES_UNE_COUPURE, MOTS_DU_CABINET, MOTS_REECRITS_CLIENT, REECRITURES_CLIENT, droitsVentesDeLaBase, refusDUnGesteDesVentes, lireLesDroitsVentes, mesVentesOuvertes, motsDuCabinet, pourLEspace,
  pourLEspaceSiTexte,
} from './espaceVentes'
import {
  LIBELLE_DESCRIPTION_ARTICLE, LIBELLE_DESCRIPTION_ARTICLE_CLIENT, LIBELLE_DESIGNATION_ARTICLE, LIBELLE_DESIGNATION_ARTICLE_CLIENT,
  LIBELLE_MOTIF_AVOIR, LIBELLE_MOTIF_AVOIR_CLIENT, LIBELLE_MOTIF_CONTRE_PASSATION, LIBELLE_MOTIF_CONTRE_PASSATION_CLIENT,
  LIBELLE_NOTE_DECLARATION, LIBELLE_NOTE_DECLARATION_CLIENT, LIBELLE_NOTES_DEVIS, LIBELLE_NOTES_DEVIS_CLIENT, LIBELLE_NOTES_FACTURE, LIBELLE_NOTES_FACTURE_CLIENT,
  LIBELLE_PLATEFORME_ADRESSE, LIBELLE_PLATEFORME_ADRESSE_CLIENT,
  LIBELLE_ADRESSE_CONTACT, LIBELLE_ADRESSE_CONTACT_CLIENT, LIBELLE_NOM_CONTACT, LIBELLE_NOM_CONTACT_CLIENT,
  LIBELLE_OBSERVATIONS_CONTACT, LIBELLE_OBSERVATIONS_CONTACT_CLIENT,
} from './droitsAcces'
import { REFUS_ENREGISTREMENT_CONTACT, REFUS_REPRISE_CONTACT } from './contacts'
import { manqueMentionTva, motifExoneration, refusDeLaMentionTva, refusTauxPositif } from './statutTva'
import { REFUS_SANS_PENALITES, retenueIllisible, retenueMandataireIllisible } from './mentionsFigeesVue'
import { REFUS_CII_FIGES, REFUS_CII_FIGE_ARTICLE_EXONERE_SANS_NUMERO, refusEmission } from './factureCii'
import { refusDesMentions, saisieDesMentions } from './mentionsFacture'
import {
  REFUS_CLASSEMENT, REFUS_CONTRE_PASSATION, REFUS_DECLARATION, REFUS_ENREGISTREMENT, REFUS_ENREGISTREMENT_DES_REPRISES,
  REFUS_ESPECES_SUR_UN_CREDIT, REFUS_REPRISE_NON_LUE,
  REFUS_GARDE_FRONTIERE, REFUS_RETRAIT, obligationEncaissee,
} from './encaissementsFactures'
import { bilanDuReleve, refusDuReleve, verificationAvantDeclaration } from './statutsLus'
import { libelleCanal, libelleCourtCanal } from './transmissionsFactures'
import { REFUS_DECLARATION_ADRESSE } from './adressesReception'
import { REFUS_VALIDATION_SOURCE } from './sourceDeLaVente'
import { REFUS_DE_LA_VALIDATION } from './validationDeLaFacture'
import { REFUS_ACOMPTE, preparerAcompte } from './acompteDevis'
import { REFUS_SOLDE_ACOMPTE_EN_BROUILLON } from './acomptesDuDevis'
import { LIGNES_D_ACOMPTE_FIGEES } from './acomptesDesFactures'
import type { ReleveStatuts } from './receptionPlateforme'
import { donnees, ligne } from '../test/facturesCii'
import { derniereDefinitionSql } from '../test/schema'

// L'ESPACE QUI REGARDE LES VENTES (espace client, étape P4a). Ce que ces cas gardent : chaque phrase que le module réécrit
// pour le client est bien celle que son module PRODUIT aujourd'hui — une phrase changée à la source ne se réécrirait plus,
// en silence — ; sa réécriture ne porte plus aucune forme du cabinet ; le garde des mots voit ces formes et ne voit pas
// « le client » qui désigne l'acheteur ; les cases relues à la base tombent du côté fermé.

const RELEVE: ReleveStatuts = {
  hote: 'flux.plateforme-fictive.fr', version: 'v1', depuis: null, issues: [],
  ecartes: { autre_flux: 0, illisible: 0, format: 0, statut_inconnu: 0, doublons: 0 }, en_attente: 0, en_erreur: 0,
  reportes: 0, complete: false, motif: 'le délai de la fonction', cycle_vie_depuis: null, cycle_vie_lu_le: null, erreur_reprise: null,
}

// Chaque phrase réécrite, telle que son module la produit : le texte où elle doit figurer.
const PRODUITES: Record<string, () => string> = {
  'motifExoneration, statut à préciser': () => motifExoneration(null, null).refus ?? '',
  'motifExoneration, exonéré sans article': () => motifExoneration('exonere', null).refus ?? '',
  'motifExoneration, redevable sans article': () => motifExoneration('redevable', null).refus ?? '',
  'refusTauxPositif, franchise': () => refusTauxPositif('franchise', 20) ?? '',
  'manqueMentionTva, statut à préciser': () => manqueMentionTva(null, null) ?? '',
  'manqueMentionTva, exonéré sans article': () => manqueMentionTva('exonere', null) ?? '',
  'refusEmission, règle G1.47': () => refusEmission(donnees({
    lignes: [ligne({ taux_tva: 0 })], vendeur: { statutTva: 'franchise', numeroTva: null },
  })).join(' '),
  'refusDuCii, une facture ou un avoir figés (cii#1, jourb-14#1, jourb-16#1, jourb-16#2)': () => Object.values(REFUS_CII_FIGES)
    .flatMap((p) => [p.facture, p.avoir]).concat(REFUS_CII_FIGE_ARTICLE_EXONERE_SANS_NUMERO).join('\n'),
  'obligationEncaissee, statut à préciser': () => obligationEncaissee({
    id: 'f1', statut: 'validee', type: 'facture', date_emission: '2027-10-01', type_client: 'assujetti',
    nature_operation: 'services', option_debits: false,
  }, [{ facture_id: 'f1', taux_tva: 20 }], null).raison,
  'refusDuReleve, identifiants refusés': () => refusDuReleve('Refusé.', { identifiants_refuses: true, acces_refuse: false }),
  'refusDuReleve, accès refusé': () => refusDuReleve('Refusé.', { identifiants_refuses: false, acces_refuse: true }),
  'bilanDuReleve, relevé incomplet': () => bilanDuReleve(RELEVE, new Map(), (d) => d).incomplet ?? '',
  'verificationAvantDeclaration, aucune plateforme': () => {
    const v = verificationAvantDeclaration('flux.plateforme-fictive.fr', [], null, null, (d) => d)
    return v.etat === 'refusee' ? '' : v.texte
  },
  // Les refus du formulaire d'une facture et de l'avoir, vouvoyés au cabinet depuis la relecture du parcours du praticien
  // (NEUF4-Q1 (A)) : le client les lit tutoyés.
  'refusDeLaMentionTva, absente et franchise hors statut': () => [refusDeLaMentionTva('X', false), refusDeLaMentionTva(null, true)].join('\n'),
  'REFUS_SANS_PENALITES, retenueIllisible, retenueMandataireIllisible': () => [REFUS_SANS_PENALITES, retenueIllisible(null),
    retenueMandataireIllisible('m')].join('\n'),
  'libelleCanal': () => libelleCanal({ canal: 'plateforme', hote: 'flux.plateforme-fictive.fr' }),
  'libelleCourtCanal': () => libelleCourtCanal({ canal: 'plateforme' }),
  // Les refus de la déclaration d'une adresse de réception (étape A6b1) : les dix-neuf messages de la base, tels que le module
  // les dit ; deux nomment « le dossier ».
  'REFUS_DECLARATION_ADRESSE': () => REFUS_DECLARATION_ADRESSE.map((r) => r.modele).join('\n'),
  // Les refus du fichier des clients (étape A4b1) : les vingt-sept messages d'`enregistrer_contact` et les six de
  // `reprendre_contact`, tels que le module les dit ; les deux de la règle des soins nomment « un dossier » et « ses patients ».
  'REFUS_ENREGISTREMENT_CONTACT, REFUS_REPRISE_CONTACT': () => [...REFUS_ENREGISTREMENT_CONTACT, ...REFUS_REPRISE_CONTACT]
    .map((r) => r.modele).join('\n'),
  // Les refus des quatre fonctions des encaissements que la fenêtre dit au client (étape VF5b), tels que le module les dit :
  // trois nomment ce que le cabinet seul fait, ou vouvoient.
  'REFUS_ENREGISTREMENT, REFUS_RETRAIT, REFUS_CONTRE_PASSATION, REFUS_DECLARATION': () => [
    ...REFUS_ENREGISTREMENT, ...REFUS_RETRAIT, ...REFUS_CONTRE_PASSATION, ...REFUS_DECLARATION,
  ].map((r) => r.modele).join('\n'),
  // Les quatre refus d'`enregistrer_encaissement` pour une facture reprise (A8b, dits par le module depuis A8c, le drapeau
  // `FACTURES_IMPORTEES_PREVUES` levé) et le refus de l'écran sans sa reprise lue : aucun ne nomme ce que le cabinet seul fait.
  'REFUS_ENREGISTREMENT_DES_REPRISES, REFUS_REPRISE_NON_LUE': () => [...REFUS_ENREGISTREMENT_DES_REPRISES, REFUS_REPRISE_NON_LUE]
    .map((r) => r.modele).join('\n'),
  // Le refus du rang 7 du classement (le virement mixte, étape VF5h), que la fenêtre cite au client quand son geste
  // laisserait un mouvement inclassable : il vouvoie, et nomme ce que le cabinet seul fait.
  'REFUS_CLASSEMENT, rang 7': () => REFUS_CLASSEMENT.find((r) => r.cle === 'exemplaire_a_designer')?.modele ?? '',
  // Les refus de la validation d'une facture source que le formulaire dit au client avant le clic (étape VF8c) : deux nomment
  // « un dossier ».
  'REFUS_VALIDATION_SOURCE': () => REFUS_VALIDATION_SOURCE.map((r) => r.modele).join('\n'),
  // Les deux refus de la garde des factures qu'un accès « Ventes » reçoit seul (la correction de la facture, reprise pour
  // FACTURE-Q1 ; FACTURE-Q2), dits avant le clic par le formulaire et rendus par la base : ils nomment « le dossier » et
  // « le cabinet ».
  'REFUS_DE_LA_VALIDATION, rangs 14 et 15': () => REFUS_DE_LA_VALIDATION.filter((r) => r.rang <= 15).map((r) => r.modele).join('\n'),
  // Les refus de l'acompte d'un devis et de sa finale (étape P5b5a), tels que les modules les disent : trois vouvoient — dont
  // celui de la TVA négative (P5B-Q5), produit sur trois lignes de 10,02 € à 20 % et un acompte de 99,9 %.
  'REFUS_ACOMPTE, refusDeTvaNegative, REFUS_SOLDE_ACOMPTE_EN_BROUILLON': () => {
    const tva = preparerAcompte({
      numeroDevis: 'D2026-0001',
      lignesDevis: [1, 2, 3].map(() => ({ designation: 'Prestation', quantite: 1, prix_unitaire_ht: 10.02, taux_tva: 20 })),
      acomptesValides: [],
      demande: { mode: 'pourcentage', pourcentage: 99.9 },
      etat: { accepte: true, finaleActive: false, acompteEnBrouillon: false, mode: 'tresorerie' },
    })
    return [...Object.values(REFUS_ACOMPTE), tva.ok ? '' : tva.refus, REFUS_SOLDE_ACOMPTE_EN_BROUILLON].join('\n')
  },
  // L'onglet des factures (étape P5b5b) : la note des lignes d'un brouillon d'acompte, aux mots de la base.
  'LIGNES_D_ACOMPTE_FIGEES': () => LIGNES_D_ACOMPTE_FIGEES,
  // La fenêtre d'un devis retenue après une coupure (DEVQ-1 (B)).
  'FENETRE_RETENUE_APRES_UNE_COUPURE': () => FENETRE_RETENUE_APRES_UNE_COUPURE,
  // La fenêtre de relance d'une facture dite déjà payée (MANQ2Q1-Q7 (A)) : vouvoyée au cabinet.
  'avisDeLaRelanceDUneFactureDejaPayee': () => avisDeLaRelanceDUneFactureDejaPayee({ type: 'facture', deja_payee: true }) ?? '',
  // Les messages d'un module qui appelle le client Supabase : lus dans sa source, que ce test n'importe pas.

  // VOC-Q1 (A) : les phrases d'écran réécrites pour le client, lues dans la source de leur écran.
  // Un geste des ventes parti sans réponse (relecture adverse des ventes, 12/12/2026) : la coupure du navigateur de l'iPhone.
  'refusDUnGesteDesVentes, connexion coupée': () => refusDUnGesteDesVentes({ message: 'TypeError: Load failed' }, 'repli'),
  // sql-13#1 : le refus de `fixer_echeance_piece` sur une pièce qu'une écriture validée cite, tel que la base le rend (l'année posée).
  'fixer_echeance_piece, écriture validée (base)': () => {
    const refus = /raise exception '(Cette pièce porte une écriture validée[^']*(?:''[^']*)*)', v_annee/.exec(derniereDefinitionSql('fixer_echeance_piece'))
    expect(refus, 'le refus de la pièce figée').not.toBeNull()
    return refus![1].replace(/''/g, "'").replace('%', '2025')
  },
  'ReglementsSection (source)': () => readFileSync(resolve(process.cwd(), 'src/pages/dossier/ReglementsSection.tsx'), 'utf8'),
  'FacturesTab (source)': () => readFileSync(resolve(process.cwd(), 'src/pages/dossier/FacturesTab.tsx'), 'utf8'),
  'receptionPlateforme (source)': () => readFileSync(resolve(process.cwd(), 'src/lib/receptionPlateforme.ts'), 'utf8'),
  // Les refus de la fonction que la liaison du client rencontre (étape P4b) : lus dans sa source, au caractère près.
  // Le relevé des impératifs (12/12/2026) : les textes du cabinet vouvoyés que ces écrans et ces modules disent aussi au client.
  'EncaissementsFactureModal (source)': () => readFileSync(resolve(process.cwd(), 'src/pages/dossier/EncaissementsFactureModal.tsx'), 'utf8'),
  'adressesReceptionEcriture (source)': () => readFileSync(resolve(process.cwd(), 'src/lib/adressesReceptionEcriture.ts'), 'utf8'),
  'parametresFacturationEcriture (source)': () => readFileSync(resolve(process.cwd(), 'src/lib/parametresFacturationEcriture.ts'), 'utf8'),
  'plateforme-agreee (source)': () => readFileSync(resolve(process.cwd(), 'supabase/functions/plateforme-agreee/index.ts'), 'utf8'),
}

describe('les réécritures du client', () => {
  it('chaque phrase réécrite est produite telle quelle par son module', () => {
    const produit = Object.values(PRODUITES).map((f) => f()).join('\n')
    for (const { de } of REECRITURES_CLIENT) expect(produit, de).toContain(de)
  })

  it('chaque texte produit, lu par le client, ne porte plus aucune forme du cabinet, et a changé', () => {
    for (const [nom, produire] of Object.entries(PRODUITES)) {
      if (nom.endsWith('(source)')) continue
      const texte = produire()
      const client = pourLEspace('client', texte)
      expect(motsDuCabinet(client), `${nom} : ${client}`).toEqual([])
      expect(client, nom).not.toBe(texte)
    }
    const message = 'La connexion à la plateforme du client n’a pas pu être lue.'
    expect(pourLEspace('client', message)).toBe('La connexion à ta plateforme n’a pas pu être lue.')
  })

  // jourb-14#1, jourb-16#1, jourb-16#2 : la facture ou l'avoir figés se lisent au client sous leur cause, réécrits en entier ; le refus
  // G1.47 garde sa condition, et ne dit pas que le statut reste à préciser — il est connu.
  it('une facture ou un avoir figés : chaque phrase se réécrit en entier, la condition de la règle G1.47 gardée', () => {
    for (const [cle, p] of Object.entries(REFUS_CII_FIGES)) {
      for (const phrase of [p.facture, p.avoir]) {
        const vers = REECRITURES_CLIENT.find((r) => r.de === phrase)?.vers
        expect(vers, `${cle} : ${phrase}`).toBeDefined()
        expect(pourLEspace('client', phrase)).toBe(vers)
      }
    }
    const g147 = pourLEspace('client', REFUS_CII_FIGES.g147.facture)
    expect(g147).not.toMatch(/précisé ton statut/)
    expect(g147).toMatch(/si elle n’en a pas, rien ne la fera partir par la plateforme/)
    expect(pourLEspace('client', REFUS_CII_FIGES.g147.avoir)).not.toMatch(/un avoir/)
  })

  // Ce que `plateforme-agreee` répond aux gestes de la liaison que le client fait depuis l'étape P4b — relier, tester,
  // relire les statuts —, tel qu'il s'affiche une fois les morceaux de la source assemblés et les valeurs posées. Chaque
  // `de` est confronté à la source plus haut ; ces phrases-ci gardent que leur assemblage, lu par le client, est le sien.
  it.each([
    'Donnez à la plateforme un nom de 1 à 80 caractères.',
    'Une adresse change : ressaisissez le secret, qui ne part jamais vers une adresse pour laquelle il n\'a pas été saisi.',
    'L\'identifiant du cabinet chez la plateforme est vide, trop long ou porte un caractère invisible.',
    'La plateforme refuse la portée demandée : vérifiez-la, ou laissez-la vide.',
    'La plateforme ne connaît pas l\'adresse des jetons (404) : vérifiez-la.',
    'La plateforme n\'a pas répondu à temps (jeton). Réessayez dans un instant.',
    'La plateforme limite le nombre d\'appels (flux) : réessayez dans un instant.',
    'La plateforme refuse l\'accès (flux, 403) : l\'identité ouverte au cabinet n\'a pas les droits de lecture des flux de '
      + 'cette entreprise, ou l\'organisation est à préciser.',
    'La plateforme ne connaît pas cette route (flux, 404) : vérifiez l\'adresse du service des flux, qui s\'arrête avant « /v1 ».',
    'La lecture des statuts s\'est interrompue : réessayez.',
    'La transmission a changé entre-temps : rechargez la page.',
    'Cette facture a déjà une transmission en cours ou faite : suivez-la plutôt que de la renvoyer.',
  ])('« %s » : le client la lit tutoyée, sans « le cabinet » pour qui la lit', (phrase) => {
    const client = pourLEspace('client', phrase)
    expect(client).not.toBe(phrase)
    expect(motsDuCabinet(client), client).toEqual([])
    expect(client).not.toMatch(/\bau cabinet\b|\bdu cabinet\b/)
    expect(pourLEspace('cabinet', phrase)).toBe(phrase)
  })

  // Les refus des encaissements que la fenêtre dit au client (étape VF5b) : le classement d'un mouvement, c'est son cabinet
  // qui le retire ; une contre-passation, c'est lui qui la retire, tutoyé.
  it.each([
    [
      REFUS_ENREGISTREMENT.find((r) => r.cle === 'mouvement_classe')?.modele,
      "Ce mouvement est déjà classé : l'encaissement d'une facture source de sa vente ne cite qu'un mouvement que rien ne classe encore — ton cabinet retire d'abord ce classement.",
    ],
    [
      REFUS_RETRAIT.find((r) => r.cle === 'mouvement_classe')?.modele,
      "Le mouvement dont dépend cet encaissement est classé : ton cabinet retire d'abord ce classement.",
    ],
    [
      REFUS_CONTRE_PASSATION.find((r) => r.cle === 'mouvement_encaissement_classe')?.modele,
      "Le mouvement de l'encaissement annulé est classé par ses encaissements : l’annulation cite le débit qui défait l'encaissement, ou ton cabinet retire d'abord ce classement.",
    ],
    [
      REFUS_RETRAIT.find((r) => r.cle === 'annule')?.modele,
      "Cet encaissement est déjà annulé : retire d'abord cette annulation.",
    ],
    // Les refus du registre pour la facture d'avant d'un virement mixte (étape VF5h2) : ce classement aussi, c'est son
    // cabinet qui le retire.
    [
      REFUS_ENREGISTREMENT.find((r) => r.cle === 'mouvement_classe_facture_d_avant')?.modele,
      "Ce mouvement est déjà classé par ses encaissements : l'encaissement d'une facture qui n'est pas la source de sa vente ne s'y ajoute plus — ton cabinet retire d'abord ce classement.",
    ],
    [
      REFUS_RETRAIT.find((r) => r.cle === 'mouvement_classe_facture_d_avant')?.modele,
      "Le mouvement dont dépend cet encaissement est classé par ses encaissements : ton cabinet retire d'abord ce classement.",
    ],
    [
      REFUS_CONTRE_PASSATION.find((r) => r.cle === 'mouvement_encaissement_classe_facture_d_avant')?.modele,
      "Le mouvement de l'encaissement annulé est classé par ses encaissements : ton cabinet retire d'abord ce classement.",
    ],
    // Le virement mixte (étape VF5h) : l'exemplaire d'une facture, c'est son cabinet qui le désigne.
    [
      REFUS_CLASSEMENT.find((r) => r.cle === 'exemplaire_a_designer')?.modele,
      "Ton cabinet doit d'abord désigner l'exemplaire de la facture % : ce mouvement porte aussi son encaissement, et cette facture, qui n'est pas la source de sa vente, se compte par une seule pièce validée.",
    ],
  ])('le client lit « %s » sous ses mots', (cabinet, client) => {
    expect(pourLEspace('client', cabinet ?? '')).toBe(client)
    expect(pourLEspace('cabinet', cabinet ?? '')).toBe(cabinet)
  })

  // La garde de la frontière des encaissements (étape VF7a) : ses fonctions atteignent l'un de ses refus (un mouvement figé
  // cité — supabase/essais/ventesFacturees.sql, 148b), et toutes ses phrases peuvent remonter jusqu'à lui par une erreur.
  // Elles se lisent telles quelles : ni le cabinet, ni un onglet, ni le vouvoiement — aucune réécriture n'y touche.
  // VOC-Q1 (A) : trois de ses phrases disent « contre-passation » : le client les lit « annulation », les autres telles quelles.
  it.each(REFUS_GARDE_FRONTIERE.map((r) => [r.cle, r.modele.replace('%', 'L\'exercice 2025 est validé')]))(
    'la garde de la frontière (%s) : le client la lit sans mot du cabinet', (_cle, phrase) => {
      const client = pourLEspace('client', phrase)
      expect(motsDuCabinet(client), client).toEqual([])
      if (!/contre-pass/i.test(phrase)) expect(client).toBe(phrase)
    })

  // La garde des espèces (la caisse, étape C6) : la fenêtre du client « Ventes » et « Banque » dit son refus avant le clic,
  // et la base le rendrait après une écriture concurrente. Il se lit tel quel : ni le cabinet, ni un onglet, ni le vouvoiement.
  it('la garde des espèces : le client la lit telle quelle', () => {
    const phrase = REFUS_ESPECES_SUR_UN_CREDIT.modele
    expect(motsDuCabinet(phrase), phrase).toEqual([])
    expect(pourLEspace('client', phrase)).toBe(phrase)
  })

  it('le texte du cabinet reste le sien, au caractère près', () => {

    for (const produire of Object.values(PRODUITES)) {
      const texte = produire()
      expect(pourLEspace('cabinet', texte)).toBe(texte)
    }
  })

  it('sql-13#1 : le refus de l’échéance d’une facture d’achat figée ne nomme au client ni l’écriture ni l’exercice', () => {
    const client = pourLEspace('client', PRODUITES['fixer_echeance_piece, écriture validée (base)']())
    expect(client).toBe('Ton cabinet a clos l’année 2025 : l’échéance de cette facture ne change plus.')
    expect(client).not.toMatch(/écriture|exercice/)
  })

  it('chaque réécriture est tutoyée et ne nomme ni onglet ni « client » titulaire', () => {
    for (const { de, vers } of REECRITURES_CLIENT) {
      expect(motsDuCabinet(vers), vers).toEqual([])
      expect(vers).not.toBe(de)
    }
  })

  it('le statut de TVA à préciser se dit avec la phrase de la conception', () => {
    expect(pourLEspace('client', motifExoneration(null, null).refus ?? ''))
      .toBe('Ton cabinet doit d’abord préciser ton statut de TVA : tes factures ne peuvent pas partir.')
  })

  it('VOC-Q1 (A) : la phrase des règlements et la pastille du cycle de vie, dans les mots du client', () => {
    const phrase = 'Tous les encaissements de tes factures, contre-passations et retirés compris, tels que le registre les garde. '
      + 'Une ligne ouvre la fenêtre « Encaissements » de sa facture, où tu enregistres, retires, contre-passes ou déclares : '
      + 'cette liste n’écrit rien.'
    const client = pourLEspace('client', phrase)
    expect(client).toBe('Tous les encaissements de tes factures, y compris ceux que tu as retirés ou annulés. Une ligne ouvre la '
      + 'fenêtre « Encaissements » de sa facture, où tu enregistres, retires, annules ou déclares : cette liste n’écrit rien.')
    expect(motsDuCabinet(client)).toEqual([])
    expect(motsDuCabinet(phrase).map((m) => m.split(' : ')[0])).toContain('le registre')
    expect(pourLEspace('client', 'Cycle de vie · Encaissée')).toBe('Sur ta plateforme · Encaissée')
    expect(pourLEspace('cabinet', 'Cycle de vie · Encaissée')).toBe('Cycle de vie · Encaissée')
  })

  it('VOC-Q1 (A) : « contre-passation » et « contre-passer » se lisent « annulation » et « annuler », élisions et accords soignés', () => {
    const lit = (t: string) => pourLEspace('client', t)
    expect(lit('Sera écrite au registre une contre-passation datée du 01/02/2027 : 10 €.')).toBe('Sera enregistrée une annulation datée du 01/02/2027 : 10 €.')
    expect(lit('Ni lui ni sa contre-passation ne se déclarent. La contre-passation cite le débit.')).toBe('Ni lui ni son annulation ne se déclarent. L’annulation cite le débit.')
    expect(lit('il se contre-passe en citant ce débit ; contre-passer le garde')).toBe('il s’annule en citant ce débit ; annuler le garde')
    expect(lit('Un encaissement déclaré ne se retire pas : il s’annule par une contre-passation de montant opposé.')).toContain('par une annulation de montant')
    expect(lit('Enregistrer la contre-passation')).toBe('Enregistrer l’annulation')
    expect(lit('Contre-passation enregistrée')).toBe('Annulation enregistrée')
    expect(lit('Contre-passé')).toBe('Annulé')
    expect(lit('à la place de contre-passer, des contre-passations')).toBe('à la place d’annuler, des annulations')
    expect(lit('la base ne le contre-passe qu’en')).toBe('la base ne l’annule qu’en')
    // Formes latentes : « qui la contre-passe » ne devient pas « qui la annule ».
    expect(lit('le cabinet qui la contre-passe')).toBe('le cabinet qui l’annule')
    expect(lit('La contre-passe qui suit')).toBe('L’annule qui suit')
    expect(lit('qu’elle le contre-passe et la contre-passation')).toBe('qu’elle l’annule et l’annulation')
    expect(pourLEspace('cabinet', 'Contre-passer sa contre-passation')).toBe('Contre-passer sa contre-passation')
  })

  it('VOC-Q1 (A) : aucun refus des encaissements ne dit « contre-pass… » au client', () => {
    for (const refus of [...REFUS_ENREGISTREMENT, ...REFUS_RETRAIT, ...REFUS_CONTRE_PASSATION, ...REFUS_CLASSEMENT]) {
      const client = pourLEspace('client', refus.modele)
      expect(client, refus.cle).not.toMatch(/contre-pass/i)
      expect(motsDuCabinet(client), client).toEqual([])
    }
  })

  it('VOC-Q1 (A) : « non-assujetti » se lit « non soumis à la TVA », et le garde refuse l’ancienne forme', () => {
    const lit = (t: string) => pourLEspace('client', t)
    expect(lit('un particulier, ou un autre non-assujetti')).toBe('un particulier, ou un client non soumis à la TVA')
    expect(lit('un non-assujetti qui a son SIREN n’est pas un particulier')).toBe('un client non soumis à la TVA qui a son SIREN n’est pas un particulier')
    expect(motsDuCabinet('un particulier, ou un autre non-assujetti').map((m) => m.split(' : ')[0])).toContain('non-assujetti')
    expect(motsDuCabinet('Cet encaissement se contre-passe').map((m) => m.split(' : ')[0])).toContain('contre-passer')
    expect(motsDuCabinet('une adresse (SIREN_SIRET), chez').map((m) => m.split(' : ')[0])).toContain('la maille de l’annuaire')
    expect(motsDuCabinet('SIREN, SIREN_SIRET ou SIREN_suffixe').map((m) => m.split(' : ')[0])).toContain('la maille de l’annuaire')
    expect(motsDuCabinet('n° SIREN, ou l’adresse que ton client t’a donnée')).toEqual([])
  })

  it('VOC-Q1 (A) : chaque mot réécrit change le texte, et ce que le client lit n’a plus aucune forme du cabinet', () => {
    for (const { de, vers } of MOTS_REECRITS_CLIENT) {
      expect(vers).not.toBe(de)
      expect(motsDuCabinet(vers), vers).toEqual([])
    }
  })

  // Relecture du 05/12/2026 : les mots à mot réécrivaient aussi des phrases que la liste des phrases ne prenait pas d'abord.
  it('VOC-Q1 (A), relecture : l’encaissement déjà annulé ne se lit pas « annulé par une annulation »', () => {
    const phrase = REFUS_CONTRE_PASSATION.find((r) => r.cle === 'deja_contre_passe')?.modele
    expect(phrase).toBe('Cet encaissement est déjà annulé par une contre-passation.')
    expect(pourLEspace('client', phrase!)).toBe('Cet encaissement est déjà annulé.')
  })

  it('VOC-Q1 (A), relecture : la FORME d’une adresse électronique n’est pas sa maille — « SIREN_SIRET_code de routage » ne devient pas « un établissement_code de routage »', () => {
    const forme = refusDesMentions({ ...saisieDesMentions(null), typeClient: 'assujetti', adresseElectronique: '123 456' }, '', 'facture')
      .find((r) => r.startsWith('L’adresse de facturation électronique'))
    expect(forme).toBeDefined()
    const client = pourLEspace('client', forme!)
    expect(client).toBe('L’adresse de facturation électronique s’écrit comme l’annuaire la publie : le n° SIREN de ton client, seul ou '
      + 'suivi de « _ » et d’un SIRET (puis, s’il y a lieu, de « _ » et d’un code de routage), ou de « _ » et d’un suffixe, sans '
      + 'espace ni accent.')
    expect(motsDuCabinet(client)).toEqual([])
    const cii = 'L’adresse de facturation électronique du client n’a pas la forme que l’annuaire publie : SIREN, SIREN_SIRET ou SIREN_suffixe.'
    expect(readFileSync(resolve(__dirname, 'factureCii.ts'), 'utf8')).toContain(cii)
    expect(pourLEspace('client', cii)).toBe('L’adresse de facturation électronique du client n’a pas la forme que l’annuaire publie : le '
      + 'n° SIREN de ton client, seul ou suivi de « _ » et d’un SIRET, ou de « _ » et d’un suffixe.')
  })

  it('un texte absent reste absent', () => {
    expect(pourLEspaceSiTexte('client', null)).toBeNull()
    expect(pourLEspaceSiTexte('cabinet', null)).toBeNull()
    expect(pourLEspaceSiTexte('client', 'Refusé par la plateforme du client.')).toBe('Refusé par ta plateforme.')
  })
})

describe('le garde des mots', () => {
  it.each([
    ['Choisis-le dans l’onglet TVA du dossier.', 'un onglet'],
    ['Rouvre l’onglet Factures.', 'un onglet'],
    ['Statuts lus sur la plateforme du client', 'la plateforme du client'],
    ['Plateforme du client : Plateforme fictive', 'la plateforme du client'],
    ['par une plateforme agréée du client', 'la plateforme du client'],
    ['celle du client, reliée ailleurs', 'celle du client'],
    ['Demandez au client d’ouvrir au cabinet le droit.', 'demander au client'],
    ['demandez-en de nouveaux au client, puis', 'demander au client'],
    ['Notes (mais le client qui porte la case « Ventes » les lit)', 'le client qui porte la case'],
    ['le cabinet ou le client y saisit le statut', 'le cabinet ou le client'],
    ['Vous déclarez avoir saisi', 'le vouvoiement'],
    ['Saisissez d’abord sur la plateforme', 'le vouvoiement'],
    ['reliez-la ici', 'le vouvoiement'],
    ['ne gardez qu’une pièce', 'le vouvoiement'],
    ['Tous les encaissements, tels que le registre les garde.', 'le registre'],
    ['Cycle de vie · Encaissée', 'le cycle de vie'],
  ])('voit « %s » (%s)', (texte, forme) => {
    expect(motsDuCabinet(texte).map((m) => m.split(' : ')[0])).toContain(forme)
  })

  it.each([
    'Le SIREN du client manque ou ne passe pas sa clé de contrôle.',
    'Si elle y est et qu’elle repart, le client la recevra deux fois.',
    'un montant à rendre au client se fait par un avoir.',
    'L’adresse du client manque.',
    'Ton cabinet doit d’abord préciser ton statut de TVA.',
    'Tu déclares avoir saisi sur ta plateforme, chez toi, assez tôt.',
    'Le client est une entreprise établie en France.',
  ])('laisse « %s »', (texte) => {
    expect(motsDuCabinet(texte)).toEqual([])
  })

  it('chaque forme a un nom, et l’extrait cité porte la forme', () => {
    for (const { nom, motif } of MOTS_DU_CABINET) {
      expect(nom).not.toBe('')
      expect(motif.flags).toContain('i')
    }
    expect(motsDuCabinet('Une phrase qui renvoie à l’onglet Justificatifs du dossier.')[0]).toContain('onglet Justificatifs')
  })
})

describe('les libellés des textes que le client écrit', () => {
  it.each([
    [LIBELLE_NOTES_FACTURE, LIBELLE_NOTES_FACTURE_CLIENT],
    [LIBELLE_NOTES_DEVIS, LIBELLE_NOTES_DEVIS_CLIENT],
    [LIBELLE_MOTIF_AVOIR, LIBELLE_MOTIF_AVOIR_CLIENT],
    [LIBELLE_MOTIF_CONTRE_PASSATION, LIBELLE_MOTIF_CONTRE_PASSATION_CLIENT],
    [LIBELLE_NOTE_DECLARATION, LIBELLE_NOTE_DECLARATION_CLIENT],
    [LIBELLE_DESIGNATION_ARTICLE, LIBELLE_DESIGNATION_ARTICLE_CLIENT],
    [LIBELLE_DESCRIPTION_ARTICLE, LIBELLE_DESCRIPTION_ARTICLE_CLIENT],
    [LIBELLE_PLATEFORME_ADRESSE, LIBELLE_PLATEFORME_ADRESSE_CLIENT],
    [LIBELLE_NOM_CONTACT, LIBELLE_NOM_CONTACT_CLIENT],
    [LIBELLE_ADRESSE_CONTACT, LIBELLE_ADRESSE_CONTACT_CLIENT],
    [LIBELLE_OBSERVATIONS_CONTACT, LIBELLE_OBSERVATIONS_CONTACT_CLIENT],
  ])('« %s » se dit au client : ton cabinet le lit aussi', (cabinet, client) => {
    expect(motsDuCabinet(cabinet).length).toBeGreaterThan(0)
    expect(motsDuCabinet(client)).toEqual([])
    expect(client).toMatch(/ton cabinet (les |le |la )?lit aussi/)
  })
})

describe('« Mes ventes » s’offre-t-il ?', () => {
  it('avec la case « Ventes », et seulement les ventes du client en base', () => {
    expect(mesVentesOuvertes(true, true)).toBe(true)
    expect(mesVentesOuvertes(true, false)).toBe(false)
    expect(mesVentesOuvertes(false, true)).toBe(false)
    expect(mesVentesOuvertes(false, false)).toBe(false)
  })
})

describe('les cases relues à la base', () => {
  const motif = () => 'refus lu'
  it('seul `true` accorde', () => {
    expect(droitsVentesDeLaBase({ data: { cabinet: false, membre: true, ventes: true, banque: false }, error: null }, motif))
      .toEqual({ droits: { ventes: true, banque: false }, motif: null })
    expect(droitsVentesDeLaBase({ data: { ventes: 'true', banque: 1 }, error: null }, motif))
      .toEqual({ droits: { ventes: false, banque: false }, motif: null })
    expect(droitsVentesDeLaBase({ data: {}, error: null }, motif)).toEqual({ droits: { ventes: false, banque: false }, motif: null })
  })

  it('un refus, ou une réponse d’une autre forme, ne rend aucun droit, avec son motif', () => {
    expect(droitsVentesDeLaBase({ data: { ventes: true, banque: true }, error: { message: 'x' } }, motif))
      .toEqual({ droits: null, motif: 'refus lu' })
    for (const data of [null, [], 'oui', true]) {
      expect(droitsVentesDeLaBase({ data, error: null }, motif)).toEqual({ droits: null, motif: 'droits illisibles' })
    }
  })

  it('la requête est attendue ; une requête qui lève ferme, avec son motif', async () => {
    expect(await lireLesDroitsVentes(Promise.resolve({ data: { ventes: true, banque: true }, error: null }), motif))
      .toEqual({ droits: { ventes: true, banque: true }, motif: null })
    expect(await lireLesDroitsVentes(Promise.reject(new Error('réseau coupé')), (e) => (e as Error).message))
      .toEqual({ droits: null, motif: 'réseau coupé' })
  })
})

// UN GESTE DES VENTES PARTI SANS RÉPONSE (relecture adverse des ventes, 12/12/2026).
describe('refusDUnGesteDesVentes', () => {
  it('une coupure du navigateur se dit telle, aux mots du cabinet, et tutoyée au client ; tout autre refus reste le sien', () => {
    for (const message of ['TypeError: Load failed', 'TypeError: Failed to fetch', 'NetworkError when attempting to fetch resource.']) {
      const dit = refusDUnGesteDesVentes({ message }, 'repli')
      expect(dit).toMatch(/^La connexion à internet s’est coupée avant la réponse : ce geste est peut-être enregistré\. Vérifiez-le/)
      expect(pourLEspace('client', dit)).toMatch(/: ton geste est peut-être enregistré\. Vérifie-le une fois le réseau revenu/)
      expect(motsDuCabinet(pourLEspace('client', dit))).toEqual([])
    }
    expect(refusDUnGesteDesVentes({ message: 'Le devis est déjà facturé.' }, 'repli')).toBe('Le devis est déjà facturé.')
    expect(refusDUnGesteDesVentes(null, 'Le devis n’a pas pu être envoyé.')).toBe('Le devis n’a pas pu être envoyé.')
  })
})

// jourd-15#1 : la phrase de l'article d'un exonéré sans numéro de TVA se réécrit en entier, sa condition gardée.
describe('la facture figée exonérée sans article ni numéro de TVA, chez le client', () => {
  it('se réécrit en entier, tutoyée, l’avoir sous la condition du numéro', () => {
    const vers = REECRITURES_CLIENT.find((r) => r.de === REFUS_CII_FIGE_ARTICLE_EXONERE_SANS_NUMERO)?.vers
    expect(vers).toBeDefined()
    expect(pourLEspace('client', REFUS_CII_FIGE_ARTICLE_EXONERE_SANS_NUMERO)).toBe(vers)
    expect(vers).toMatch(/que si ton activité a un numéro de TVA/)
    expect(vers).not.toMatch(/onglet|dossier/)
  })
})

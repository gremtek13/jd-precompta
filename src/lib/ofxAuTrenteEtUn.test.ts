import { describe, expect, it, vi } from 'vitest'

// LA RENCONTRE DE DEUX DRAPEAUX (relecture adverse du 19/12/2026) : `BANQUE_AU_RELEVE_BLOQUANTE_PREVUE` (VALID-BANQUE-Q1, levé —
// l'écart du 512 au relevé contrôlé qui finit le 31 décembre retient la validation) et `CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU`
// (OFX-COUV-Q1, levé le 20/12/2026 — un OFX contrôlé par l'enchaînement ou par un solde saisi), joués levés ensemble par leurs accesseurs.
// Le solde comptable d'un OFX (LEDGERBAL) est daté de la réponse de la banque (DTASOF), presque toujours le jour du
// téléchargement : il ne doit jamais passer pour le solde de la fin d'une journée que la banque n'avait pas close. Chaque cas
// part du TEXTE d'un fichier OFX (lib/releveOfxQif.ts), suit l'import (`ouvertureDeLOfx`, `controleDeLOfx`, la ligne que
// `enregistrerControleReleve` écrit) et finit par ce que la validation en tire (`banquesAuTrenteEtUn`, `soldeProuveAuTrenteEtUn`,
// `retenueDeLaBanque`, comme lib/prealablesValidation.ts). Données FICTIVES.
//
// Novembre en CSV, contrôlé : 900,00 € → 1 000,00 €. Décembre : -45,20 € le 3, +250,00 € le 5, -30,00 € le 31 au matin ; une
// carte de -20,00 € datée du 31, postée APRÈS un téléchargement du 31 au soir ; janvier : +100,00 € le 5. Le solde de la banque
// au soir du 31 décembre, toutes opérations postées : 1 154,80 €.

const drapeaux = vi.hoisted(() => ({ ofx: true, banque: true }))
vi.mock('./controleDeLOfxParLEnchainement', async (original) => {
  const m = await original<typeof import('./controleDeLOfxParLEnchainement')>()
  return { ...m, get CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU() { return drapeaux.ofx } }
})
vi.mock('./banqueAuReleveRetenue', async (original) => {
  const m = await original<typeof import('./banqueAuReleveRetenue')>()
  return { ...m, get BANQUE_AU_RELEVE_BLOQUANTE_PREVUE() { return drapeaux.banque } }
})

import { BANQUE_AU_RELEVE_BLOQUANTE_PREVUE, retenueDeLaBanque, soldeProuveAuTrenteEtUn } from './banqueAuReleveRetenue'
import {
  CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU, controleDeLOfx, ouvertureDeLOfx, phraseDeLOuverture, type OfxAControler, type OuvertureDeLOfx,
  type ReponseDeLOuverture,
} from './controleDeLOfxParLEnchainement'
import { LIBELLE_SOLDE_COMPTABLE, lireReleveOfxQif } from './releveOfxQif'
import { banquesAuTrenteEtUn } from './releveParCompte'
import { controlerSolde } from './soldeReleve'
import type { ControleReleveBancaire, LigneBancaire } from './types'

type Ligne = Pick<LigneBancaire, 'source_fichier' | 'montant' | 'date' | 'compte_bancaire_id'>
const centimes = (n: number) => Math.round(n * 100)

/** Un OFX en SGML : la réponse de la banque (DTSERVER, omis si nul), la liste et son solde comptable. */
function ofx(o: { serveur: string | null; debut: string; fin: string; asof: string; solde: string; ops: [string, string][] }): string {
  const signon = o.serveur === null ? ''
    : `<SIGNONMSGSRSV1><SONRS><STATUS><CODE>0<SEVERITY>INFO</STATUS><DTSERVER>${o.serveur}<LANGUAGE>FRA</SONRS></SIGNONMSGSRSV1>`
  return 'OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nENCODING:USASCII\r\nCHARSET:1252\r\n\r\n'
    + `<OFX>${signon}<BANKMSGSRSV1><STMTTRNRS><TRNUID>0<STMTRS><CURDEF>EUR<BANKACCTFROM><BANKID>99999<BRANCHID>00001`
    + `<ACCTID>00012345678<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST><DTSTART>${o.debut}<DTEND>${o.fin}`
    + o.ops.map(([date, montant], i) => `<STMTTRN><TRNTYPE>${montant.startsWith('-') ? 'DEBIT' : 'CREDIT'}<DTPOSTED>${date}`
      + `<TRNAMT>${montant}<FITID>F${date}${i}<NAME>OPERATION FICTIVE ${i}</STMTTRN>`).join('')
    + `</BANKTRANLIST><LEDGERBAL><BALAMT>${o.solde}<DTASOF>${o.asof}</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`
}

/** Ce que l'écran d'import passe au module (BanqueTab, `ofxAControler`), lu du texte sous le drapeau levé. */
function aControler(texte: string): OfxAControler {
  const lu = lireReleveOfxQif(texte)
  if (!lu || lu.refus !== null || !lu.periodeDeLaListe) throw new Error('attendu lu, drapeau levé')
  return {
    debut: lu.periodeDeLaListe.debut, fin: lu.periodeDeLaListe.fin, serveur: lu.periodeDeLaListe.serveur,
    solde: lu.soldeAnnonce?.nature === 'comptable' ? { date: lu.soldeAnnonce.date, montant: lu.soldeAnnonce.montant } : null,
    operations: lu.lignes.filter((l) => l[1] !== LIBELLE_SOLDE_COMPTABLE).map(([date, , montant]) => ({ date, montant: Number(montant) })),
  }
}

/** Un compte bancaire : ses mouvements et ses contrôles, tels que l'import les écrit. */
class Compte {
  lignes: Ligne[] = []
  controles: ControleReleveBancaire[] = []

  private garder(nom: string, controle: ReturnType<typeof controlerSolde>, convention: 'matin' | 'veille_au_soir' | null) {
    if (controle === null) return
    this.controles.push({
      id: nom, dossier_id: 'd', compte_bancaire_id: 'cb', source_fichier: nom, solde_initial: controle.soldeInitial,
      solde_final: controle.soldeFinal, somme_mouvements: controle.sommeMouvements, ecart: controle.ecart, coherent: controle.coherent,
      periode_debut: controle.dateInitiale, periode_fin: controle.dateFinale, created_at: '2027-01-15T10:00:00Z', convention_du_solde: convention,
    })
  }

  /** Les mouvements nouveaux : le dédoublonnage par multiplicité (jour, montant) contre ce que le compte porte déjà. */
  private inserer(nom: string, operations: readonly { date: string; montant: number }[]) {
    const deja = new Map<string, number>()
    for (const l of this.lignes) deja.set(`${l.date}|${centimes(l.montant)}`, (deja.get(`${l.date}|${centimes(l.montant)}`) ?? 0) + 1)
    for (const o of operations) {
      const cle = `${o.date}|${centimes(o.montant)}`
      if ((deja.get(cle) ?? 0) > 0) { deja.set(cle, deja.get(cle)! - 1); continue }
      this.lignes.push({ source_fichier: nom, date: o.date, montant: o.montant, compte_bancaire_id: 'cb' })
    }
  }

  csv(nom: string, ouverture: { date: string; montant: number }, cloture: { date: string; montant: number }, operations: { date: string; montant: number }[]) {
    this.inserer(nom, operations)
    this.garder(nom, controlerSolde([ouverture, cloture], operations), 'matin')
  }

  importerOfx(nom: string, texte: string, reponse: ReponseDeLOuverture | null = null): OuvertureDeLOfx {
    const fichier = aControler(texte)
    const ouverture = ouvertureDeLOfx(fichier, this.controles, nom)
    const lu = controleDeLOfx(ouverture, fichier, reponse)
    this.inserer(nom, fichier.operations)
    this.garder(nom, lu?.controle ?? null, lu?.convention ?? null)
    return ouverture
  }

  controle(nom: string) { return this.controles.find((c) => c.source_fichier === nom) }

  /** Ce que la validation de 2026 tire du 31 décembre, pour un 512 donné (une ouverture qui n'est pas figée, rien à traiter). */
  auTrenteEtUn(solde512: number) {
    const [groupe] = banquesAuTrenteEtUn([{ compte: null, nom: null, lignes: this.lignes as LigneBancaire[], controles: this.controles }], 2026, '512000')
    return {
      groupe,
      prouve: soldeProuveAuTrenteEtUn(groupe),
      retenue: retenueDeLaBanque({ groupe, role: '512000', soldeCentimes: centimes(solde512), ouvertureCentimes: 0, ouvertureFigee: false,
        groupesALaVeille: () => [], aTraiterCentimes: 0 }),
    }
  }
}

const NOVEMBRE = (c: Compte) => c.csv('novembre.csv', { date: '2026-11-01', montant: 900 }, { date: '2026-11-30', montant: 1000 },
  [{ date: '2026-11-11', montant: 100 }])
const DECEMBRE: [string, string][] = [['20261203', '-45.20'], ['20261205', '250.00'], ['20261231', '-30.00']]
/** Téléchargé le 31 décembre à 20 h : la carte de -20,00 € du 31 n'est pas encore postée. */
const DECEMBRE_LE_31_AU_SOIR = ofx({ serveur: '20261231200000', debut: '20261201', fin: '20261231200000', asof: '20261231200000', solde: '1174.80', ops: DECEMBRE })
/** Téléchargé le 5 janvier, la liste bornée au 31 décembre, le solde comptable du 31 : la banque avait clos le 31. */
const DECEMBRE_CLOS = ofx({ serveur: '20270105', debut: '20261201', fin: '20261231', asof: '20261231', solde: '1154.80', ops: [...DECEMBRE, ['20261231', '-20.00']] })

describe('les deux drapeaux levés ensemble : l’OFX contrôlé et la banque retenue au relevé du 31 décembre', () => {
  it('les accesseurs lèvent les deux drapeaux', () => {
    expect(CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU).toBe(true)
    expect(BANQUE_AU_RELEVE_BLOQUANTE_PREVUE).toBe(true)
  })

  it('(1) téléchargé le 31 au soir : le contrôle s’arrête au 30, rien ne prouve le 31 ; la carte postée ensuite ne retient rien à tort', () => {
    const c = new Compte()
    NOVEMBRE(c)
    const ouverture = c.importerOfx('decembre.ofx', DECEMBRE_LE_31_AU_SOIR)
    expect(ouverture).toMatchObject({ etat: 'par_l_enchainement', convention: 'matin', jourNonClos: '2026-12-31' })
    // L'aperçu le dit avant le clic : le solde du soir du 30, et pourquoi le 31 reste hors du contrôle.
    expect(phraseDeLOuverture(ouverture)?.replace(/[\u00a0\u202f]/g, ' ')).toMatch(/il retrouve le solde du soir du 30\/12\/2026 \(le solde comptable du 31\/12\/2026, moins les opérations du fichier datées de ce jour\) : le relevé boucle.* Le solde comptable est daté du 31\/12\/2026, dernier jour de la liste : rien ne dit que la banque avait clos ce jour/)
    // Le solde du soir du 30 : 1 174,80 € + 30,00 €. Le 31 n'est dans la période d'aucun contrôle.
    expect(c.controle('decembre.ofx')).toMatchObject({ periode_debut: '2026-12-01', periode_fin: '2026-12-30', solde_final: 1204.8, coherent: true })
    expect(c.auTrenteEtUn(1174.8)).toMatchObject({ prouve: false, retenue: { retenue: false } })
    // Janvier, téléchargé le 12, depuis le 31 (le jour du téléchargement précédent) : -30 (déjà là), la carte de -20 du 31, +100.
    const janvier = c.importerOfx('janvier.ofx', ofx({ serveur: '20270112', debut: '20261231', fin: '20270112', asof: '20270112', solde: '1254.80',
      ops: [['20261231', '-30.00'], ['20261231', '-20.00'], ['20270105', '100.00']] }))
    // Il s'enchaîne au matin du 31 (le contrôle de décembre clos le 30), et boucle : la carte du 31 est comptée.
    expect(janvier).toMatchObject({ etat: 'par_l_enchainement', convention: 'matin', precedent: { jour: '2026-12-30', solde: 1204.8 } })
    expect(c.controle('janvier.ofx')).toMatchObject({ coherent: true, periode_debut: '2026-12-31', periode_fin: '2027-01-11' })
    // Le 512, juste (la carte comprise) : 1 154,80 €. Hier, le relevé de décembre « finissait » le 31 sur 1 174,80 € et le
    // prouvait : 20,00 € d'écart, la validation retenue sous le remède d'un mois entré deux fois, et janvier, enchaîné « veille
    // au soir » sans la carte du 31, ne bouclait pas.
    expect(c.auTrenteEtUn(1154.8)).toMatchObject({ prouve: false, retenue: { retenue: false } })
  })

  it('(1 bis) le jour clos à la banque (sa réponse d’après le 31) : le relevé prouve le 31 ; un 512 qui s’en écarte retient, juste', () => {
    const c = new Compte()
    NOVEMBRE(c)
    expect(c.importerOfx('decembre.ofx', DECEMBRE_CLOS)).toMatchObject({ etat: 'par_l_enchainement', convention: 'matin', jourNonClos: null })
    expect(c.controle('decembre.ofx')).toMatchObject({ periode_fin: '2026-12-31', solde_final: 1154.8, coherent: true })
    expect(c.auTrenteEtUn(1154.8)).toMatchObject({ prouve: true, retenue: { retenue: false } })
    // Le +250,00 € du 5 décembre classé deux fois (un doublon) : retenu.
    expect(c.auTrenteEtUn(1404.8)).toMatchObject({ prouve: true, retenue: { retenue: true, ecartCentimes: 25_000 } })
  })

  it('(1 ter) sans DTSERVER (pourtant obligatoire) : le doute, le contrôle s’arrête à la veille', () => {
    const c = new Compte()
    NOVEMBRE(c)
    c.importerOfx('decembre.ofx', ofx({ serveur: null, debut: '20261201', fin: '20261231', asof: '20261231', solde: '1154.80', ops: [...DECEMBRE, ['20261231', '-20.00']] }))
    expect(c.controle('decembre.ofx')).toMatchObject({ periode_fin: '2026-12-30', solde_final: 1204.8, coherent: true })
    expect(c.auTrenteEtUn(1404.8)).toMatchObject({ prouve: false, retenue: { retenue: false } })
  })

  it('(2) téléchargé le 12 janvier, des opérations de janvier dans le fichier : à cheval, le 31 se calcule mais ne prouve pas', () => {
    const c = new Compte()
    NOVEMBRE(c)
    c.importerOfx('decembre.ofx', ofx({ serveur: '20270112', debut: '20261201', fin: '20270112', asof: '20270112', solde: '1254.80',
      ops: [...DECEMBRE, ['20261231', '-20.00'], ['20270105', '100.00']] }))
    expect(c.controle('decembre.ofx')).toMatchObject({ periode_debut: '2026-12-01', periode_fin: '2027-01-11', coherent: true })
    const r = c.auTrenteEtUn(1200)
    // Le solde du 31 (ouverture et mouvements jusqu'au 31) se dit dans l'avertissement, jamais une preuve.
    expect(r.groupe.centimes).toBe(115_480)
    expect(r).toMatchObject({ prouve: false, retenue: { retenue: false } })
  })

  it('(3) la liste bornée au 31 décembre, le solde comptable du 12 janvier : rien ne se contrôle, rien ne se prouve', () => {
    const c = new Compte()
    NOVEMBRE(c)
    const ouverture = c.importerOfx('decembre.ofx', ofx({ serveur: '20270112', debut: '20261201', fin: '20261231', asof: '20270112', solde: '1254.80',
      ops: [...DECEMBRE, ['20261231', '-20.00']] }))
    expect(ouverture.etat).toBe('sans_objet')
    expect(c.controle('decembre.ofx')).toBeUndefined()
    expect(c.auTrenteEtUn(1200)).toMatchObject({ prouve: false, groupe: { centimes: null }, retenue: { retenue: false } })
  })

  it('(4) le solde saisi par le cabinet : le jour du téléchargement hors du contrôle ; le jour clos prouve ; une faute de frappe ne prouve rien', () => {
    const leSoir = new Compte()
    const question = leSoir.importerOfx('decembre.ofx', DECEMBRE_LE_31_AU_SOIR, { choix: 'saisi', texte: '1 000,00' })
    expect(question).toMatchObject({ etat: 'a_demander', jour: '2026-12-01', jourNonClos: '2026-12-31' })
    expect(leSoir.controle('decembre.ofx')).toMatchObject({ periode_fin: '2026-12-30', solde_final: 1204.8, coherent: true, convention_du_solde: 'matin' })
    expect(leSoir.auTrenteEtUn(1300)).toMatchObject({ prouve: false, retenue: { retenue: false } })

    const clos = new Compte()
    clos.importerOfx('decembre.ofx', DECEMBRE_CLOS, { choix: 'saisi', texte: '1 000,00' })
    expect(clos.auTrenteEtUn(1154.8)).toMatchObject({ prouve: true, retenue: { retenue: false } })
    expect(clos.auTrenteEtUn(1300)).toMatchObject({ prouve: true, retenue: { retenue: true } })

    const faute = new Compte()
    faute.importerOfx('decembre.ofx', DECEMBRE_CLOS, { choix: 'saisi', texte: '1 010,00' })
    expect(faute.controle('decembre.ofx')).toMatchObject({ coherent: false })
    expect(faute.auTrenteEtUn(1300)).toMatchObject({ prouve: false, retenue: { retenue: false } })
  })

  it('(5) après un CSV de novembre contrôlé : l’enchaînement au matin ; le solde final de l’OFX ne prouve le 31 que la banque l’ayant clos', () => {
    const clos = new Compte()
    NOVEMBRE(clos)
    expect(clos.importerOfx('decembre.ofx', DECEMBRE_CLOS)).toMatchObject({ precedent: { fichier: 'novembre.csv', jour: '2026-11-30', solde: 1000 } })
    expect(clos.auTrenteEtUn(1154.8).prouve).toBe(true)
    // Un enchaînement qui ne boucle pas (une opération de décembre absente du fichier) ne prouve rien.
    const incomplet = new Compte()
    NOVEMBRE(incomplet)
    incomplet.importerOfx('decembre.ofx', ofx({ serveur: '20270105', debut: '20261201', fin: '20261231', asof: '20261231', solde: '1154.80', ops: DECEMBRE }))
    expect(incomplet.controle('decembre.ofx')).toMatchObject({ coherent: false, periode_fin: '2026-12-31' })
    expect(incomplet.auTrenteEtUn(1174.8)).toMatchObject({ prouve: false, retenue: { retenue: false } })
  })
})

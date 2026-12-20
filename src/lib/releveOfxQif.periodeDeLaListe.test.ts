import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { lireReleveOfxQif } from './releveOfxQif'

// OFX-COUV-Q1 (A), tranchée le 20/12/2026 (drapeau levé) : la période de la liste des opérations d'un OFX (DTSTART et DTEND de BANKTRANLIST, OFX 2.2,
// § 11.4.2.2), lue sous `CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU` seulement. Le drapeau joué par un accesseur, dans ses deux
// états : baissé, la lecture d'hier, à l'octet (aucune clé de plus).
const drapeau = vi.hoisted(() => ({ leve: false }))
vi.mock('./controleDeLOfxParLEnchainement', async (original) => {
  const module = await original<typeof import('./controleDeLOfxParLEnchainement')>()
  return { ...module, get CONTROLE_DE_L_OFX_PAR_L_ENCHAINEMENT_PREVU() { return drapeau.leve } }
})
afterEach(() => { drapeau.leve = false })

const sgml = (liste: string) => 'OFXHEADER:100\r\nDATA:OFXSGML\r\nVERSION:102\r\nENCODING:USASCII\r\nCHARSET:1252\r\n\r\n'
  + '<OFX><BANKMSGSRSV1><STMTTRNRS><TRNUID>0<STMTRS><CURDEF>EUR<BANKACCTFROM><BANKID>99999<BRANCHID>00001<ACCTID>00012345678'
  + `<ACCTTYPE>CHECKING</BANKACCTFROM><BANKTRANLIST>${liste}`
  + '<STMTTRN><TRNTYPE>DEBIT<DTPOSTED>20261103<TRNAMT>-45.20<FITID>F1<NAME>CB PHARMACIE FICTIVE</STMTTRN>'
  + '</BANKTRANLIST><LEDGERBAL><BALAMT>1500.00<DTASOF>20261130</LEDGERBAL></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>'

describe('releveOfxQif — la période de la liste des opérations (OFX-COUV-Q1)', () => {
  it('baissé : aucune clé de plus, la lecture d’hier', () => {
    const lu = lireReleveOfxQif(sgml('<DTSTART>20261101<DTEND>20261130'))
    if (!lu || lu.refus !== null) throw new Error('attendu lu')
    expect('periodeDeLaListe' in lu).toBe(false)
  })

  it('levé : DTSTART et DTEND en dates civiles, l’heure et le fuseau ignorés comme pour DTPOSTED', () => {
    const texte = sgml('<DTSTART>20261101000000[+1:CET]<DTEND>20261201')
    const hier = lireReleveOfxQif(texte)
    drapeau.leve = true
    const lu = lireReleveOfxQif(texte)
    if (!lu || lu.refus !== null || !hier || hier.refus !== null) throw new Error('attendu lu')
    expect(lu.periodeDeLaListe).toEqual({ debut: '2026-11-01', fin: '2026-12-01', serveur: null })
    // Tout le reste est la lecture du drapeau baissé.
    const { periodeDeLaListe: _periode, ...reste } = lu
    expect(reste).toEqual(hier)
  })

  it('levé : absentes ou illisibles, nulles — jamais supposées', () => {
    drapeau.leve = true
    const sans = lireReleveOfxQif(sgml(''))
    if (!sans || sans.refus !== null) throw new Error('attendu lu')
    expect(sans.periodeDeLaListe).toEqual({ debut: null, fin: null, serveur: null })
    const illisibles = lireReleveOfxQif(sgml('<DTSTART>2026-11-01<DTEND>20261331'))
    if (!illisibles || illisibles.refus !== null) throw new Error('attendu lu')
    expect(illisibles.periodeDeLaListe).toEqual({ debut: null, fin: null, serveur: null })
  })

  it('levé : un DTSTART hors de BANKTRANLIST ne se prend pas pour elle', () => {
    drapeau.leve = true
    const texte = sgml('<DTEND>20261130').replace('<BANKTRANLIST>', '<BANKTRANLIST>').replace('<CURDEF>EUR', '<CURDEF>EUR<DTSTART>20200101')
    const lu = lireReleveOfxQif(texte)
    if (!lu || lu.refus !== null) throw new Error('attendu lu')
    expect(lu.periodeDeLaListe).toEqual({ debut: null, fin: '2026-11-30', serveur: null })
  })

  it('levé : le relevé OFX de « Démonstration » (XML, décembre 2026) se lit du 01/12 au 31/12', () => {
    drapeau.leve = true
    const texte = readFileSync(new URL('../../outils/demonstration/fichiers/releve-2026-12.ofx', import.meta.url), 'utf-8')
    const lu = lireReleveOfxQif(texte)
    if (!lu || lu.refus !== null) throw new Error('attendu lu')
    // Téléchargé le 31 décembre (DTSERVER) : le solde comptable de ce jour n'est pas celui d'une journée close (lib/controleDeLOfxParLEnchainement.ts).
    expect(lu.periodeDeLaListe).toEqual({ debut: '2026-12-01', fin: '2026-12-31', serveur: '2026-12-31' })
    expect(lu.soldeAnnonce).toEqual({ nature: 'comptable', date: '2026-12-31', montant: 30558.82 })
  })

  it('le QIF n’a pas de liste : aucune clé, même levé', () => {
    drapeau.leve = true
    const lu = lireReleveOfxQif('!Type:Bank\r\nD03/11/2026\r\nT-45,20\r\nPCB PHARMACIE FICTIVE\r\n^\r\nD15/11/2026\r\nT250,00\r\nPVIR PATIENT FICTIF\r\n^\r\n')
    if (!lu || lu.refus !== null) throw new Error('attendu lu')
    expect('periodeDeLaListe' in lu).toBe(false)
  })
})

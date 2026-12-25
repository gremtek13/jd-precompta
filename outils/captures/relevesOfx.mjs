// LES RELEVÉS OFX ET QIF FICTIFS du banc (19/12/2026) : le contenu est construit ici, aucun nom réel, aucun fichier du dépôt. `debordements.mjs`
// (visites `ofx/*`) et `parcoursDuCabinet.mjs` (l'iPhone émulé) les donnent à l'import de l'onglet Banque. Septembre 2026 se clôt le
// 30/09 sur 5 000,00 € au compte du cabinet infirmier sous le levier `banc-convention` : l'OFX d'octobre s'enchaîne à lui (au matin du 1er,
// ou, commencé le 30/09, au soir de ce jour), celui de novembre ne s'enchaîne à rien. Le QIF ne porte aucun solde ; ses dates ont un jour au-delà de 12, sinon l'ordre jour/mois n'est pas prouvé et l'import refuse.
const OFX_FICTIF = (operations, { debut, fin, solde, au }) => [
  'OFXHEADER:100', 'DATA:OFXSGML', 'VERSION:102', 'SECURITY:NONE', 'ENCODING:USASCII', 'CHARSET:1252', 'COMPRESSION:NONE', 'OLDFILEUID:NONE', 'NEWFILEUID:NONE', '',
  '<OFX>', '<BANKMSGSRSV1>', '<STMTTRNRS>', '<TRNUID>0', '<STMTRS>', '<CURDEF>EUR',
  '<BANKACCTFROM>', '<BANKID>99999', '<BRANCHID>00001', '<ACCTID>00012345678', '<ACCTTYPE>CHECKING', '</BANKACCTFROM>',
  '<BANKTRANLIST>', `<DTSTART>${debut}`, `<DTEND>${fin}`,
  ...operations.flatMap(([date, montant, nom], i) => ['<STMTTRN>', `<TRNTYPE>${montant < 0 ? 'DEBIT' : 'CREDIT'}`, `<DTPOSTED>${date}`,
    `<TRNAMT>${montant.toFixed(2)}`, `<FITID>BANC${debut}${i}`, `<NAME>${nom}`, '</STMTTRN>']),
  '</BANKTRANLIST>', '<LEDGERBAL>', `<BALAMT>${solde.toFixed(2)}`, `<DTASOF>${au}`, '</LEDGERBAL>', '</STMTRS>', '</STMTTRNRS>', '</BANKMSGSRSV1>', '</OFX>', '',
].join('\r\n')
export const RELEVES_OFX = {
  enchaine: {
    name: 'releve-fictif-octobre-2026.ofx', mimeType: 'application/x-ofx', signes: ['1 250,40', '-45,90'],
    texte: OFX_FICTIF([['20261003', 1250.4, 'VIR CPAM TIERS PAYANT OCTOBRE'], ['20261006', -45.9, 'CB PHARMACIE CENTRALE']],
      { debut: '20261001', fin: '20261031', solde: 6204.5, au: '20261031' }),
  },
  // OFXV-Q1 (A) : octobre qui commence le 30/09, jour où septembre se clôt le soir — enchaîné « veille au soir », son opération du
  // 30/09, que septembre compte déjà, ne s'importe pas (deux lignes entrent sur trois).
  jonction: {
    name: 'releve-fictif-octobre-2026-depuis-le-30.ofx', mimeType: 'application/x-ofx', signes: ['1 250,40', '-45,90', '-20,00'],
    texte: OFX_FICTIF([['20260930', -20, 'CB BOULANGERIE FICTIVE'], ['20261003', 1250.4, 'VIR CPAM TIERS PAYANT OCTOBRE'],
      ['20261006', -45.9, 'CB PHARMACIE CENTRALE']], { debut: '20260930', fin: '20261031', solde: 6204.5, au: '20261031' }),
  },
  demande: {
    name: 'releve-fictif-novembre-2026.ofx', mimeType: 'application/x-ofx', signes: ['980,00', '-312,00'],
    texte: OFX_FICTIF([['20261104', 980, 'VIR CPAM TIERS PAYANT NOVEMBRE'], ['20261112', -312, 'PRLV ASSURANCE PRO SANTE']],
      { debut: '20261101', fin: '20261130', solde: 7568, au: '20261130' }),
  },
  // IMPORT-TARDIF-Q1 (A) (25/12/2026) : une opération du 13/08, que le relevé d'août, clos et contrôlé sous `banc-convention` (et qui
  // tient ; celui de septembre ne tient déjà plus), ne porte pas. L'aperçu la dit « dans des jours qu’un relevé contrôlé couvre
  // déjà ». Un QIF : ni solde ni contrôle à lui.
  tardif: {
    name: 'releve-fictif-aout-oublie.qif', mimeType: 'application/octet-stream', signes: ['-64,20'],
    texte: '!Type:Bank\r\nD13/08/2026\r\nT-64,20\r\nPCB QUINCAILLERIE TARDIVE\r\n^\r\n',
  },
  qif: {
    name: 'releve-fictif-octobre-2026.qif', mimeType: 'application/octet-stream', signes: ['1 250,40', '-45,90'],
    texte: '!Type:Bank\r\nD15/10/2026\r\nT1250,40\r\nPVIR CPAM TIERS PAYANT OCTOBRE\r\n^\r\nD20/10/2026\r\nT-45,90\r\nPCB PHARMACIE CENTRALE\r\n^\r\n',
  },
}

// AOÛT 2026 IMPORTÉ UNE SECONDE FOIS, EN OFX (les jumeaux à l'import, lib/jumeauxALImport.ts, `JUMEAUX_A_L_IMPORT_PREVUS`, levé le 20/12/2026) : août est
// déjà au relevé du cabinet infirmier sous le levier `banc-convention`, contrôlé, et il TIENT (sa somme est celle des mouvements
// servis). Ses six opérations reviennent sous les libellés tronqués d'un OFX : une à l'identique (le dédoublonnage d'hier), quatre
// sous un libellé compatible, une sous un tout autre libellé. `concordant` les date toutes comme le relevé : les quatre sont des
// jumeaux probables (non importés), le virement de la CPAM possible (libellés différents). `dateAutrement` date l'achat de papeterie au jour de
// l'achat (le 23, le relevé le 24) : le fichier ne concorde plus avec le relevé d'août, les trois autres deviennent possibles
// (`releve_different`), et l'achat du 23 entre comme une opération neuve. Aucun solde contrôlé (un seul solde, sans le drapeau de
// l'enchaînement) ; rien n'est importé par la visite.
const AOUT = (papeterie) => OFX_FICTIF([
  ['20260805', -520, 'PRLV URSSAF COTISATIO'], ['20260820', 1850.4, 'VIREMENT ASSURANCE MALADIE'], [papeterie, -27.35, 'CB PAPETERIE MODER'],
  ['20260825', 150, 'VERSEMENT ESPECES'], ['20260828', -348.51, 'PRLV ECHEANCE PRET VEH'], ['20260831', -8.5, 'FRAIS TENUE DE COMPTE'],
], { debut: '20260801', fin: '20260831', solde: 4000, au: '20260831' })
export const RELEVES_D_AOUT_EN_OFX = {
  concordant: { name: 'export-annuel-aout-2026.ofx', mimeType: 'application/x-ofx', texte: AOUT('20260824') },
  dateAutrement: { name: 'export-cartes-aout-2026.ofx', mimeType: 'application/x-ofx', texte: AOUT('20260823') },
}

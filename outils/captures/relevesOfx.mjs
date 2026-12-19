// LES RELEVÉS OFX ET QIF FICTIFS du banc (19/12/2026) : le contenu est construit ici, aucun nom réel, aucun fichier du dépôt. `debordements.mjs`
// (visites `ofx/*`) et `parcoursDuCabinet.mjs` (l'iPhone émulé) les donnent à l'import de l'onglet Banque. Septembre 2026 se clôt le
// 30/09 sur 5 000,00 € au compte du cabinet infirmier sous le levier `banc-convention` : l'OFX d'octobre s'enchaîne à lui, celui de novembre
// ne s'enchaîne à rien. Le QIF ne porte aucun solde ; ses dates ont un jour au-delà de 12, sinon l'ordre jour/mois n'est pas prouvé et l'import refuse.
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
  demande: {
    name: 'releve-fictif-novembre-2026.ofx', mimeType: 'application/x-ofx', signes: ['980,00', '-312,00'],
    texte: OFX_FICTIF([['20261104', 980, 'VIR CPAM TIERS PAYANT NOVEMBRE'], ['20261112', -312, 'PRLV ASSURANCE PRO SANTE']],
      { debut: '20261101', fin: '20261130', solde: 7568, au: '20261130' }),
  },
  qif: {
    name: 'releve-fictif-octobre-2026.qif', mimeType: 'application/octet-stream', signes: ['1 250,40', '-45,90'],
    texte: '!Type:Bank\r\nD15/10/2026\r\nT1250,40\r\nPVIR CPAM TIERS PAYANT OCTOBRE\r\n^\r\nD20/10/2026\r\nT-45,90\r\nPCB PHARMACIE CENTRALE\r\n^\r\n',
  },
}

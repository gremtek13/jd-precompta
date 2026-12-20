// LE SIREN D'UN DOSSIER : une feuille sans import, que lib/factureElectronique.ts réexporte sous le même nom. Le tableau de bord
// du cabinet la lit par l'adresse de réception (lib/adressesReception.ts), sans tirer la lecture d'une facture électronique
// reçue (tableauDeBordSansModuleLourd.test.ts).

/** Le SIREN d'un dossier, tiré de son SIRET (ou d'un SIREN saisi seul) ; nul quand on ne peut pas le savoir. */
export function sirenDuDossier(siret: string | null | undefined): string | null {
  const v = (siret ?? '').replace(/\s/g, '')
  if (/^\d{14}$/.test(v)) return v.slice(0, 9)
  if (/^\d{9}$/.test(v)) return v
  return null
}

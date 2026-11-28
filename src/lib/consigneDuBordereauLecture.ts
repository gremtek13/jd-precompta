import { useEffect, useState } from 'react'
import { useModulesOuverts } from '../context/ModulesOuverts'
import { lireLeCodeNafDuDossier } from './codeNafDuDossierLecture'
import { importsDesLecturesDExistence, ligneDuBordereau, moduleDuFactureOuvert, renvoiAMaBanque } from './consigneDuBordereau'
import { lireLesDroitsVentes } from './espaceVentes'
import { unImportDuFactureLu } from './factureAssuranceMaladieLecture'
import { messageErreur } from './messageErreur'
import { unImportDesPaiementsLu } from './paiementsAssuranceMaladieLecture'
import { supabase } from './supabase'

// CE QUE « MES PIÈCES » LIT POUR LA LIGNE DU BORDEREAU (BOR6TQ1-Q1 (A) ; la règle : lib/consigneDuBordereau.ts). Trois lectures
// de la société AFFICHÉE, dans la même vague : le code NAF du dossier (la lecture de « Ma banque », que la policy du dossier
// ouvre au client), et l'existence d'un import des paiements et du facturé, une ligne chacune. Aucune ne rejette ; chacune se
// garde avec le dossier lu — la coque remonte l'écran à chaque changement de société (`<Outlet key>`), et une réponse arrivée
// pour une autre ne s'écrit pas. Rien n'est lu sans dossier. Depuis BOR6TQ1Q1-Q1 (B), une quatrième, ENSUITE et seulement pour
// une ligne qui se dira, le module ouvert au cabinet : la case « Banque » de l'accès relue à la base (`droits_sur_le_dossier`),
// qui décide du renvoi à « Ma banque ». Aucune ne rejette (`lireLesDroitsVentes` ferme sur une erreur).

/** La ligne à montrer pour ce dossier, ou nulle : tant que rien n'est revenu, nulle. */
export function useLigneDuBordereau(dossierId: string | null): string | null {
  const [lu, setLu] = useState<{ dossierId: string; moduleOuvert: boolean; ligne: string | null } | null>(null)
  // Les modules du cabinet de la société affichée (la coque les lit avant tout écran) : la règle de « Ma banque ».
  // Un booléen, pas la liste : sans fournisseur, la liste est neuve à chaque rendu et relancerait les lectures.
  const moduleOuvert = moduleDuFactureOuvert(useModulesOuverts().ouverts)
  useEffect(() => {
    if (!dossierId) return
    let annule = false
    void (async () => {
      const [codeNaf, paiements, facture] = await Promise.all([
        lireLeCodeNafDuDossier(dossierId), unImportDesPaiementsLu(dossierId), unImportDuFactureLu(dossierId),
      ])
      const imports = importsDesLecturesDExistence(paiements, facture)
      // La case ne se relit que pour une ligne qui se dira et un renvoi possible : hors de la santé, ou le module fermé, rien
      // n'est demandé de plus.
      const droits = ligneDuBordereau(codeNaf, imports, false) !== null && moduleOuvert
        ? await lireLesDroitsVentes(supabase.rpc('droits_sur_le_dossier', { p_dossier_id: dossierId }), (e) => messageErreur(e, 'droits illisibles'))
        : null
      if (annule) return
      const renvoi = renvoiAMaBanque(moduleOuvert, droits === null || droits.droits === null ? null : droits.droits.banque)
      setLu({ dossierId, moduleOuvert, ligne: ligneDuBordereau(codeNaf, imports, renvoi) })
    })()
    return () => { annule = true }
  }, [dossierId, moduleOuvert])
  return dossierId !== null && lu !== null && lu.dossierId === dossierId && lu.moduleOuvert === moduleOuvert ? lu.ligne : null
}

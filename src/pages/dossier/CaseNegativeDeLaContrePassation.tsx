import { avertissementDeLaContrePassation } from '../../lib/caseNegativeDeLaContrePassation'
import type { EcritureContrePassable, SaisieDeContrePassation } from '../../lib/contrePassationDesEcrituresLibres'
import type { ModeleComptable } from '../../lib/engagement'
import type { RegleDuTiersLue } from '../../lib/tiersDesPiecesEnSante'
import type { PeriodiciteTva } from '../../lib/types'
import { useClotureDuDossier } from './useClotureDuDossier'

/** Les réglages du dossier dont la 2035 de Clôture a besoin (`useClotureDuDossier`), passés par l'onglet Écritures. */
export interface ReglagesDeLa2035 {
  assujettiTva: boolean
  periodiciteTva: PeriodiciteTva
  modele: ModeleComptable
  ventesParLesFactures: boolean
  /** La règle du tiers des pièces que l'onglet tient (PATIENT-FEC-Q1) : la lecture de Clôture la reçoit sans défaut. */
  tiersDesPieces: RegleDuTiersLue
}

// LA CASE QUE LA CONTRE-PASSATION RENDRAIT NÉGATIVE, DITE AVANT LE CLIC (REPBASE2-Q1 (A) ; lib/caseNegativeDeLaContrePassation.ts).
// Monté par le formulaire de la contre-passation seulement, en trésorerie, devant une écriture qui porte un poste : la 2035 se lit
// alors par la lecture même de Clôture (`useClotureDuDossier`), une fois par formulaire ouvert, jamais à l'ouverture de l'onglet.
// Un avertissement, jamais un refus : le bouton ne dépend pas de lui. Hors de la 2035, rien ne s'affiche.
export default function CaseNegativeDeLaContrePassation({ dossierId, reglages, ecriture, saisie, dateRefusee }: {
  dossierId: string
  reglages: ReglagesDeLa2035
  ecriture: EcritureContrePassable
  saisie: SaisieDeContrePassation
  /** La date saisie est-elle refusée (illisible, dans un exercice validé, avant l'ouverture, à venir) ? Le refus se dit seul :
   *  l'avertissement ne promet pas qu'une carte « retiendra la validation » d'un exercice déjà validé (relecture adverse du
   *  01/12/2026). La lecture reste montée : corriger la date ne la relance pas. Sans défaut. */
  dateRefusee: boolean
}) {
  const { la2035DeLaContrePassation } = useClotureDuDossier({ dossierId, ...reglages, lectures: 'propres' })
  if (dateRefusee) return null
  const avertissement = avertissementDeLaContrePassation({
    dossierId, mode: reglages.modele.mode, ecriture, saisie, la2035: la2035DeLaContrePassation })
  if (avertissement.etat === 'muet') return <p className="muted" role="status">{avertissement.phrase}</p>
  if (avertissement.etat === 'negatives') return <p className="alerte-tva" role="status">{avertissement.phrase}</p>
  return null
}

import { remplirModele } from './encaissementsFactures'
import { REFUS_DU_TOTAL_NEGATIF, type FactureDeLaSerie } from './validationDeLaFacture'

// LE TOTAL D'UNE FACTURE ET LA CHRONOLOGIE DU DOSSIER, JUGÉS À LA VALIDATION (FACT2-Q3 et FACT2-Q4, tranchées (A) par le
// cabinet le 02/12/2026 ; migration PRÉPARÉE, pas appliquée : supabase/preparees/20261202160000_signe_et_chronologie_a_la_validation.sql,
// éprouvée par supabase/essais/signeEtChronologieALaValidation.sql ; HISTORIQUE.md, « 02/12/2026 — FACT3 »).
// Un module PUR — il ne lit rien en base, ne lit pas l'horloge — qui redit les deux refus de la garde
// `garder_signe_et_chronologie_a_la_validation`, dans son ordre, sous ses mots et son code ; son test les confronte au texte
// de la migration. Ils viennent après ceux de la garde des factures (rangs 14 à 18, lib/validationDeLaFacture.ts), de la
// garde des montants si elle est en base, et de la numérotation (la date devant une facture reprise de sa série) :
//   1. une FACTURE dont le TTC est négatif, pour tout auteur — les mots de `REFUS_DU_TOTAL_NEGATIF`, que l'écran dit déjà
//      avant le clic (`refusDuTotalNegatif`) ;
//   2. une facture ou un avoir validé par un accès « Ventes » qui n'est pas du cabinet, daté d'avant la plus récente des
//      factures et des avoirs VALIDÉS du dossier, toutes séries confondues (la série du mandataire comprise) ; le même jour
//      se valide. Le cabinet n'est pas jugé.
// Le refus 2 se dit avant le clic dans l'espace du client, à côté des deux refus de date de la garde des factures, sous
// `SIGNE_ET_CHRONOLOGIE_PREVUE` : tant que la migration n'est pas en base, la base valide cette date, et l'écran ne retient
// pas ce qu'elle accepte.

/** La migration `signe_et_chronologie_a_la_validation` est-elle en base ? Baissé : préparée, pas appliquée. */
export const SIGNE_ET_CHRONOLOGIE_PREVUE: boolean = false

/** Les refus de la garde, dans son ordre. « % » : ce que la base y écrit (une date JJ/MM/AAAA, un numéro). */
export const REFUS_SIGNE_ET_CHRONOLOGIE = [
  { cle: 'total_negatif', code: '22023', modele: REFUS_DU_TOTAL_NEGATIF },
  {
    cle: 'date_avant_la_derniere_du_dossier', code: '22023',
    modele: "La date d'émission, le %, précède celle de % (le %), la plus récente des factures et des avoirs validés du dossier, "
      + "toutes séries confondues : depuis l'espace client, rien ne se date d'avant ce qui est déjà validé. Une date du % ou "
      + "d'après se valide.",
  },
] as const

export interface RefusDeLaChronologie {
  cle: 'date_avant_la_derniere_du_dossier'
  code: string
  message: string
}

const DATE_CIVILE = /^\d{4}-\d{2}-\d{2}$/
const enClair = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}/${date.slice(0, 4)}`

/**
 * La plus récente des factures et des avoirs VALIDÉS du dossier, comme la base la lit : la plus tardive des dates, puis le
 * plus grand numéro en ordre binaire (`collate "C"`, l'ordre des unités de code d'une chaîne ASCII). Une facture reprise
 * (`importee`) n'en est pas, ni un brouillon. Null quand aucune.
 */
export function plusRecenteDuDossier(factures: readonly FactureDeLaSerie[]): { numero: string; date: string } | null {
  let p: { numero: string; date: string } | null = null
  for (const f of factures) {
    if (f.statut !== 'validee' || f.numero == null || !DATE_CIVILE.test(f.date_emission)) continue
    if (p === null || f.date_emission > p.date || (f.date_emission === p.date && f.numero > p.numero)) {
      p = { numero: f.numero, date: f.date_emission }
    }
  }
  return p
}

/** Ce que la garde juge de la chronologie du dossier. */
export interface ChronologieAJuger {
  // QUI valide : le cabinet (jamais jugé), ou le client « Ventes ».
  espace: 'cabinet' | 'client'
  // La date d'émission, AAAA-MM-JJ, telle qu'elle part.
  dateEmission: string
  // Les factures et les avoirs du dossier, LUS EN ENTIER ; null : lus en partie ou pas encore revenus — l'écran se tait, la
  // base juge au clic.
  factures: readonly FactureDeLaSerie[] | null
}

/** Le refus 2 de la garde, sous ses mots ; null quand la date passe, pour le cabinet, ou quand l'écran ne sait pas. */
export function refusDeLaChronologieDuDossier(d: ChronologieAJuger): RefusDeLaChronologie | null {
  if (d.espace !== 'client' || d.factures === null || !DATE_CIVILE.test(d.dateEmission)) return null
  const p = plusRecenteDuDossier(d.factures)
  if (p === null || d.dateEmission >= p.date) return null
  const r = REFUS_SIGNE_ET_CHRONOLOGIE[1]
  return {
    cle: r.cle, code: r.code,
    message: remplirModele(r.modele, [enClair(d.dateEmission), p.numero, enClair(p.date), enClair(p.date)]),
  }
}

/** Ce que l'écran dit avant le clic : le refus 2, une fois la migration en base (`SIGNE_ET_CHRONOLOGIE_PREVUE`). */
export function chronologieDuDossierAvantLeClic(d: ChronologieAJuger, enBase: boolean = SIGNE_ET_CHRONOLOGIE_PREVUE): RefusDeLaChronologie | null {
  return enBase ? refusDeLaChronologieDuDossier(d) : null
}

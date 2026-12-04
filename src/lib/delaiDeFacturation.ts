// LA FACTURE S'ÉMET DÈS LA RÉALISATION DE L'OPÉRATION (FAC-014 et FAC-007 du référentiel, comparaison n° 2, 04/12/2026).
//
// CGI, art. 289, I-3 (version du 31/12/2023, lue par le référentiel, docs/referentiel/regles-comptables-france-5-
// facturation-ordre.txt, FAC-014 et FAC-016) : la facture est émise dès la réalisation de la livraison ou de la prestation
// de services ; plusieurs opérations distinctes pour un même client au cours d'un même mois civil peuvent faire l'objet
// d'une facture périodique, émise au plus tard à la fin de ce mois. Code de commerce, art. L441-9, I (FAC-007) : le vendeur
// délivre la facture dès la réalisation de la vente ou de la prestation. Hier, rien ne rapprochait la date de l'opération de
// celle de la facture, et rien ne disait qu'une prestation réalisée attendait encore sa facture.
//
// Ce module DIT, il ne retient rien : la base valide une facture tardive (aucune contrainte), et l'application ne lit ni
// le contrat ni la tolérance de quelques jours que la doctrine admet pour la gestion administrative (FAC-017, sa source
// marquée « ? » au référentiel). Deux avis :
//   - dans le formulaire, sous les dates, quand la date de la facture passe le jour où elle devait être émise
//     (`avisDeLaFactureTardive`) ;
//   - dans la liste, sur un brouillon dont l'opération est réalisée avant aujourd'hui (`avisDeLaPrestationAFacturer`).
// Le jour limite (`facturerAuPlusTardLe`) : la date saisie de l'opération ; pour une période contenue dans un seul mois
// civil, la fin de ce mois (la facture périodique) ; pour une période à cheval sur plusieurs mois, sa fin — le plus
// indulgent des cas qu'on ne sait pas distinguer (une prestation continue achevée à la fin de la période), jamais un avis
// à tort. « Celle de la facture » : l'opération est datée du jour de la facture, rien à dire.
//
// Muet sur un avoir (il ne constate pas une opération), sur une facture d'acompte (elle précède l'opération, CGI art. 289,
// I-1-c), sur un brouillon dont on ne sait pas s'il en est une, et sur une date illisible. Les phrases ne tutoient ni ne
// vouvoient : le formulaire et la liste des factures servent les deux espaces.
import { dernierJourDuMois, formatDate } from './format'
import { saisieDesMentions, type MentionsLues, type PrestationSaisie } from './mentionsFacture'

export interface OperationFacturee {
  type: 'facture' | 'avoir'
  // Une facture d'acompte, ou un brouillon dont on ne sait pas encore s'il en est une : muet.
  acompteOuInconnu: boolean
  prestation: PrestationSaisie
  // Les dates TELLES QU'ELLES PARTENT : « AAAA-MM-JJ », ou vide.
  datePrestation: string
  periodeDebut: string
  periodeFin: string
}

export interface JourLimite {
  // Le jour où l'opération est réalisée (la date saisie, ou la fin de la période).
  realisee: string
  // Le dernier jour où la facture s'émet à temps.
  auPlusTard: string
  // Une période contenue dans un seul mois civil : la facture périodique, à la fin de ce mois.
  periodique: boolean
}

const DATE_CIVILE = /^\d{4}-\d{2}-\d{2}$/

/** Le jour au-delà duquel la facture tarde ; null quand l'opération est datée de la facture, ou qu'une date manque. */
export function facturerAuPlusTardLe(o: OperationFacturee): JourLimite | null {
  if (o.type !== 'facture' || o.acompteOuInconnu) return null
  if (o.prestation === 'date') {
    const d = o.datePrestation.trim()
    return DATE_CIVILE.test(d) ? { realisee: d, auPlusTard: d, periodique: false } : null
  }
  if (o.prestation === 'periode') {
    const debut = o.periodeDebut.trim()
    const fin = o.periodeFin.trim()
    if (!DATE_CIVILE.test(debut) || !DATE_CIVILE.test(fin) || fin < debut) return null
    const unSeulMois = debut.slice(0, 7) === fin.slice(0, 7)
    return { realisee: fin, auPlusTard: unSeulMois ? dernierJourDuMois(fin) : fin, periodique: unSeulMois }
  }
  return null
}

const SOURCE = '(CGI, art. 289, I-3 ; code de commerce, art. L441-9)'

/**
 * Sous les dates du formulaire : la facture est datée après le jour où elle devait être émise. Un avis, jamais un refus ;
 * muet tant que la date de la facture ou de l'opération manque.
 */
export function avisDeLaFactureTardive(o: OperationFacturee & { dateEmission: string }): string | null {
  const limite = facturerAuPlusTardLe(o)
  const emission = o.dateEmission.trim()
  if (!limite || !DATE_CIVILE.test(emission) || emission <= limite.auPlusTard) return null
  const debut = limite.periodique
    ? `La période finit le ${formatDate(limite.realisee)} et la facture est datée du ${formatDate(emission)} : une facture `
      + `de plusieurs opérations d’un même mois civil s’émet au plus tard à la fin de ce mois, le ${formatDate(limite.auPlusTard)}`
    : `L’opération est réalisée le ${formatDate(limite.realisee)} et la facture est datée du ${formatDate(emission)} : `
      + 'la facture s’émet dès la réalisation de la livraison ou de la prestation'
  return `${debut} ${SOURCE}. La validation reste offerte.`
}

/** Ce qu'un brouillon dit de son opération, lu de ses colonnes (`saisieDesMentions`, la lecture du formulaire). */
export function operationDuBrouillon(
  f: MentionsLues & { type: 'facture' | 'avoir' },
  acompteOuInconnu: boolean,
): OperationFacturee {
  const s = saisieDesMentions(f)
  return {
    type: f.type, acompteOuInconnu, prestation: s.prestation,
    datePrestation: s.datePrestation, periodeDebut: s.periodeDebut, periodeFin: s.periodeFin,
  }
}

export interface PrestationAFacturer {
  // La pastille de la liste, courte.
  libelle: string
  // La phrase entière, en infobulle et pour les lecteurs d'écran.
  phrase: string
}

/**
 * Dans la liste : un BROUILLON dont l'opération est réalisée, et le jour où sa facture devait s'émettre passé, attend
 * encore d'être émis (FAC-014). Muet sur une facture validée, un avoir, un acompte, une opération datée de la facture.
 */
export function avisDeLaPrestationAFacturer(
  statut: 'brouillon' | 'validee',
  o: OperationFacturee,
  aujourdHui: string,
): PrestationAFacturer | null {
  if (statut !== 'brouillon') return null
  const limite = facturerAuPlusTardLe(o)
  if (!limite || !DATE_CIVILE.test(aujourdHui) || aujourdHui <= limite.auPlusTard) return null
  return {
    libelle: `Réalisée le ${formatDate(limite.realisee)}`,
    phrase: `L’opération est réalisée le ${formatDate(limite.realisee)} et sa facture n’est pas encore émise : `
      + (limite.periodique
        ? `une facture de plusieurs opérations d’un même mois civil s’émet au plus tard à la fin de ce mois, le ${formatDate(limite.auPlusTard)} `
        : 'la facture s’émet dès la réalisation de la livraison ou de la prestation ')
      + `${SOURCE}.`,
  }
}

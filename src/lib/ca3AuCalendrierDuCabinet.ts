import type { EcheanceFiscale } from './echeancesFiscales'
import { dateEnLettres, echeancesTva } from './echeancierClient'
import type { PeriodiciteTva, StatutTva } from './types'

// LA CA3 AU CALENDRIER DU CABINET (comparaison n° 5, TVA-271). « Mon échéancier » du client annonce la CA3 au mois depuis C1 ;
// la Vue d'ensemble du cabinet ne la disait que dans le point de retard. Les périodes et la fenêtre sont celles du client,
// par la MÊME fonction (`echeancesTva`, lib/echeancierClient.ts), jamais recopiée : seule la phrase change, aux mots du
// cabinet. Module PUR : « aujourd'hui » (le jour de Paris) et le dossier sont des paramètres.
//
// Le dossier dit ce qui s'affiche, comme chez le client : une CA3 pour un dossier redevable seulement, selon sa périodicité ;
// en franchise, exonéré, ou statut à préciser (nul : illisible ou pas encore posé), rien — la Vue d'ensemble le dit déjà
// ailleurs (le paramétrage à finir), et un calendrier ne devine pas un statut.

/** Une échéance dont seul le MOIS est sûr : `date` est le premier jour de ce mois. */
export interface EcheanceAuMois extends EcheanceFiscale {
  impot: 'TVA'
  auMois: true
}

export function estAuMois(e: EcheanceFiscale): e is EcheanceAuMois {
  return (e as Partial<EcheanceAuMois>).auMois === true
}

// Le jour limite (CGI, ann. IV, art. 39) va du 15 au 24 du mois selon la forme de l'entreprise, son nom ou son SIREN : il ne se
// calcule pas ici. Le régime simplifié (CA12) ne se dit pas en base (TVA-258) : un dossier qui y serait se reconnaît à la main.
export const CONDITION_CA3_DU_CABINET =
  'Pour un dossier redevable de la TVA au régime réel, selon sa périodicité. Le jour limite, du 15 au 24 du mois, dépend de la '
  + 'forme de l’entreprise, de son nom ou de son SIREN (CGI, ann. IV, art. 39) : il ne se calcule pas ici. Un dossier au régime '
  + 'simplifié (CA12) n’est pas dit en base : ces échéances ne le concernent pas.'

/** Les CA3 des douze mois à venir, au cabinet : celles que le client voit, aux mots du cabinet ; aucune hors d'un dossier redevable. */
export function ca3AuCalendrierDuCabinet(aujourdHui: string, statut: StatutTva | null, periodicite: PeriodiciteTva): EcheanceAuMois[] {
  if (statut !== 'redevable') return []
  return echeancesTva(aujourdHui, periodicite).map((e) => ({
    id: e.id, date: e.date, impot: 'TVA', auMois: true, libelle: e.libelle, condition: CONDITION_CA3_DU_CABINET,
  }))
}

/** La date telle que le calendrier du cabinet la dit : « courant janvier 2027 » au mois, sinon `formatJour`. */
export function dateDuCalendrier(e: EcheanceFiscale, formatJour: (date: string) => string): string {
  return estAuMois(e) ? dateEnLettres({ date: e.date, auMois: true }) : formatJour(e.date)
}

/** Le jour qui décide de l'imminence : au mois, le 15, le plus tôt que le jour limite puisse tomber ; sinon la date. */
export function jourDImminence(e: EcheanceFiscale): string {
  return estAuMois(e) ? `${e.date.slice(0, 8)}15` : e.date
}

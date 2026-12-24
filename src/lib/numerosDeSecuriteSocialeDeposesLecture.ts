import { chercherParLeTexte } from './bordereauxDeposesLecture'
import {
  ciblesDesNumerosDeSecuriteSociale, PREFILTRE_DES_NUMEROS_DE_SECURITE_SOCIALE, type RechercheDesNumerosDeSecuriteSociale,
} from './numerosDeSecuriteSocialeDeposes'

// LA RECHERCHE DES NUMÉROS DE SÉCURITÉ SOCIALE DÉJÀ DÉPOSÉS (PATIENT-DOC-Q1 (A) ; la règle : lib/numerosDeSecuriteSocialeDeposes.ts),
// sur un clic du cabinet, derrière le drapeau de lib/numerosDeSecuriteSocialeDrapeau.ts. La lecture des bordereaux, commune
// (`chercherParLeTexte`) : chaque lecture EN ENTIER, une seule partielle et rien ne se conclut ; le texte jugé dans ce
// navigateur puis oublié — ni état d'écran, ni journal, ni envoi. Ne rejette jamais.
export function chercherLesNumerosDeSecuriteSocialeDeposes(dossierId: string): Promise<RechercheDesNumerosDeSecuriteSociale> {
  return chercherParLeTexte(dossierId, { match: PREFILTRE_DES_NUMEROS_DE_SECURITE_SOCIALE }, ciblesDesNumerosDeSecuriteSociale)
}

import { supabase } from './supabase'
import {
  attesterLaSauvegarde, lireLaDerniereSauvegarde, type Attestation, type ClientDesSauvegardes, type DerniereSauvegarde,
} from './sauvegardesTelechargees'

// LES SAUVEGARDES TÉLÉCHARGÉES (SAUVQ1-Q1 (A)) : la lecture et l'attestation sur le client de l'application. Ce qui se décide
// (le drapeau, la borne, les états, la phrase) vit dans lib/sauvegardesTelechargees.ts, pur et testé sur un faux client ; ce
// module ne fait que lui passer le vrai — la carte de la sauvegarde et l'onglet Informations le doublent dans leurs tests.

/** Le client de l'application, sous la forme que le module attend (une lecture et un appel de fonction). Une conversion, pas
 *  une affectation : le client de supabase-js porte ces deux chaînes (`from(…).select(…).eq(…).order(…).order(…).limit(…)
 *  .maybeSingle()` et `rpc(…)`), mais le compilateur ne sait pas les comparer à l'interface sans y passer une profondeur
 *  d'instanciation qu'il refuse (TS2589). */
const CLIENT = supabase as unknown as ClientDesSauvegardes

/** La dernière sauvegarde téléchargée du dossier, gardée en base. Ne lève jamais. */
export function lireLaDerniereSauvegardeDuDossier(dossierId: string): Promise<DerniereSauvegarde> {
  return lireLaDerniereSauvegarde(CLIENT, dossierId)
}

/** Atteste une sauvegarde du dossier, téléchargée, de `nbLignes` lignes. Ne lève jamais. */
export function attesterLaSauvegardeDuDossier(dossierId: string, nbLignes: number): Promise<Attestation> {
  return attesterLaSauvegarde(CLIENT, dossierId, nbLignes)
}

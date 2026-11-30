import { supabase } from './supabase'
import {
  lireLaPurgeable, purger, type ClientDesPurges, type IssueDeLaPurge, type Purgeable, type QuoiPurger,
} from './purgesDeMinimisation'

// LES DEUX PURGES DE MINIMISATION (RGPD5-Q1 et Q2 (A)) : le compte et la purge sur le client de l'application. Ce qui se
// décide (le drapeau, les états, les phrases, la confirmation) vit dans lib/purgesDeMinimisation.ts, pur et testé sur un faux
// client ; ce module ne fait que lui passer le vrai — les sections de l'onglet Informations le doublent dans leurs tests.

/** Le client de l'application, sous la forme que le module attend (un appel de fonction). Une conversion, pas une affectation :
 *  le compilateur ne compare pas `rpc` de supabase-js à l'interface sans une profondeur d'instanciation qu'il refuse (TS2589). */
const CLIENT = supabase as unknown as ClientDesPurges

/** Ce qu'une purge retirerait maintenant, pour le dossier. Ne lève jamais. */
export function lireLaPurgeableDuDossier(quoi: QuoiPurger, dossierId: string): Promise<Purgeable> {
  return lireLaPurgeable(CLIENT, quoi, dossierId)
}

/** Purge, pour le dossier. Ne lève jamais. */
export function purgerDuDossier(quoi: QuoiPurger, dossierId: string): Promise<IssueDeLaPurge> {
  return purger(CLIENT, quoi, dossierId)
}

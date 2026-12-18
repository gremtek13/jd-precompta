// LES CONSTATS DU CONTRE-CALCUL DE LA 2035 (lot du 18/12/2026) — ce que l'outil indépendant (contreCalcul2035.mjs) recalcule
// autrement que l'application, d'après une source publique, et que la suite ne garde PAS (aucun `it.fails` : un constat se
// rejoue à la main, il attend la réponse du cabinet). Il compare les moteurs eux-mêmes, sans base :
//
//     node outils/fec/lancer.mjs constats
//
// Rend 1 tant qu'un constat demeure, 0 le jour où l'application suit la source (ou le cabinet la règle autrement : on retire
// alors le constat, avec le renvoi de sa décision).
//
// CONSTAT 1 — LE BARÈME D'UN VÉHICULE 100 % ÉLECTRIQUE (question CC2035-Q1). L'application applique, pour un véhicule électrique,
// les TABLEAUX publiés de l'administration (coefficients déjà majorés et arrondis au millième : 5 CV, 0,763 | 0,428 + 1 674 |
// 0,512 ; lib/baremeKilometrique.ts, et `indemnite_kilometrique_centimes` en base, qui vérifie l'écriture du forfait). Le texte
// est autre : CGI, ann. IV, art. 6 B, II, repris par BOI-BAREME-000001-20230720, § 5 : « le montant des frais de déplacement
// calculés en application du barème est majoré de 20 % pour les véhicules électriques » — la majoration porte sur le MONTANT
// calculé au barème thermique, et le § 7 dit que les tableaux « ne présentent qu'un caractère indicatif ». Les coefficients
// arrondis font perdre jusqu'à 0,4 millième d'euro par kilomètre : 5 CV électrique, 8 000 km, l'application déduit 5 098,00 €,
// le texte 4 251,00 × 1,2 = 5 101,20 €. L'écart va dans les deux sens selon la ligne (un coefficient arrondi vers le haut ou vers
// le bas) ; mesuré de 0 à 40 000 km, il atteint 16 € (4 CV, 39 978 km).
//
// CONSTAT 2 (une note, pas un défaut) — LE PREMIER JOUR DE L'AMORTISSEMENT (question CC2035-Q2). L'application compte le jour de
// mise en service (PCG, art. 214-13) ; l'exemple du § 220 de BOI-BIC-AMT-20-20-30 (« 10 000 € x 15/360 » pour un bien mis en
// service le 15 décembre) ne le compte pas, quand celui du § 330 (« 90/360 » d'octobre à décembre) le compte. Les exemples du
// BOFiP ne tranchent pas : l'outil suit l'application, ÉCART DÉCLARÉ (`jour-de-mise-en-service`). Mesuré ici sur un bien type.

import { BAREMES, indemniteKilometriqueCentimes, type TypeVehicule } from '../../src/lib/baremeKilometrique'
import { indemniteKilometrique } from './contreCalcul2035.mjs'

const euros = (c: number) => `${(c / 100).toFixed(2).replace('.', ',')} €`
let constats = 0

// ── Constat 1 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
const LIGNES: [TypeVehicule, number[]][] = [['voiture', [3, 4, 5, 6, 7]], ['moto', [2, 5, 6]], ['cyclomoteur', [0]]]
const exemples: string[] = []
let pire = { ecart: 0, ou: '' }
let ecarts = 0, cas = 0
for (const [type, puissances] of LIGNES) {
  for (const puissance of puissances) {
    for (let km = 0; km <= 40_000; km += 1) {
      cas++
      const app = indemniteKilometriqueCentimes({ type, puissanceFiscale: puissance, kmProfessionnel: km, electrique: true }, 2025, BAREMES)
      const nous = indemniteKilometrique(2025, { type, puissance, km, electrique: true })
      if (app === null || nous.centimes === undefined) throw new Error(`barème illisible : ${type} ${puissance} ${km}`)
      const ecart = nous.centimes - Number(app)
      if (ecart !== 0) ecarts++
      if (Math.abs(ecart) > Math.abs(pire.ecart)) pire = { ecart, ou: `${type} ${puissance} CV, ${km} km : application ${euros(Number(app))}, texte ${euros(nous.centimes)}` }
      if ([5000, 8000, 15000, 25000].includes(km) && type === 'voiture' && puissance === 5) {
        exemples.push(`  voiture 5 CV électrique, ${km} km : application ${euros(Number(app))}, art. 6 B, II ${euros(nous.centimes)} (écart ${euros(ecart)})`)
      }
    }
  }
}
console.log('CONSTAT 1 — le barème d’un véhicule électrique (CC2035-Q1)')
for (const e of exemples) console.log(e)
console.log(`  ${ecarts} kilométrages sur ${cas} diffèrent ; le plus grand écart : ${euros(pire.ecart)} (${pire.ou})`)
if (ecarts > 0) constats++

// ── Constat 2 ──────────────────────────────────────────────────────────────────────────────────────────────────────────
// Le bien de l'exemple du § 220 : 10 000 € sur cinq ans, mis en service le 15 décembre. Le BOFiP : 10 000 × 1/5 × 15/360.
const boFip = Math.round(1_000_000 / 5 * 15 / 360)
const application = Math.round(1_000_000 / 5 * 16 / 360)
console.log('CONSTAT 2 — le premier jour de l’amortissement (CC2035-Q2, une note)')
console.log(`  10 000 € sur 5 ans, mis en service le 15/12 : l’exemple du § 220 ${euros(boFip)}, l’application ${euros(application)} (16 jours) ;`)
console.log('  le § 330 compte 90 jours d’octobre à décembre, le premier compris : les exemples ne tranchent pas, rien n’est compté ici.')

process.exitCode = constats > 0 ? 1 : 0

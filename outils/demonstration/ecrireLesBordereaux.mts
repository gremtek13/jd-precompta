// ÉCRIT LES BORDEREAUX DE LA DÉMONSTRATION (02/12/2026, DEMO5) depuis l'export des paiements déjà écrit, sans réplique :
//
//     node outils/demonstration/lancer.mjs bordereaux
//
// script.mts fait la même chose à chaque génération (après l'export) ; cet outil sert quand seul le PDF manque ou change. Il
// pose l'empreinte du PDF dans `manifeste.json`, que src/lib/scriptDeDemonstration.test.ts confronte au fichier.
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { FICHIER_DES_BORDEREAUX, FICHIER_DES_PAIEMENTS, lotsDeLExport, pdfDesBordereaux } from './bordereaux.mts'

const ICI = new URL('.', import.meta.url).pathname
const lots = lotsDeLExport(readFileSync(`${ICI}/fichiers/${FICHIER_DES_PAIEMENTS}`, 'utf8'))
const octets = await pdfDesBordereaux(lots)
writeFileSync(`${ICI}/fichiers/${FICHIER_DES_BORDEREAUX}`, octets)
const manifeste = JSON.parse(readFileSync(`${ICI}/manifeste.json`, 'utf8')) as { fichiers: Record<string, string> }
manifeste.fichiers[FICHIER_DES_BORDEREAUX] = createHash('sha256').update(octets).digest('hex')
writeFileSync(`${ICI}/manifeste.json`, `${JSON.stringify(manifeste, null, 2)}\n`)
console.log(`${FICHIER_DES_BORDEREAUX} : ${lots.length} lots, ${lots.reduce((s, l) => s + l.factures.length, 0)} factures, ${octets.length} octets.`)

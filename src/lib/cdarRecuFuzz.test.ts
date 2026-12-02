// @vitest-environment jsdom
// LA LECTURE DES STATUTS REÇUS, ABÎMÉE PAR MILLIERS (relecture adverse FE2, 02/12/2026). cdarRecuCopie.test.ts confronte
// déjà la copie de plateforme-agreee à ce module sur quatre mille messages abîmés ; ici, le module est confronté à un AUTRE
// analyseur — celui de jsdom (saxes, strict, espaces de noms résolus) — et à ses propres promesses : ne jamais lever, ne
// jamais accepter un document que XML 1.0 refuse, lire le même message sous d'autres préfixes, refuser un message qui
// répète une donnée décisive au lieu d'en choisir une, et ne rendre que des valeurs de la forme que la base garde.
// Des messages FICTIFS (outils/facturation/cdar/), abîmés d'une graine fixe (`tirage`).
import { beforeAll, describe, expect, it } from 'vitest'
import { entierTire, tirage } from '../test/encaissementsBatterie'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { ECHOS_RECUS, EXEMPLES_RECUS } from '../test/cdarRecu'
import { analyserXmlRecu, LONGUEUR_MAX_TEXTE_RECU, lireStatutRecu, type LectureStatutRecu } from './cdarRecu'

const GRAINE = 20261202
const COMBIEN = 6000
const RAM = 'urn:un:unece:uncefact:data:standard:ReusableAggregateBusinessInformationEntity:100'

// Lus par leur chemin depuis la racine : sous jsdom, `import.meta.url` n'est pas un fichier (messageRecu ne s'y lit pas).
const CDAR = resolve(process.cwd(), 'outils/facturation/cdar')
const lu = (dossier: string, nom: string) => readFileSync(resolve(CDAR, dossier, nom), 'utf8')
const MESSAGES = [...EXEMPLES_RECUS.map((e) => lu('recus', e.fichier)), ...ECHOS_RECUS.map((e) => lu('exemples', e.fichier))]

// Les éléments d'un message, par leur balise ouvrante : un sous-arbre se retire ou se répète tel qu'écrit.
function sousArbres(m: string): { debut: number; fin: number }[] {
  const sortie: { debut: number; fin: number }[] = []
  const ouvrante = /<([A-Za-z_][\w.-]*:[A-Za-z_][\w.-]*)[^>]*?(\/?)>/g
  for (let x = ouvrante.exec(m); x !== null; x = ouvrante.exec(m)) {
    if (x[2] === '/') { sortie.push({ debut: x.index, fin: x.index + x[0].length }); continue }
    const fermante = m.indexOf(`</${x[1]}>`, x.index)
    if (fermante > 0) sortie.push({ debut: x.index, fin: fermante + x[1].length + 3 })
  }
  return sortie
}

const INSERTIONS = [
  '&#x41;', '&#65;', '&#xD800;', '&#0;', '&#x10FFFF;', '&#x110000;', '&inconnue;', '&lt;', '&amp', '&#;', '<![CDATA[ x ]]>', ']]>',
  '<!-- c -->', '<!-- a--b -->', '<?pi x?>', '<?xml version="1.0"?>', '﻿', '\u0000', '￾', ' ', '\r', '\r\n', '<x:y/>',
  '<ram:Reason>motif</ram:Reason>', 'é', '"', "'", '<', '>', '=', '<!DOCTYPE x>', '<!ENTITY e "x">', '\ud83e', '🦷',
]

function abime(t: () => number, m: string): string {
  const i = entierTire(t, m.length + 1)
  const arbres = sousArbres(m)
  const sorte = entierTire(t, 9)
  // Un message déjà tronqué peut n'avoir plus aucun élément : on y insère.
  if (arbres.length === 0 && [1, 2, 5].includes(sorte)) return m.slice(0, i) + INSERTIONS[entierTire(t, INSERTIONS.length)] + m.slice(i)
  switch (sorte) {
    case 0: return m.slice(0, i) + INSERTIONS[entierTire(t, INSERTIONS.length)] + m.slice(i)
    case 1: { // un sous-arbre retiré
      const a = arbres[entierTire(t, arbres.length)]
      return m.slice(0, a.debut) + m.slice(a.fin)
    }
    case 2: { // un sous-arbre répété
      const a = arbres[entierTire(t, arbres.length)]
      return m.slice(0, a.fin) + m.slice(a.debut, a.fin) + m.slice(a.fin)
    }
    case 3: { // un préfixe lié à un autre espace de noms
      const p = ['ram', 'rsm', 'udt', 'qdt'][entierTire(t, 4)]
      return m.replace(new RegExp(`xmlns:${p}="[^"]*"`), `xmlns:${p}="urn:autre"`)
    }
    case 4: return m.slice(0, i) // tronqué
    case 5: { // un texte très long dans un élément simple
      const a = arbres.filter((x) => !m.slice(x.debut, x.fin).slice(1).includes('<'.concat('ram')))
      const b = a.length > 0 ? a[entierTire(t, a.length)] : arbres[0]
      const fin = m.lastIndexOf('</', b.fin - 1)
      return fin > b.debut ? m.slice(0, fin) + 'é'.repeat(1 + entierTire(t, 6000)) + m.slice(fin) : m
    }
    case 6: return m.replace(/>\s*</, `><!--${'-'.repeat(entierTire(t, 3))}-->`.concat('<'))
    case 7: return m.replace(/ (\w+)="/, (_x, a: string) => ` ${a}="1" ${a}="`)
    default: return `${'<'.repeat(entierTire(t, 2))}${m}${'>'.repeat(entierTire(t, 2))}`
  }
}

const t = tirage(GRAINE)
const ABIMES = Array.from({ length: COMBIEN }, () => {
  let m = MESSAGES[entierTire(t, MESSAGES.length)]
  const n = 1 + entierTire(t, 3)
  for (let k = 0; k < n; k++) m = abime(t, m)
  return m
})

function domAccepte(xml: string): Document | null {
  try {
    const d = new DOMParser().parseFromString(xml, 'application/xml')
    return d.getElementsByTagNameNS('*', 'parsererror').length > 0 ? null : d
  } catch {
    return null
  }
}

function lire(xml: string): LectureStatutRecu {
  try {
    return lireStatutRecu(xml)
  } catch (e) {
    throw new Error(`lireStatutRecu a levé (${String(e)}) sur : ${xml.slice(0, 200)}`)
  }
}

// Ce qu'un message lisible doit tenir pour être gardé : la forme des colonnes de la base. Rend la liste des écarts.
function formesFautives(lu: Extract<LectureStatutRecu, { lu: unknown }>['lu']): string[] {
  const fautes: string[] = []
  if (!/^\d{3}$/.test(lu.code)) fautes.push(`code ${lu.code}`)
  if (lu.reference.length === 0 || /\p{Cc}/u.test(lu.reference)) fautes.push('référence')
  if (lu.siren !== null && !/^\d{9}$/.test(lu.siren)) fautes.push(`siren ${lu.siren}`)
  if (lu.dateObjet !== null && !/^\d{4}-\d{2}-\d{2}$/.test(lu.dateObjet)) fautes.push(`date ${lu.dateObjet}`)
  if (lu.emisLe !== null && !/^\d{14}$/.test(lu.emisLe)) fautes.push(`émis le ${lu.emisLe}`)
  for (const texte of [lu.motifs, lu.commentaire]) {
    if (texte !== null && ([...texte].length > LONGUEUR_MAX_TEXTE_RECU || /\p{Cc}/u.test(texte))) fautes.push('texte')
  }
  for (const montant of lu.montants) if (!/^-?\d+(\.\d{1,6})?$/.test(montant.montant)) fautes.push(`montant ${montant.montant}`)
  return fautes
}

// Le numéro de l'objet (MDT-87) tel que l'analyseur de jsdom le lit : null s'il refuse le document, [] sans élément.
function referenceSelonLeDom(m: string): string[] | null {
  const d = domAccepte(m)
  if (d === null) return null
  const ref = [...d.getElementsByTagNameNS(RAM, 'ReferenceReferencedDocument')][0]
  if (!ref) return []
  return [...ref.children].filter((e) => e.namespaceURI === RAM && e.localName === 'IssuerAssignedID')
    .map((e) => (e.textContent ?? '').replace(/[ \t\n]+/g, ' ').trim())
}

describe('la lecture des statuts reçus, abîmés par milliers', () => {
  // Chaque message abîmé lu une fois par chacun des deux analyseurs, dans le `beforeAll` (jamais en relevant le délai d'un test).
  const LECTURES: { m: string; l: LectureStatutRecu; a: ReturnType<typeof analyserXmlRecu>; dom: string[] | null }[] = []
  beforeAll(() => {
    for (const m of ABIMES) LECTURES.push({ m, l: lire(m), a: analyserXmlRecu(m), dom: referenceSelonLeDom(m) })
  }, 240_000)

  it('ne lève jamais, et rend des deux sortes : lisibles et refusés', () => {
    expect(LECTURES.filter((x) => 'lu' in x.l).length).toBeGreaterThan(COMBIEN / 8)
    expect(LECTURES.filter((x) => 'refus' in x.l && x.l.refus === 'illisible').length).toBeGreaterThan(COMBIEN / 5)
    expect(LECTURES.filter((x) => 'refus' in x.l && x.l.refus === 'ambigu').length).toBeGreaterThan(50)
  })

  it('n’accepte aucun document que l’analyseur strict de jsdom refuse', () => {
    const laxistes = LECTURES.filter((x) => 'racine' in x.a && x.dom === null)
    expect(laxistes.map((x) => x.m.slice(0, 300))).toEqual([])
  })

  it('ce qu’il lit, l’autre analyseur le lit aussi : le numéro de l’objet (MDT-87)', () => {
    const lus = LECTURES.filter((x) => 'lu' in x.l)
    const ecarts = lus.filter((x) => 'lu' in x.l && (x.dom?.length !== 1 || x.dom[0] !== x.l.lu.reference))
    expect(ecarts.map((x) => ({ dom: x.dom, lu: 'lu' in x.l ? x.l.lu.reference : null }))).toEqual([])
    expect(lus.length).toBeGreaterThan(COMBIEN / 8)
  })

  it('ne rend que des valeurs de la forme que la base garde', () => {
    const fautives = LECTURES.flatMap((x) => ('lu' in x.l ? formesFautives(x.l.lu) : []))
    expect(fautives).toEqual([])
  })

  it('lit un message de même sous d’autres préfixes, et sous un espace de noms par défaut', () => {
    for (const m of MESSAGES) {
      const attendu = lire(m)
      const autres = m.replace(/xmlns:ram=/g, 'xmlns:zz9=').replace(/(<\/?)ram:/g, '$1zz9:')
      expect(lire(autres)).toEqual(attendu)
      // ram en espace par défaut : ses éléments sans préfixe, les autres gardent le leur.
      const parDefaut = m.replace(/xmlns:ram=/g, 'xmlns=').replace(/(<\/?)ram:/g, '$1')
      expect(lire(parDefaut)).toEqual(attendu)
    }
  })

  it('refuse, sans choisir, un message qui répète une donnée décisive', () => {
    for (const m of MESSAGES) {
      if (!('lu' in lire(m))) continue
      for (const nom of ['ProcessConditionCode', 'IssuerAssignedID', 'ReferenceReferencedDocument', 'AcknowledgementDocument']) {
        const balise = new RegExp(`<(\\w+):${nom}>[\\s\\S]*?</\\1:${nom}>`)
        const x = balise.exec(m)
        if (!x) continue
        const double = m.slice(0, x.index + x[0].length) + x[0] + m.slice(x.index + x[0].length)
        expect(lire(double), nom).toMatchObject({ refus: 'ambigu' })
      }
    }
  })
})

import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { beforeAll, describe, expect, it } from 'vitest'
import { entierTire, tirage } from '../test/encaissementsBatterie'

// UN NOM QUI EMBARQUE UNE ADRESSE IP NE REÇOIT PAS LE SECRET D'UNE CONNEXION (`plateforme-agreee`, bloc ADRESSES,
// relecture des Edge Functions du 01/01/2027, constat edge-plateforme-agreee-1#1).
//
// La fonction envoie l'identifiant, le secret puis le jeton d'une connexion à deux adresses saisies (le service des flux,
// celui des jetons), et suit la redirection d'un fichier : `hoteRefuse` refuse un nom dont le DNS public ramène une
// adresse choisie par qui l'écrit. Il ne voyait que l'IPv4 à points bordée de points et l'IPv4 à tirets :
// « 0--1.sslip.io » (::1), « fd00--1.sslip.io » (fd00::1), « www-10.0.0.1.sslip.io », « 7f000001.sslip.io » passaient.
//
// L'ORACLE est la grammaire du service lui-même, nip.io et sslip.io n'en faisant qu'un (« the domains nip.io and
// sslip.io are interchangeable », https://nip.io) : ses expressions, recopiées de sa source publique
// (github.com/cunnie/sslip.io, xip/xip.go, relue le 01/01/2027), `[[:xdigit:]]` écrit `[0-9A-Fa-f]`. Tout nom que cette
// grammaire lit comme une adresse doit être refusé — des formes écrites une à une, puis une batterie tirée d'une graine
// fixe, qui compte ce qu'elle éprouve (un plancher distingue « zéro faute » d'« aveugle »). Les noms honnêtes que la
// règle ne doit pas prendre sont écrits à part ; ce qu'elle refuse de plus que le service est dit, et gardé.

const SOURCE = readFileSync(new URL('../../supabase/functions/plateforme-agreee/index.ts', import.meta.url), 'utf8')

function bloc(nom: string): string {
  const debut = SOURCE.indexOf(`// ── DÉBUT ${nom} `)
  const fin = SOURCE.indexOf(`// ── FIN ${nom} `)
  expect(debut, `bornes « ${nom} » introuvables — garde-fou à remettre à jour`).toBeGreaterThan(-1)
  expect(fin).toBeGreaterThan(debut)
  return SOURCE.slice(debut, fin)
}

type Adresse = { url: string; hote: string } | { refus: string }
interface Bloc {
  hoteRefuse: (hote: string) => string | null
  adresseNettoyee: (saisie: unknown, libelle: string, retirerVersion: boolean) => Adresse
  cibleRedirection: (location: string | null, depuis: string) => { url: string } | { refus: string }
}
let A: Bloc

beforeAll(() => {
  // Le bloc SEUL, transpilé et exécuté : tout nom qu'il emprunterait au reste du fichier lèverait.
  const js = ts.transpileModule(bloc('ADRESSES'), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
  A = new Function(`${js}\nreturn { hoteRefuse, adresseNettoyee, cibleRedirection }`)() as Bloc
})

const X = '[0-9A-Fa-f]'
/** xip/xip.go : ipv4REDots, ipv4REDashes, ipv4REHex, ipv6RE (ses sept morceaux, bout à bout), ipv6REHex. */
const GRAMMAIRE_DU_SERVICE: Record<string, RegExp> = {
  ipv4REDots: /(^|[.-])(((25[0-5]|(2[0-4]|1\d|[1-9])?\d)\.){3}(25[0-5]|(2[0-4]|1\d|[1-9])?\d))($|[.-])/,
  // « \- » dans la source du service : un tiret seul, hors d'une classe.
  ipv4REDashes: /(^|[.-])(((25[0-5]|(2[0-4]|1\d|[1-9])?\d)-){3}(25[0-5]|(2[0-4]|1\d|[1-9])?\d))($|[.-])/,
  ipv4REHex: new RegExp(`(^|[.-])(${X}{8})($|[.-])`),
  ipv6RE: new RegExp([
    `(^|[.-])((${X}{1,4}-){7}${X}{1,4}|(${X}{1,4}-){1,7}-|(${X}{1,4}-){1,6}-`,
    `${X}{1,4}|(${X}{1,4}-){1,5}(-${X}{1,4}){1,2}|(${X}{1,4}-){1,4}`,
    `(-${X}{1,4}){1,3}|(${X}{1,4}-){1,3}(-${X}{1,4}){1,4}|(${X}{1,4}-){1,2}`,
    `(-${X}{1,4}){1,5}|${X}{1,4}-((-${X}{1,4}){1,6})|-((-${X}{1,4}){1,7}|-)|`,
    `fe80-(-${X}{0,4}){0,4}%[\\da-zA-Z]+|--(ffff(-0{1,4})?-)?((25[0-5]|(2[0-4]|1?\\d)?\\d)\\.){3}`,
    `(25[0-5]|(2[0-4]|1?\\d)?\\d)|(${X}{1,4}-){1,4}-((25[0-5]|(2[0-4]|1?\\d)?\\d)\\.){3}`,
    `(25[0-5]|(2[0-4]|1?\\d)?\\d))($|[.-])`,
  ].join('')),
  ipv6REHex: new RegExp(`(^|\\.)(${X}{32})($|\\.)`),
}
const luCommeUneAdresse = (hote: string) => Object.values(GRAMMAIRE_DU_SERVICE).some((r) => r.test(hote))

describe('plateforme-agreee — un nom qui embarque une adresse IP', () => {
  it('l’oracle lit bien les exemples de la page de nip.io, et eux seuls parmi ses témoins', () => {
    // https://nip.io, son tableau d'exemples ; « 40B01609 » s'écrit en minuscules, comme `new URL` rend l'hôte.
    for (const hote of ['64.176.22.9.nip.io', '64-176-22-9.nip.io', 'www.192.168.0.1.nip.io', 'www.192-168-0-1.nip.io',
      'www-10-9-8-1.nip.io', '--1.nip.io', '2001-19f0-c800-2315--0.nip.io', '40b01609.nip.io']) {
      expect(luCommeUneAdresse(hote), hote).toBe(true)
    }
    for (const hote of ['nip.io', 'www.nip.io', 'api.superpdp.tech', 'xn--pte-ila.fr']) expect(luCommeUneAdresse(hote), hote).toBe(false)
  })

  it('refuse chaque forme du service : points, tirets, hexadécimal compact, IPv6 à tirets, avec ou sans sous-domaine', () => {
    const formes = [
      // Les exemples de https://nip.io (« --1 » commence par un tiret : refusé plus tôt, nom de domaine non public).
      '64.176.22.9.nip.io', '64-176-22-9.nip.io', 'www.192.168.0.1.nip.io', 'www.192-168-0-1.nip.io', 'www-10-9-8-1.nip.io',
      '2001-19f0-c800-2315--0.nip.io', '40b01609.nip.io',
      // Le constat : l'IPv6 abrégée à tirets, boucle et réseau privé.
      '0--1.sslip.io', 'fd00--1.sslip.io', 'app.2a01-4f8-c17-b8f--2.sslip.io', 'fe80--1.sslip.io', '1---x.sslip.io',
      // Derrière un sous-domaine, par un point ou par un tiret.
      'www.0--1.sslip.io', 'www-0--1.sslip.io', 'www---1.sslip.io', 'a.b.fd00--1.nip.io',
      // L'IPv6 entière, et celle qui finit par une IPv4 (« ::ffff:10.0.0.1 », « 64:ff9b::10.0.0.1 »).
      '0-0-0-0-0-0-0-1.sslip.io', 'www-0-0-0-0-0-0-0-1.sslip.io', 'www---ffff-10.0.0.1.sslip.io', '64-ff9b--10.0.0.1.sslip.io',
      // L'IPv4 à points bordée d'un tiret, devant ou derrière.
      'www-10.0.0.1.sslip.io', '10.0.0.1-www.sslip.io', 'a-169.254.169.254-b.nip.io',
      // L'hexadécimal compact : huit chiffres pour une IPv4, trente-deux pour une IPv6.
      '7f000001.sslip.io', '0a000001.nip.io', 'app-c0a801fc.nip.io', 'customer3-app-7f000101.nip.io', 'www.a9fea9fe.nip.io',
      `${'0'.repeat(31)}1.sslip.io`, `www.fd${'0'.repeat(29)}1.sslip.io`,
    ]
    for (const hote of formes) {
      expect(luCommeUneAdresse(hote), `l’oracle ne lit pas ${hote} — témoin à reprendre`).toBe(true)
      expect(A.hoteRefuse(hote), hote).toBe('embarque une adresse IP')
    }
  })

  it('refuse les deux adresses saisies du constat, et la même forme dans une redirection de fichier', () => {
    const flux = A.adresseNettoyee('https://0--1.sslip.io/api', 'L’adresse du service des flux', true)
    const jeton = A.adresseNettoyee('https://fd00--1.sslip.io/token', 'L’adresse des jetons', false)
    expect(flux).toEqual({ refus: 'L’adresse du service des flux : « 0--1.sslip.io » embarque une adresse IP.' })
    expect(jeton).toEqual({ refus: 'L’adresse des jetons : « fd00--1.sslip.io » embarque une adresse IP.' })
    for (const location of ['https://0--1.sslip.io/f', 'https://www-10.0.0.1.sslip.io/f', 'https://7f000001.nip.io/f',
      `https://${'0'.repeat(31)}1.sslip.io/f`, 'https://2001-db8--1.nip.io/f?sig=1']) {
      expect(A.cibleRedirection(location, 'https://pa.fr/x'), location)
        .toEqual({ refus: 'redirection vers un hôte qui embarque une adresse IP' })
    }
  })

  it('laisse passer les noms honnêtes : un nom international, un « -- » hors d’une adresse, des chiffres dans un nom', () => {
    const honnetes = [
      'xn--pte-ila.fr', 'xn--pl-6ka.fr', 'www.xn--caf-dma.fr', 'pa.xn--p1ai', 'xn--80ak6aa92e.com',
      'mon--portail.fr', 'b2b--pdp.fr', 'api--v2.pa.fr', 'pdp--recette.exemple.fr', 'x---y.pa.fr',
      'api2.pa.fr', '2026.pa.fr', 'v1.2.pa.fr', '1.2.3.pa.fr', 'pdp-1.pa.fr', '10-0-0.pa.fr', '127.pa.fr', 'app-2a.pa.fr',
      'cafe.pa.fr', 'face-b00c.pa.fr', 'dead-beef-cafe.pa.fr', 'a1b2c3d.pa.fr', 'a1b2c3d4e.pa.fr', 'api-1234-5678.pa.fr',
      'api.superpdp.tech', 's3.eu-west-3.amazonaws.com', 'nip.io', 'www.sslip.io',
    ]
    for (const hote of honnetes) expect(A.hoteRefuse(hote), hote).toBeNull()
    // La saisie d'un nom international, rendue sous sa forme ASCII : acceptée comme hier.
    expect(A.adresseNettoyee('https://pâte.fr/flux', 'L’adresse', true)).toEqual({ url: 'https://xn--pte-ila.fr/flux', hote: 'xn--pte-ila.fr' })
  })

  it('ce qu’elle refuse de plus que le service se refuse en le disant, du côté fermé', () => {
    // Un nombre au-delà de 255, des points et des tirets mêlés : aucune adresse pour le service, refusés ici.
    for (const hote of ['999.999.999.999.pa.fr', '10-0.0-1.pa.fr']) {
      expect(luCommeUneAdresse(hote), hote).toBe(false)
      expect(A.hoteRefuse(hote), hote).toBe('embarque une adresse IP')
    }
    // Un segment de huit ou de trente-deux chiffres hexadécimaux, quel que soit le domaine : une date, une empreinte,
    // l'identifiant d'un compte de stockage. Le commentaire du bloc le dit ; un changement de cette règle passe par ici.
    for (const hote of ['20270101.pa.fr', 'docs-a1b2c3d4.s3.eu-west-3.amazonaws.com', `${'ab'.repeat(16)}.r2.cloudflarestorage.com`]) {
      expect(A.hoteRefuse(hote), hote).toBe('embarque une adresse IP')
    }
  })

  it('une batterie tirée d’une graine fixe : aucun nom que le service lit comme une adresse n’est accepté', () => {
    const t = tirage(20270101)
    const HEX = '0123456789abcdef'
    const groupe = () => Array.from({ length: 1 + entierTire(t, 4) }, () => HEX[entierTire(t, 16)]).join('')
    const octet = () => String(entierTire(t, 256))
    const ipv6 = () => {
      const groupes = Array.from({ length: 8 }, groupe)
      if (entierTire(t, 4) === 0) return groupes.join('-')
      // Une suite de groupes retirée, « -- » à sa place : la forme abrégée, parfois à un bord.
      const debut = entierTire(t, 8)
      const fin = debut + entierTire(t, 8 - debut)
      return `${groupes.slice(0, debut).join('-')}--${groupes.slice(fin + 1).join('-')}`
    }
    const formes = [
      () => [octet(), octet(), octet(), octet()].join('.'),
      () => [octet(), octet(), octet(), octet()].join('-'),
      () => Array.from({ length: 8 }, () => HEX[entierTire(t, 16)]).join(''),
      () => Array.from({ length: 32 }, () => HEX[entierTire(t, 16)]).join(''),
      ipv6,
      () => `--ffff-${[octet(), octet(), octet(), octet()].join('.')}`,
    ]
    const AVANT = ['', 'www.', 'www-', 'app.', 'app-', 'a.b.', 'x-y-', 'xn--caf-dma.', 'cafe-']
    const APRES = ['.sslip.io', '.nip.io', '-api.sslip.io', '.ip.exemple.fr', '-x.nip.io', '.fr']
    let lus = 0, refusesPourAdresse = 0
    for (let i = 0; i < 20_000; i++) {
      const hote = AVANT[entierTire(t, AVANT.length)] + formes[entierTire(t, formes.length)]() + APRES[entierTire(t, APRES.length)]
      if (!luCommeUneAdresse(hote)) continue
      lus++
      const refus = A.hoteRefuse(hote)
      if (refus === null) throw new Error(`accepté, alors que le service le lit comme une adresse : ${hote}`)
      if (refus === 'embarque une adresse IP') refusesPourAdresse++
    }
    // Puis des suites quelconques de chiffres hexadécimaux, de lettres, de points et de tirets : la grammaire du
    // service juge seule ce qui est une adresse, la règle de la fonction doit la couvrir partout.
    const ALPHABET = '0123456789abcdef-.-.xnz'
    let quelconquesLus = 0
    for (let i = 0; i < 20_000; i++) {
      const hote = `${Array.from({ length: 3 + entierTire(t, 40) }, () => ALPHABET[entierTire(t, ALPHABET.length)]).join('')}.sslip.io`
      if (!luCommeUneAdresse(hote)) continue
      quelconquesLus++
      if (A.hoteRefuse(hote) === null) throw new Error(`accepté, alors que le service le lit comme une adresse : ${hote}`)
    }
    // Les planchers, sous ce que rend la graine (17 896, 15 345 et 1 660 le 01/01/2027) : la batterie éprouve bien des
    // adresses, et la plupart sont refusées pour leur adresse, non pour la seule forme du nom.
    expect(lus).toBeGreaterThan(17_000)
    expect(refusesPourAdresse).toBeGreaterThan(15_000)
    expect(quelconquesLus).toBeGreaterThan(1_500)
  })
})

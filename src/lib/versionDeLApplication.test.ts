import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { COMMIT_DE_L_APPLICATION, commitDuBuild, commitInjecte } from './versionDeLApplication'

// DOCV-Q1 (A) : le commit de l'application, injecté à la construction, que le manifeste du paquet d'archive écrit. La lecture se
// juge ici sans git ni réseau : `GITHUB_SHA` d'abord, git ensuite, rien quand git est absent, l'arbre sale ou la valeur mal formée.

const UN = '0123456789abcdef0123456789abcdef01234567'
const AUTRE = 'fedcba9876543210fedcba9876543210fedcba98'
const gitAbsent = (): string | null => { throw new Error('spawnSync git ENOENT') }

describe('le commit injecté à la construction (DOCV-Q1)', () => {
  it('GitHub Actions donne GITHUB_SHA, qui l’emporte sur git ; git absent, il tient seul', () => {
    expect(commitDuBuild({ GITHUB_SHA: UN }, () => AUTRE)).toBe(UN)
    expect(commitDuBuild({ GITHUB_SHA: `${UN.toUpperCase()}\n` }, gitAbsent)).toBe(UN)
  })

  it('sans GITHUB_SHA : git, s’il répond ; absent, hors d’un dépôt ou l’arbre sale, rien — la construction ne s’arrête pas', () => {
    expect(commitDuBuild({}, () => `${AUTRE}\n`)).toBe(AUTRE)
    expect(commitDuBuild({}, gitAbsent)).toBeNull()
    expect(commitDuBuild({}, () => null)).toBeNull()
    expect(commitDuBuild({ GITHUB_SHA: '' }, gitAbsent)).toBeNull()
  })

  it('une valeur qui n’a pas la forme d’un commit entier ne passe jamais', () => {
    expect(commitDuBuild({ GITHUB_SHA: UN.slice(0, 7) }, () => 'pas un commit')).toBeNull()
    expect(commitDuBuild({ GITHUB_SHA: `${UN}0` }, gitAbsent)).toBeNull()
    expect(commitInjecte(UN)).toBe(UN)
    for (const v of [undefined, null, 42, UN.toUpperCase(), UN.slice(1), '']) expect(commitInjecte(v)).toBeNull()
  })

  it('sous Vitest, qui ne lit pas vite.config.ts, la constante vaut rien, sans erreur de référence', () => {
    expect(COMMIT_DE_L_APPLICATION).toBeNull()
  })

  it('vite.config.ts injecte la constante que le module lit, par commitDuBuild', () => {
    const config = readFileSync(fileURLToPath(new URL('../../vite.config.ts', import.meta.url)), 'utf8')
    const module = readFileSync(fileURLToPath(new URL('./versionDeLApplication.ts', import.meta.url)), 'utf8')
    expect(config).toContain('__COMMIT_DE_L_APPLICATION__: JSON.stringify(commitDuBuild(process.env, lireLeCommitDeGit))')
    expect(module).toContain('declare const __COMMIT_DE_L_APPLICATION__: unknown')
    // Aucun appel réseau à la construction : git seul, en local.
    expect(config).not.toMatch(/fetch\(|https?:\/\/(?!vite\.dev)/)
  })
})

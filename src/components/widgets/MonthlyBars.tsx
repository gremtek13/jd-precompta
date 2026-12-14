import { useState } from 'react'
import { formatMoney } from '../../lib/format'
import type { MoisPilotage } from '../../lib/tableauPilotage'

const MOIS_COURT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']

const MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']

// L'ALTERNATIVE TEXTUELLE D'UNE COLONNE (relecture adverse du 12/12/2026) : le mois en entier et ses deux montants, que les
// barres ne disent qu'à l'œil et l'infobulle qu'au survol — un lecteur d'écran n'en lisait que « oct. 26 ».
function nomDuMois(m: MoisPilotage): string {
  const [annee, mm] = m.mois.split('-')
  if (m.nonCouvert) return `${MOIS_LONG[parseInt(mm, 10) - 1]} ${annee} : ${NON_COUVERT}`
  return `${MOIS_LONG[parseInt(mm, 10) - 1]} ${annee} : encaissements ${formatMoney(m.encaissements)}, décaissements ${formatMoney(m.decaissements)}`
}

// Un mois sans écriture au compte de la banque, entre deux qui en ont (STATS-MOIS-Q1 (A)) : ni barre ni montant, les mots seuls.
export const NON_COUVERT = 'non couvert, aucune écriture bancaire'

function libelleMois(mois: string): string {
  const [annee, mm] = mois.split('-')
  return `${MOIS_COURT[parseInt(mm, 10) - 1]} ${annee.slice(2)}`
}

// L'INFOBULLE D'UNE COLONNE DU BORD se cale sur ce bord, au lieu de se centrer sur sa colonne : centrée, celle du dernier mois — la
// seule affichée sans survol — débordait de sa carte sur téléphone dès que ses montants passaient quatre chiffres (+4 205,90 €),
// relevé en jouant la démonstration à l'écran le 02/12/2026 (outils/captures/demonstration.mjs, à 390 px). La première, au survol,
// déborderait de même par la gauche.
function calageDeLInfo(i: number, dernier: number): string {
  if (dernier > 0 && i === dernier) return ' colonnes-info-fin'
  if (dernier > 0 && i === 0) return ' colonnes-info-debut'
  return ''
}

// Encaissements / décaissements par mois — forme "emphase" (voir guide de visualisation) : la série
// qui compte (les rentrées) en couleur d'accent, l'autre en gris de retrait, jamais le rouge de danger
// détourné en couleur de série. Deux séries, donc une légende ; colonnes ≤ 24 px arrondies au sommet
// et carrées à la base, séparées d'un interstice de surface ; seul le dernier mois porte ses valeurs en
// direct (le survol donne les autres) plutôt qu'un chiffre sur chaque barre.
export default function MonthlyBars({ mois }: { mois: MoisPilotage[] }) {
  const [survol, setSurvol] = useState<number | null>(null)
  if (mois.length === 0) return null
  const max = Math.max(1, ...mois.flatMap((m) => [m.encaissements, m.decaissements]))
  const dernier = mois.length - 1

  return (
    <div className="colonnes">
      <div className="colonnes-legende">
        <span><i className="legende-puce legende-accent" />Encaissements</span>
        <span><i className="legende-puce legende-gris" />Décaissements</span>
      </div>
      <div className="colonnes-zone">
        {mois.map((m, i) => (
          <div
            key={m.mois}
            className="colonnes-groupe"
            role="img"
            aria-label={nomDuMois(m)}
            onMouseEnter={() => setSurvol(i)}
            onMouseLeave={() => setSurvol(null)}
            onFocus={() => setSurvol(i)}
            onBlur={() => setSurvol(null)}
            tabIndex={0}
          >
            {(survol === i || (survol === null && i === dernier)) && (
              <div className={`colonnes-info${calageDeLInfo(i, dernier)}`} role="tooltip">
                <strong>{libelleMois(m.mois)}</strong>
                {m.nonCouvert ? <span>{NON_COUVERT}</span> : (
                  <>
                    <span>+{formatMoney(m.encaissements)}</span>
                    <span>−{formatMoney(m.decaissements)}</span>
                  </>
                )}
              </div>
            )}
            <div className={`colonnes-barres${m.nonCouvert ? ' colonnes-non-couvert' : ''}`}>
              {!m.nonCouvert && (
                <>
                  <div className="colonne colonne-accent" style={{ height: `${(m.encaissements / max) * 100}%` }} />
                  <div className="colonne colonne-gris" style={{ height: `${(m.decaissements / max) * 100}%` }} />
                </>
              )}
            </div>
            <div className="colonnes-mois">{libelleMois(m.mois)}</div>
          </div>
        ))}
      </div>
    </div>
  )
}

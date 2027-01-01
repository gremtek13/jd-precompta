import BandeauLecturePartielle from '../../components/BandeauLecturePartielle'
import { EnTeteTriable, SelecteurDeTri } from '../../components/EnTeteTriable'
import {
  ETAT_DAS2_OFFERT, PHRASE_A_SAISIR, PHRASE_DE_L_ETAT, PHRASE_DU_MEME_BENEFICIAIRE, etatDas2EnCsv, origineDeLaSommeSansPiece,
  pairesPeutEtreLeMeme, phraseDesPiecesAValiderDas2, phraseDuMemeBeneficiaire, phraseDuMillesime, phrasesDuTotalDas2, phraseSansSeuil,
  type BeneficiaireDas2, type EtatDas2, type PieceDas2, type SommeSansPieceDas2,
} from '../../lib/etatDas2'
import { telechargerTexte } from '../../lib/fec'
import { formatDate, formatMoney } from '../../lib/format'
import { phraseDesSanctionsDeLaDas2 } from '../../lib/sanctionsDeLaDas2'
import { PHRASE_DE_LA_DAS2_DE_CESSATION } from '../../lib/das2DeCessation'
import { trierLignes, type ColonneTriable } from '../../lib/triDesTableaux'
import { useTriDuTableau } from '../../lib/useTriDuTableau'

// L'ÉTAT PRÉPARATOIRE DE LA DAS2 (lib/etatDas2.ts), une section de Clôture sous la 2035 de l'exercice : rien n'y écrit, rien
// n'y lit — l'onglet a déjà lu, en entier, les pièces, les catégories, les paiements, le relevé et les écritures libres que
// l'état reçoit. Une lecture partielle ne rend aucun état ; le tri ordonne l'affichage, jamais l'export, qui porte l'état entier.
// « Rien à déclarer » ne se dit que sans aucune somme sous ces postes, celles que la 2035 compte sans pièce comprises (das2#1).

type Ligne = BeneficiaireDas2 & { statut: 'À déclarer' | 'Pour mémoire' }

const COLONNES: readonly ColonneTriable<Ligne>[] = [
  { cle: 'statut', libelle: 'Statut', type: 'rang', valeur: (l) => l.statut, ordre: ['À déclarer', 'Pour mémoire'] },
  { cle: 'beneficiaire', libelle: 'Bénéficiaire', type: 'texte', valeur: (l) => l.noms[0] ?? l.cle },
  { cle: 'retrocessions', libelle: 'Rétrocessions', type: 'montant', valeur: (l) => l.retrocessionsCentimes / 100 },
  { cle: 'honoraires', libelle: 'Honoraires', type: 'montant', valeur: (l) => l.honorairesCentimes / 100 },
  { cle: 'total', libelle: 'Total TTC versé', type: 'montant', valeur: (l) => l.totalCentimes / 100 },
]

const CHIFFRE = { textAlign: 'right', fontVariantNumeric: 'tabular-nums' } as const

const nomDeLaPiece = (p: PieceDas2) => `${p.tiers ?? 'Sans nom lu'}${p.date_piece ? ` (pièce du ${formatDate(p.date_piece)})` : ''}`

// `aValider` : les pièces à valider sous ces catégories (DAS2-Q5 (B), `piecesAValiderSousLaDas2`), `null` sur une lecture partielle.
export default function EtatDas2Card({ dossierId, etat, aValider }: { dossierId: string; etat: EtatDas2; aValider: number | null }) {
  const { tri, trierPar, choisirTri } = useTriDuTableau(dossierId)
  if (!ETAT_DAS2_OFFERT) return null
  const titre = etat.etat === 'calcule' || etat.etat === 'sans_seuil'
    ? `Honoraires versés (DAS2) — état préparatoire des versements de ${etat.annee}`
    : 'Honoraires versés (DAS2) — état préparatoire'
  return (
    <section className="card" style={{ marginBottom: 20 }} aria-label="Honoraires versés (DAS2)">
      <h3 style={{ marginTop: 0 }}>{titre}</h3>
      <p className="muted" style={{ marginTop: -8 }}>{PHRASE_DE_L_ETAT}</p>
      {etat.etat === 'en_cours' && <p className="muted">Chargement…</p>}
      {etat.etat === 'illisible' && (
        <BandeauLecturePartielle quoi="Les pièces et leurs paiements" motif={etat.motif}
          consequence="aucun état de la DAS2 n’est rendu : un bénéficiaire pourrait manquer, ou une somme." />
      )}
      {etat.etat === 'sans_seuil' && <p>{phraseSansSeuil(etat.annee)}</p>}
      {etat.etat === 'calcule' && <EtatCalcule etat={etat} tri={tri} trierPar={trierPar} choisirTri={choisirTri} />}
      {etat.etat === 'calcule' && phraseDesPiecesAValiderDas2(aValider) && (
        <p className="muted" data-testid="das2-a-valider">{phraseDesPiecesAValiderDas2(aValider)}</p>
      )}
    </section>
  )
}

function EtatCalcule({ etat, tri, trierPar, choisirTri }: {
  etat: Extract<EtatDas2, { etat: 'calcule' }>
} & Pick<ReturnType<typeof useTriDuTableau>, 'tri' | 'trierPar' | 'choisirTri'>) {
  const lignes: Ligne[] = [
    ...etat.aDeclarer.map((b) => ({ ...b, statut: 'À déclarer' as const })),
    ...etat.pourMemoire.map((b) => ({ ...b, statut: 'Pour mémoire' as const })),
  ]
  const triees = trierLignes(lignes, COLONNES, tri)
  const rien = lignes.length === 0 && etat.sansBeneficiaire.length === 0 && etat.horsDesPieces.length === 0
  const memes = pairesPeutEtreLeMeme(etat)
  const totaux = phrasesDuTotalDas2(etat)
  return (
    <>
      <p className="muted">{phraseDuMillesime(etat.millesime)}</p>
      {/* GRP-053 (comparaison n° 8) : le délai d'une cessation ou d'un décès, lib/das2DeCessation.ts. */}
      <p className="muted">{PHRASE_DE_LA_DAS2_DE_CESSATION}</p>
      {rien ? (
        <p>Aucune somme versée en {etat.annee} sous les catégories des honoraires rétrocédés et des honoraires ne constituant pas
          des rétrocessions : rien à déclarer d’après les pièces validées, le relevé et les écritures libres.</p>
      ) : (
        <>
          <p>
            <strong>{totaux.nombre}</strong>{totaux.suite}
          </p>
          {memes.paires > 0 && (
            <div className="alerte-tva" role="note" style={{ margin: '8px 0' }}>
              <strong>
                {memes.paires === 1 ? '1 paire de lignes' : `${memes.paires} paires de lignes`} peut-être d’un même bénéficiaire
                {memes.auDessusDuSeuil > 0
                  ? ` — dont ${memes.auDessusDuSeuil} qui, réunie${memes.auDessusDuSeuil > 1 ? 's' : ''}, dépasserai${memes.auDessusDuSeuil > 1 ? 'en' : ''}t le seuil`
                  : ''}.
              </strong>{' '}
              {PHRASE_DU_MEME_BENEFICIAIRE}
            </div>
          )}
          {lignes.length > 0 && (
            <div className="table-scroll tableau-adaptable">
              <SelecteurDeTri colonnes={COLONNES} etat={tri} onChoisir={choisirTri} />
              <table className="table-empilable">
                <thead>
                  <tr>
                    <EnTeteTriable colonne="statut" etat={tri} onTrier={trierPar}>Statut</EnTeteTriable>
                    <EnTeteTriable colonne="beneficiaire" etat={tri} onTrier={trierPar}>Bénéficiaire</EnTeteTriable>
                    <EnTeteTriable colonne="retrocessions" etat={tri} onTrier={trierPar} className="colonne-montant">Rétrocessions</EnTeteTriable>
                    <EnTeteTriable colonne="honoraires" etat={tri} onTrier={trierPar} className="colonne-montant">Honoraires</EnTeteTriable>
                    <EnTeteTriable colonne="total" etat={tri} onTrier={trierPar} className="colonne-montant">Total TTC versé</EnTeteTriable>
                    <th>À saisir sur l’état</th>
                  </tr>
                </thead>
                <tbody>
                  {triees.map((l) => (
                    <tr key={l.cle}>
                      <td data-libelle="Statut">
                        <span className={`badge ${l.statut === 'À déclarer' ? 'badge-warning' : 'badge-neutral'}`}>{l.statut}</span>
                      </td>
                      <td data-libelle="Bénéficiaire">
                        {l.noms.join(' / ') || l.cle}
                        {l.plusieursNoms && (
                          <div className="muted">Plusieurs noms sous la même clé « {l.cle} » : vérifiez qu’il s’agit d’un seul bénéficiaire.</div>
                        )}
                        {phraseDuMemeBeneficiaire(l) && (
                          <div><span className="badge badge-warning">Attention</span> {phraseDuMemeBeneficiaire(l)}</div>
                        )}
                      </td>
                      <td data-libelle="Rétrocessions" style={CHIFFRE}>{formatMoney(l.retrocessionsCentimes / 100)}</td>
                      <td data-libelle="Honoraires" style={CHIFFRE}>{formatMoney(l.honorairesCentimes / 100)}</td>
                      <td data-libelle="Total TTC versé" style={CHIFFRE}>{formatMoney(l.totalCentimes / 100)}</td>
                      <td data-libelle="À saisir sur l’état">
                        {l.aSaisir.join(', ')}{l.sirenLu ? ` (SIREN lu : ${l.sirenLu})` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="muted">{PHRASE_A_SAISIR}</p>
          {/* GRP-054 à GRP-056 (comparaison n° 8) : les deux amendes chiffrées sur les bénéficiaires à déclarer, lib/sanctionsDeLaDas2.ts. */}
          {phraseDesSanctionsDeLaDas2(etat.aDeclarer) && <p className="muted">{phraseDesSanctionsDeLaDas2(etat.aDeclarer)}</p>}
        </>
      )}
      <ListeAPart titre="Payées sans bénéficiaire lu — à compléter, comptées à part" pieces={etat.sansBeneficiaire} avecMontant />
      <SommesSansPiece sommes={etat.horsDesPieces} />
      <ListeAPart titre="Une part que rien ne paie : pas une somme versée, non comptée" pieces={etat.sansPaiementConnu} />
      <ListeAPart titre="Payées sans montant TTC : rien n’en est compté" pieces={etat.sansMontant} />
      {!rien && (
        <div className="field-row" style={{ marginTop: 12 }}>
          <button type="button" className="btn btn-outline"
            onClick={() => telechargerTexte(`etat-das2-${etat.annee}.csv`, etatDas2EnCsv(etat))}>
            Exporter l’état (CSV)
          </button>
        </div>
      )}
    </>
  )
}

// das2#1 : ce que la 2035 compte sous ces postes sans pièce — un débit du relevé affecté ou ventilé, une ligne d'écriture libre. Son
// origine et sa date, jamais le libellé de la banque : aucun bénéficiaire ne s'en lit, et rien ne se réunit à une ligne de l'état.
function SommesSansPiece({ sommes }: { sommes: readonly SommeSansPieceDas2[] }) {
  if (sommes.length === 0) return null
  return (
    <div style={{ marginTop: 8 }}>
      <strong>Classées sans pièce, sur le relevé ou par une écriture libre — bénéficiaire à identifier, comptées à part ({sommes.length})</strong>
      <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
        {/* jourd-7#1 : un mouvement ventilé, ou une écriture libre à deux lignes sous ces postes, rend plusieurs sommes de même
            origine, même identifiant et même date ; le rang dans la liste, triée par `sommesSansPiece`, les distingue. */}
        {sommes.map((x, i) => (
          <li key={`${x.origine}:${x.id}:${x.date}:${i}`}>
            {origineDeLaSommeSansPiece(x)} — {x.nature === 'retrocessions' ? 'Rétrocessions' : 'Honoraires'} — <span
              style={{ whiteSpace: 'nowrap' }}>{formatMoney(x.centimes / 100)}</span>
          </li>
        ))}
      </ul>
      <p className="muted" style={{ margin: '4px 0 0' }}>
        La 2035 les compte sous ces catégories, mais leur bénéficiaire ne se lit nulle part : à identifier sur le relevé ou
        l’écriture, puis à ajouter à sa ligne de l’état, qui peut alors passer le seuil, ou à porter sur une ligne à lui.
      </p>
    </div>
  )
}

function ListeAPart({ titre, pieces, avecMontant = false }: { titre: string; pieces: readonly PieceDas2[]; avecMontant?: boolean }) {
  if (pieces.length === 0) return null
  return (
    <div style={{ marginTop: 8 }}>
      <strong>{titre} ({pieces.length})</strong>
      <ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>
        {pieces.map((p) => (
          <li key={p.id}>
            {nomDeLaPiece(p)}{avecMontant ? <> — <span style={{ whiteSpace: 'nowrap' }}>{formatMoney(p.centimes / 100)}</span></> : null}
          </li>
        ))}
      </ul>
    </div>
  )
}

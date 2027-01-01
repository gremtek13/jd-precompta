import { useEffect, useState } from 'react'
import ChampNombre from '../../components/ChampNombre'
import {
  ARTICLES_AU_PLUS, ARTICLE_VIDE, AVIS_DE_LA_PROPOSITION, AVIS_DU_BLANCHISSAGE_DEJA_PASSE, DESIGNATION_AU_PLUS, SOURCE_AU_PLUS,
  blanchissageDejaPasse, compteProposeDuBlanchissage, formulaireDuBlanchissage, montantDeLaTrace, refusDuBlanchissage,
  saisieVideDuBlanchissage, totalDuBlanchissage, traceDuBlanchissage, type ArticleSaisi,
} from '../../lib/blanchissageADomicile'
import type { ModeComptableDeLEcriture } from '../../lib/ecritureLibre'
import { phraseDesVetementsDeTravail } from '../../lib/vetementsDeTravail'
import { REGLES_D_UN_MONTANT_LIBRE, type FormulaireDEcritureLibre } from '../../lib/ecrituresLibresVue'
import type { Categorie } from '../../lib/types'
import { useDerniereLecture } from '../../lib/derniereLecture'
import { lireLesDeductionsDuMedecin, type LectureDesDeductionsDuMedecin } from '../../lib/deductionsDuMedecinLecture'
import { avisDeLOptionDes2Pourcent } from '../../lib/blanchissageEtOptionDes2Pourcent'

// L'ÉVALUATION DU BLANCHISSAGE À DOMICILE (BNC-067), dans la section des écritures de l'expert-comptable. Rien ne s'écrit
// d'ici : la règle et les mots vivent dans lib/blanchissageADomicile.ts ; le bouton « Proposer l'écriture libre » remplit le
// formulaire de la section (la charge, l'apport de l'exploitant, la trace du calcul pour motif), que le cabinet relit et passe
// sous les refus, la confirmation et le verrou de la section. La parente la monte sous une clé par exercice.
// L'option des 2 % d'un médecin de secteur 1 (BLANCH-Q2 (A)) se lit à l'ouverture (les déductions du médecin, lues en entier) et
// se dit avant « Proposer l'écriture libre », jamais un refus ; la règle et la phrase : lib/blanchissageEtOptionDes2Pourcent.ts.
export default function BlanchissageADomicile({
  dossierId, exercice, mode, categories, compteDeLExploitant, ecritures, desactive, proposer, fermer,
}: {
  dossierId: string
  exercice: number
  mode: ModeComptableDeLEcriture
  categories: readonly Categorie[]
  // Le compte du dirigeant du modèle du dossier (`compteDuDirigeant` : l'exploitant, 108, en trésorerie).
  compteDeLExploitant: string
  // Les écritures libres lues EN ENTIER (la section ne monte rien d'autre) : une évaluation déjà passée se dit.
  ecritures: readonly { exercice: number; libelle: string }[]
  desactive: boolean
  proposer: (f: FormulaireDEcritureLibre) => void
  fermer: () => void
}) {
  const [saisie, setSaisie] = useState(() => saisieVideDuBlanchissage(exercice))
  const refus = refusDuBlanchissage(saisie)
  const total = totalDuBlanchissage(saisie)
  const dejaPasse = blanchissageDejaPasse(ecritures, exercice)
  const [deductions, setDeductions] = useState<LectureDesDeductionsDuMedecin | null>(null)
  const commencer = useDerniereLecture()
  useEffect(() => {
    const courante = commencer()
    void lireLesDeductionsDuMedecin(dossierId).then((l) => { if (courante()) setDeductions(l) })
  }, [commencer, dossierId])
  const avisDeLOption = avisDeLOptionDes2Pourcent(deductions, dossierId, exercice)

  function changerArticle(i: number, change: Partial<ArticleSaisi>) {
    setSaisie((s) => ({ ...s, articles: s.articles.map((a, j) => (j === i ? { ...a, ...change } : a)) }))
  }

  function proposerLEcriture() {
    const f = formulaireDuBlanchissage(saisie, mode, compteProposeDuBlanchissage(categories), compteDeLExploitant)
    if (f !== null) proposer(f)
  }

  const refusGeneraux = refus.filter((r) => r.article === undefined)
  return (
    <section aria-label="Blanchissage à domicile" style={{ marginTop: 16 }}>
      <h4 style={{ marginTop: 0 }}>Blanchissage à domicile — exercice {exercice}</h4>
      <p className="muted">
        Le linge professionnel lavé au domicile se déduit, évalué d’après le tarif des blanchisseurs, avec la trace du calcul.
      </p>
      {/* FRA-036 (comparaison n° 8) : quels vêtements se déduisent, dit à côté du linge professionnel, en trésorerie seulement
          (BOI-BNC-BASE-40-60-60, § 310 et 320 ; lib/vetementsDeTravail.ts). */}
      {phraseDesVetementsDeTravail(mode) && <p className="muted">{phraseDesVetementsDeTravail(mode)}</p>}
      <label className="field">Source du tarif (le blanchisseur, la date du relevé du tarif)
        <input type="text" value={saisie.sourceDuTarif} maxLength={SOURCE_AU_PLUS} disabled={desactive}
          onChange={(ev) => setSaisie({ ...saisie, sourceDuTarif: ev.target.value })} />
      </label>
      {saisie.articles.map((a, i) => (
        <div key={i} className="article-evalue" style={{ marginBottom: 8 }}>
          <div className="field-row aligne-bas" style={{ flexWrap: 'wrap' }}>
            <label className="field" style={{ flex: 2 }}>Article
              <input type="text" value={a.designation} maxLength={DESIGNATION_AU_PLUS} disabled={desactive}
                onChange={(ev) => changerArticle(i, { designation: ev.target.value })} />
            </label>
            <label className="field">Pièces par semaine
              <input type="text" inputMode="numeric" value={a.piecesParSemaine} disabled={desactive}
                onChange={(ev) => changerArticle(i, { piecesParSemaine: ev.target.value })} />
            </label>
            <label className="field">Semaines d’exercice
              <input type="text" inputMode="numeric" value={a.semaines} disabled={desactive}
                onChange={(ev) => changerArticle(i, { semaines: ev.target.value })} />
            </label>
            <label className="field">Prix d’une pièce (€)
              <ChampNombre regles={REGLES_D_UN_MONTANT_LIBRE} value={a.tarif} disabled={desactive}
                onChange={(ev) => changerArticle(i, { tarif: ev.target.value })} />
            </label>
            {saisie.articles.length > 1 && (
              <button type="button" className="btn btn-outline btn-sm" disabled={desactive}
                onClick={() => setSaisie({ ...saisie, articles: saisie.articles.filter((_, j) => j !== i) })}>Retirer l’article</button>
            )}
          </div>
          {refus.filter((r) => r.article === i).map((r) => <p key={r.cle} className="error-text" style={{ margin: '2px 0' }}>{r.message}</p>)}
        </div>
      ))}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-outline btn-sm" disabled={desactive || saisie.articles.length >= ARTICLES_AU_PLUS}
          onClick={() => setSaisie({ ...saisie, articles: [...saisie.articles, { ...ARTICLE_VIDE }] })}>Ajouter un article</button>
      </div>
      {refusGeneraux.map((r) => <p key={r.cle} className="error-text">{r.message}</p>)}
      {total !== null && <p>Total évalué : <strong>{montantDeLaTrace(total)}</strong></p>}
      {refus.length === 0 && (
        <pre className="muted" style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit' }} aria-label="Trace du calcul">{traceDuBlanchissage(saisie)}</pre>
      )}
      {dejaPasse && <p className="muted">{AVIS_DU_BLANCHISSAGE_DEJA_PASSE}</p>}
      {avisDeLOption !== null && (
        <p className={avisDeLOption.genre === 'lecture' ? 'muted' : 'alerte-tva'} data-avis-option={avisDeLOption.genre}>{avisDeLOption.phrase}</p>
      )}
      <p className="muted">{AVIS_DE_LA_PROPOSITION}</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={desactive || refus.length > 0} onClick={proposerLEcriture}>
          Proposer l’écriture libre
        </button>
        <button type="button" className="btn btn-outline btn-sm" onClick={fermer}>Fermer</button>
      </div>
    </section>
  )
}

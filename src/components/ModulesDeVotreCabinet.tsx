import { useModulesOuverts } from '../context/ModulesOuverts'
import { carteDesModules, QUI_OUVRE_UN_MODULE, PHRASE_DU_SOCLE, TITRE_DE_LA_CARTE } from '../lib/moduleFerme'

// LA CARTE « MODULES DE VOTRE CABINET » (NEUF-Q2 (A), 02/12/2026) : au chef du cabinet, dans « Apparence du cabinet », les huit
// modules ouverts ou fermés à son cabinet, en LECTURE SEULE — aucun geste, aucune écriture, aucune lecture de plus : l'état que
// la coque a lu pour le cabinet du compte (OptionsDuCabinetContext.tsx, `options_des_cabinets` par lib/optionsDuCabinetLecture.ts).
// Illisible, elle le dit et n'affirme aucun module ; en lecture, « Chargement… ». Les mots : lib/moduleFerme.ts.
export default function ModulesDeVotreCabinet() {
  const carte = carteDesModules(useModulesOuverts())
  return (
    <section className="card" aria-labelledby="titre-modules-du-cabinet">
      <h2 id="titre-modules-du-cabinet" style={{ marginTop: 0 }}>{TITRE_DE_LA_CARTE}</h2>
      <p className="muted">{PHRASE_DU_SOCLE}</p>
      {carte.genre === 'lecture' && <p className="muted">Chargement…</p>}
      {carte.genre === 'illisible' && <p className="error-text" role="status">{carte.phrase}</p>}
      {carte.genre === 'lus' && (
        <>
          <p>{carte.compte}</p>
          <ul style={{ listStyle: 'none', padding: 0, margin: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            {carte.lignes.map((l) => (
              <li key={l.module} data-module={l.module}>
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
                  <strong>{l.libelle}</strong>
                  <span className={`badge ${l.ouvert ? 'badge-ok' : 'badge-neutral'}`}>{l.ouvert ? 'Ouvert' : 'Fermé'}</span>
                </div>
                <span className="muted" style={{ fontSize: '0.85rem' }}>{l.ceQuIlOuvre}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="muted" style={{ marginBottom: 0, marginTop: 12 }}>{QUI_OUVRE_UN_MODULE}</p>
    </section>
  )
}

import mentions from '../../public/licences/COMPOSANTS.txt?raw'
import {
  adresseDuTexte, composantsDesMentions, MOTS_DES_LICENCES, nomDeLaLicence, TEXTES_SERVIS, type EspaceDesLicences,
} from '../lib/licencesDesComposants'

// « LICENCES DES COMPOSANTS » (HEIC-Q4, décision du cabinet du 19/12/2026), depuis le menu du compte, au cabinet comme au client :
// le composant de tiers que l'application sert (libheif-js, pour la conversion d'une photo HEIC), sa licence, qu'il est servi tel
// quel dans un fichier séparé, et les liens vers les textes servis par l'application. Tout ce qui décrit le composant est LU de
// public/licences/COMPOSANTS.txt (importé par `?raw` dans le morceau de cette page, chargé à sa première visite) : aucune
// version recopiée ici. Aucun appel réseau au chargement ; les liens sont des fichiers statiques, des `<a href>` ordinaires sous
// la base de la construction, jamais des routes du `HashRouter`.

export default function LicencesDesComposants({ espace, texte = mentions }: { espace: EspaceDesLicences; texte?: string }) {
  const mots = MOTS_DES_LICENCES
  const composants = composantsDesMentions(texte)
  const base = import.meta.env.BASE_URL
  return (
    <>
      <div className="topbar"><h1>{mots.titre}</h1></div>
      <p className="muted">{mots.presentation}</p>
      <p className="muted">{mots.adresse[espace]}</p>
      {composants.map((c) => (
        <section key={c.nom} className="card" aria-labelledby={`composant-${c.nom}`}>
          <h2 id={`composant-${c.nom}`}>{c.nom} {c.version}</h2>
          <p><strong>Licence :</strong> {nomDeLaLicence(c.licence)}</p>
          <p><strong>Ce qu’il fait ici :</strong> {c.usage}</p>
          {c.contenu.length > 0 && (
            <>
              <p><strong>Il contient :</strong></p>
              <ul>{c.contenu.map((e) => <li key={e}>{e}</li>)}</ul>
            </>
          )}
          <p>{mots.servi}</p>
          <p className="muted">{mots.sources}</p>
          <p className="muted">{mots.garantie}</p>
        </section>
      ))}
      <section className="card" aria-labelledby="textes-servis">
        <h2 id="textes-servis">{mots.textes}</h2>
        <ul>
          {TEXTES_SERVIS.map((t) => (
            <li key={t.fichier}>
              <a href={adresseDuTexte(base, t.fichier)} target="_blank" rel="noopener noreferrer">
                <span className="nom-fichier">{t.fichier}</span>
              </a>
              {' — '}{t.titre}
            </li>
          ))}
        </ul>
      </section>
    </>
  )
}

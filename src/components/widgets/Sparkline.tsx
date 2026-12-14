// Tendance miniature (voir KpiTile) — historique en gris discret, dernier segment et point courant en
// couleur d'accent : l'œil va droit à "où on en est maintenant", le reste n'est que contexte. Ligne
// 2 px à bouts ronds, aire à 10 % d'opacité, point ≥ 8 px cerclé de la couleur de surface pour rester
// lisible là où il croise la ligne (voir guide de visualisation). Taille fixe en pixels plutôt que
// 100 % étiré : un SVG étiré déforme les épaisseurs de trait et transforme le point en ellipse.
//
// UN MOIS NON COUVERT COUPE LA COURBE (STATS-MOIS-Q1 (A)) : une valeur `null` n'a pas de point ; le trait et l'aire reprennent
// au point suivant, jamais un segment qui relierait les deux voisins comme si rien ne manquait.
export default function Sparkline({ valeurs, largeur = 120, hauteur = 36 }: { valeurs: readonly (number | null)[]; largeur?: number; hauteur?: number }) {
  const connues = valeurs.filter((v): v is number => v !== null)
  const derniere = valeurs[valeurs.length - 1]
  if (valeurs.length < 2 || connues.length < 2 || derniere === null) return null
  const min = Math.min(...connues)
  const max = Math.max(...connues)
  const marge = 5
  const x = (i: number) => marge + (i / (valeurs.length - 1)) * (largeur - marge * 2)
  const y = (v: number) => (max === min ? hauteur / 2 : marge + (1 - (v - min) / (max - min)) * (hauteur - marge * 2))
  // Les tronçons sans trou, chacun ses points.
  const troncons: (readonly [number, number])[][] = []
  valeurs.forEach((v, i) => {
    if (v === null) { troncons.push([]); return }
    if (troncons.length === 0) troncons.push([])
    troncons[troncons.length - 1].push([x(i), y(v)])
  })
  const pleins = troncons.filter((t) => t.length > 0)
  const trait = (t: readonly (readonly [number, number])[]) => t.map(([px, py], i) => `${i === 0 ? 'M' : 'L'}${px.toFixed(1)} ${py.toFixed(1)}`).join(' ')
  const ligne = pleins.map(trait).join(' ')
  const aire = pleins.filter((t) => t.length > 1)
    .map((t) => `${trait(t)} L${t[t.length - 1][0].toFixed(1)} ${hauteur} L${t[0][0].toFixed(1)} ${hauteur} Z`).join(' ')
  const dx = x(valeurs.length - 1)
  const dy = y(derniere)
  const avant = valeurs[valeurs.length - 2]

  return (
    <svg className="sparkline" width={largeur} height={hauteur} viewBox={`0 0 ${largeur} ${hauteur}`} aria-hidden="true">
      {aire && <path d={aire} className="sparkline-aire" />}
      <path d={ligne} className="sparkline-ligne" />
      {avant !== null && (
        <path d={`M${x(valeurs.length - 2).toFixed(1)} ${y(avant).toFixed(1)} L${dx.toFixed(1)} ${dy.toFixed(1)}`} className="sparkline-actuel" />
      )}
      <circle cx={dx} cy={dy} r={4} className="sparkline-point" />
    </svg>
  )
}

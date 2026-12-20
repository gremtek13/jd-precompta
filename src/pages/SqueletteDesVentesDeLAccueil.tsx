// CE QUE L'ACCUEIL DU CLIENT MONTRE À LA PLACE DE SES VENTES TANT QUE LEUR MORCEAU N'EST PAS ARRIVÉ (19/12/2026). L'accueil
// (ClientHome.tsx) charge ses ventes à part (`lazy`) : leurs tuiles et l'encart « Facture électronique » tiraient dans son premier
// écran le registre des encaissements, la facture électronique et l'e-reporting, pour la seule case « Ventes », que le praticien
// n'a pas d'ordinaire. Le même squelette, à la classe près, que les ventes rendent elles-mêmes tant que leur lecture n'est pas
// revenue (TuilesVentesClient.tsx, AccueilVentesClient.tsx) : rien ne bouge quand le morceau arrive
// (SqueletteDesVentesDeLAccueil.test.tsx les confronte).
export default function SqueletteDesVentesDeLAccueil() {
  return (
    <>
      <div className="skeleton skeleton-kpi span-6" aria-busy="true" aria-label="Chargement de tes ventes" />
      <div className="skeleton skeleton-kpi span-6" aria-busy="true" aria-label="Chargement de tes ventes" />
      <div className="skeleton skeleton-widget span-12" aria-busy="true" aria-label="Chargement de ta facture électronique" />
    </>
  )
}

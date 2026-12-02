import { createFileRoute, redirect } from "@tanstack/react-router";

/**
 * L'ancienne page « Espace Directeur » doublonnait le Tableau de bord (et utilisait d'anciens calculs financiers
 * tronqués à 1000 lignes). Les adresses enregistrées continuent de fonctionner : redirection vers le Tableau de bord.
 */
export const Route = createFileRoute("/_authenticated/directeur")({
  beforeLoad: () => {
    throw redirect({ to: "/dashboard", replace: true });
  },
});

import type { AppRole } from "@/lib/access";
import { canAccess } from "@/lib/access";

/**
 * Regroupements du menu : une seule entrée par groupe dans la barre latérale ; les pages du groupe restent des pages
 * à part entière (mêmes adresses, mêmes permissions) reliées par des onglets affichés en haut de chacune.
 * L'ordre des pages = l'ordre des onglets ; l'entrée du menu mène à la première page accessible.
 */
export interface NavGroup { id: string; label: string; icon: string; pages: Array<{ to: string; label: string }> }

export const NAV_GROUPS: NavGroup[] = [
  { id: "eleves", label: "Élèves", icon: "users", pages: [
    { to: "/eleves", label: "Liste des élèves" }, { to: "/cartes", label: "Cartes scolaires" }, { to: "/sortie-eleve", label: "Fiches de sortie" } ] },
  { id: "classes", label: "Classes", icon: "book", pages: [
    { to: "/classes", label: "Classes" }, { to: "/matieres", label: "Matières" } ] },
  { id: "personnel", label: "Personnel", icon: "id", pages: [
    { to: "/personnel", label: "Personnel & RH" }, { to: "/enseignants", label: "Enseignants" }, { to: "/affectations", label: "Affectations" } ] },
  { id: "notes", label: "Notes", icon: "clipboard", pages: [
    { to: "/notes", label: "Notes" }, { to: "/examens", label: "Examens" }, { to: "/cours", label: "Cours en ligne" } ] },
  { id: "resultats", label: "Résultats", icon: "trophy", pages: [
    { to: "/resultats-generaux", label: "Listes générales" }, { to: "/analyse-scolaire", label: "Analyse scolaire" }, { to: "/risques", label: "Risques élèves" } ] },
  { id: "calendrier", label: "Calendrier", icon: "calendar", pages: [
    { to: "/calendrier", label: "Calendrier" }, { to: "/evenements", label: "Événements" } ] },
  { id: "communication", label: "Communication", icon: "message", pages: [
    { to: "/messagerie", label: "Messagerie" }, { to: "/annonces", label: "Annonces" } ] },
  { id: "rapports", label: "Rapports", icon: "chart", pages: [
    { to: "/rapports", label: "Rapports" }, { to: "/import-export", label: "Import / Export" } ] },
  { id: "administration", label: "Administration", icon: "settings", pages: [
    { to: "/parametres", label: "Paramètres" }, { to: "/personnalisation-recu", label: "Personnalisation du reçu" }, { to: "/collaborateurs", label: "Collaborateurs" },
    { to: "/journal", label: "Journal d'activité" }, { to: "/sauvegarde", label: "Sauvegarde" } ] },
];

const inGroup = (pathname: string, to: string) => pathname === to || pathname.startsWith(to + "/");

/** Groupe auquel appartient une adresse (ou undefined). */
export function groupOf(pathname: string): NavGroup | undefined {
  return NAV_GROUPS.find((g) => g.pages.some((p) => inGroup(pathname, p.to)));
}

/** Pages d'un groupe que l'utilisateur peut ouvrir (mêmes règles d'accès que le reste de l'application). */
export function visiblePages(group: NavGroup, roles: AppRole[], isSuperAdmin: boolean, extraAllowed: (to: string) => boolean = () => true) {
  return group.pages.filter((p) => canAccess(p.to, roles, isSuperAdmin) && extraAllowed(p.to));
}

/** Adresses qui ne figurent plus seules dans le menu : toutes celles des groupes. */
export const GROUPED_PATHS = new Set(NAV_GROUPS.flatMap((g) => g.pages.map((p) => p.to)));
/** Entrée de menu d'un groupe : mène à la première page accessible ; absente si aucune. */
export function groupEntry(group: NavGroup, roles: AppRole[], isSuperAdmin: boolean, extraAllowed?: (to: string) => boolean): { to: string; label: string } | null {
  const first = visiblePages(group, roles, isSuperAdmin, extraAllowed)[0];
  return first ? { to: first.to, label: group.label } : null;
}

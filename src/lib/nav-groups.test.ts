import { describe, expect, test } from "bun:test";
import { GROUPED_PATHS, NAV_GROUPS, groupEntry, groupOf, visiblePages } from "./nav-groups";

describe("regroupements du menu", () => {
  test("une page n'appartient qu'à un seul groupe", () => {
    const all = NAV_GROUPS.flatMap((g) => g.pages.map((p) => p.to));
    expect(new Set(all).size).toBe(all.length);
    expect(GROUPED_PATHS.size).toBe(all.length);
  });
  test("groupe d'une adresse, sous-pages comprises", () => {
    expect(groupOf("/enseignants")?.id).toBe("personnel");
    expect(groupOf("/personnel/12")?.id).toBe("personnel");
    expect(groupOf("/paiements")).toBeUndefined();
  });
  test("l'entrée mène à la première page accessible du rôle", () => {
    expect(groupEntry(NAV_GROUPS.find((g) => g.id === "personnel")!, ["admin"] as any, false)?.to).toBe("/personnel");
    // secrétariat : accès à Affectations mais ni à Personnel ni à Enseignants
    expect(groupEntry(NAV_GROUPS.find((g) => g.id === "personnel")!, ["secretariat"] as any, false)?.to).toBe("/affectations");
    // enseignant : pas d'accès à Personnel
    expect(groupEntry(NAV_GROUPS.find((g) => g.id === "personnel")!, ["enseignant"] as any, false)).toBeNull();
  });
  test("les onglets respectent les permissions", () => {
    const admin = NAV_GROUPS.find((g) => g.id === "administration")!;
    expect(visiblePages(admin, ["proviseur"] as any, false).map((p) => p.to)).toEqual(["/collaborateurs"]);
    expect(visiblePages(admin, ["admin"] as any, false).length).toBe(5);
    const cal = NAV_GROUPS.find((g) => g.id === "calendrier")!;
    expect(visiblePages(cal, ["parent"] as any, false).length).toBe(2);
  });
  test("cours en ligne : réservé à la direction et aux enseignants", () => {
    const notes = NAV_GROUPS.find((g) => g.id === "notes")!;
    expect(visiblePages(notes, ["enseignant"] as any, false).map((p) => p.to)).toContain("/cours");
    expect(visiblePages(notes, ["secretariat"] as any, false).map((p) => p.to)).not.toContain("/cours");
    expect(visiblePages(notes, ["parent"] as any, false).map((p) => p.to)).not.toContain("/cours");
  });
  test("aucune page supprimée du menu n'est perdue : elles restent toutes dans un groupe", () => {
    for (const to of ["/directeur"]) expect(GROUPED_PATHS.has(to)).toBe(false);
    for (const to of ["/cartes", "/sortie-eleve", "/matieres", "/examens", "/annonces", "/evenements", "/affectations", "/enseignants", "/analyse-scolaire", "/journal", "/sauvegarde", "/import-export", "/personnalisation-recu", "/collaborateurs"]) expect(GROUPED_PATHS.has(to)).toBe(true);
  });
});

import { useEffect } from "react";
import { useSchool } from "@/hooks/useSchool";
import { documentPalette, resolveSchoolTheme, themeCssVars } from "@/lib/school-theme";

const OWN_VARS = [
  "--primary", "--primary-foreground", "--ring", "--chart-1", "--chart-2", "--accent", "--accent-foreground",
  "--secondary", "--secondary-foreground", "--sidebar", "--sidebar-accent", "--sidebar-border", "--sidebar-primary",
  "--sidebar-primary-foreground", "--sidebar-ring", "--doc-accent", "--doc-soft", "--doc-line", "--doc-rule",
];

/** Applique l'identité visuelle de l'établissement connecté (interface + documents). Sans couleurs choisies : thème par défaut. */
export function applySchoolTheme(school: Parameters<typeof resolveSchoolTheme>[0], root: HTMLElement = document.documentElement) {
  for (const v of OWN_VARS) root.style.removeProperty(v);
  const theme = resolveSchoolTheme(school);
  if (!theme.custom) return;
  const dark = root.classList.contains("dark");
  for (const [k, v] of Object.entries(themeCssVars(theme, dark))) root.style.setProperty(k, v);
  const pal = documentPalette(school);
  root.style.setProperty("--doc-accent", pal.accent);
  root.style.setProperty("--doc-soft", pal.soft);
  root.style.setProperty("--doc-line", pal.line);
  root.style.setProperty("--doc-rule", pal.rule);
}

export function SchoolThemeApplier() {
  const { school } = useSchool();
  const p = school?.theme_primary ?? null, s = school?.theme_secondary ?? null, a = school?.theme_accent ?? null;
  useEffect(() => {
    const input = { theme_primary: p, theme_secondary: s, theme_accent: a };
    applySchoolTheme(input);
    // Bascule clair/sombre : on recalcule les variables.
    const obs = new MutationObserver(() => applySchoolTheme(input));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    return () => { obs.disconnect(); applySchoolTheme(null); };
  }, [p, s, a]);
  return null;
}

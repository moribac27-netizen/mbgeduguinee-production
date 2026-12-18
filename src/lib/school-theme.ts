/**
 * Identité visuelle d'un établissement : une seule source pour l'interface, les bulletins, les résultats et les PDF.
 * Les trois couleurs viennent de la fiche de l'école (theme_primary, theme_secondary, theme_accent) ; une couleur absente
 * ou invalide retombe sur la valeur par défaut de l'application. Le contraste du texte est toujours garanti ici.
 */

export const DEFAULT_THEME = { primary: "#0B57D0", secondary: "#06306B", accent: "#06B6D4" } as const;

export interface SchoolThemeInput {
  theme_primary?: string | null;
  theme_secondary?: string | null;
  theme_accent?: string | null;
}

export interface SchoolTheme {
  primary: string;
  secondary: string;
  accent: string;
  /** true si l'école a choisi au moins une couleur. */
  custom: boolean;
}

/** Accepte #abc, abc, #AABBCC ; renvoie « #aabbcc » ou null. */
export function normalizeHex(value: string | null | undefined): string | null {
  if (!value) return null;
  const v = value.trim().replace(/^#/, "");
  if (/^[0-9a-fA-F]{3}$/.test(v)) return "#" + v.split("").map((c) => c + c).join("").toLowerCase();
  if (/^[0-9a-fA-F]{6}$/.test(v)) return "#" + v.toLowerCase();
  return null;
}

function rgb(hex: string): [number, number, number] {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
function toHex(r: number, g: number, b: number): string {
  const c = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return "#" + c(r) + c(g) + c(b);
}

/** Luminance relative WCAG (0 = noir, 1 = blanc). */
export function luminance(hex: string): number {
  const f = (v: number) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  const [r, g, b] = rgb(hex);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

/** Rapport de contraste WCAG entre deux couleurs (1 à 21). */
export function contrastRatio(a: string, b: string): number {
  const la = luminance(a), lb = luminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}

/** Mélange : t = 0 → a, t = 1 → b. */
export function mix(a: string, b: string, t: number): string {
  const [ar, ag, ab] = rgb(a), [br, bg, bb] = rgb(b);
  return toHex(ar + (br - ar) * t, ag + (bg - ag) * t, ab + (bb - ab) * t);
}

/** Texte lisible (blanc ou presque noir) sur un fond donné. */
export function readableOn(bg: string): string {
  return contrastRatio(bg, "#ffffff") >= contrastRatio(bg, "#0a0a0a") ? "#ffffff" : "#0a0a0a";
}

/** Assombrit la couleur jusqu'à atteindre le contraste demandé avec le texte donné (blanc par défaut). */
export function darkenForText(hex: string, text = "#ffffff", min = 4.5): string {
  let c = hex;
  for (let i = 0; i < 20 && contrastRatio(c, text) < min; i++) c = mix(c, "#000000", 0.08);
  return c;
}

export function resolveSchoolTheme(school: SchoolThemeInput | null | undefined): SchoolTheme {
  const p = normalizeHex(school?.theme_primary), s = normalizeHex(school?.theme_secondary), a = normalizeHex(school?.theme_accent);
  return { primary: p ?? DEFAULT_THEME.primary, secondary: s ?? DEFAULT_THEME.secondary, accent: a ?? DEFAULT_THEME.accent, custom: !!(p || s || a) };
}

/** Variables CSS appliquées à l'interface de l'école. Vide si l'école n'a rien personnalisé (thème par défaut conservé). */
export function themeCssVars(theme: SchoolTheme, dark = false): Record<string, string> {
  if (!theme.custom) return {};
  const primary = dark ? theme.primary : darkenForText(theme.primary, "#ffffff", 4.5);
  const vars: Record<string, string> = {
    "--primary": primary,
    "--primary-foreground": readableOn(primary),
    "--ring": primary,
    "--chart-1": primary,
    "--accent": theme.accent,
    "--accent-foreground": readableOn(theme.accent),
    "--chart-2": theme.accent,
  };
  if (!dark) {
    const sidebar = darkenForText(mix(theme.secondary, "#000000", 0.25), "#f1f5f9", 8);
    vars["--secondary"] = mix(theme.secondary, "#ffffff", 0.9);
    vars["--secondary-foreground"] = darkenForText(theme.secondary, "#ffffff", 7);
    vars["--sidebar"] = sidebar;
    vars["--sidebar-accent"] = mix(sidebar, "#ffffff", 0.12);
    vars["--sidebar-border"] = mix(sidebar, "#ffffff", 0.16);
    vars["--sidebar-primary"] = theme.accent;
    vars["--sidebar-primary-foreground"] = readableOn(theme.accent);
    vars["--sidebar-ring"] = theme.accent;
  }
  return vars;
}

/** Aspect historique des documents (vert et or) : conservé tant que l'école n'a pas choisi de couleurs. */
export const LEGACY_DOCUMENT_PALETTE = { accent: "#1f6f5c", accentText: "#ffffff", soft: "#f3faf6", line: "#d9dfda", rule: "#c99a3d", highlight: "#1f6f5c" };

export interface DocumentPalette {
  /** Couleur des en-têtes de tableau, titres : toujours assez foncée pour du texte blanc. */
  accent: string;
  accentText: string;
  /** Fond très clair pour les encadrés. */
  soft: string;
  /** Bordures et séparateurs. */
  line: string;
  /** Filet décoratif (secondaire). */
  rule: string;
  /** Couleur d'accentuation (mises en valeur). */
  highlight: string;
}

/** Palette des documents imprimés : fonds blancs, couleurs uniquement en accents lisibles. */
export function documentPalette(school: SchoolThemeInput | null | undefined): DocumentPalette {
  const t = resolveSchoolTheme(school);
  if (!t.custom) return LEGACY_DOCUMENT_PALETTE; // aucune couleur choisie : documents inchangés
  const accent = darkenForText(t.primary, "#ffffff", 4.5);
  return {
    accent, accentText: "#ffffff",
    soft: mix(accent, "#ffffff", 0.92),
    line: mix(accent, "#ffffff", 0.7),
    rule: darkenForText(t.secondary, "#ffffff", 3),
    highlight: darkenForText(t.accent, "#ffffff", 3),
  };
}

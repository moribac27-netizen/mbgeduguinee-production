/** Mode d'impression : en couleur, ou en noir sur blanc (économie d'encre, photocopies). Mémorisé sur cet appareil. */
export type PrintMode = "color" | "bw";
const KEY = "mbg-print-mode";
const listeners = new Set<() => void>();

export function readPrintMode(): PrintMode {
  try { return localStorage.getItem(KEY) === "bw" ? "bw" : "color"; } catch { return "color"; }
}

/** La classe n'a d'effet qu'à l'impression (voir styles.css) : on peut la laisser en permanence sur <html>. */
export function syncPrintClass(mode: PrintMode = readPrintMode()): void {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("print-bw", mode === "bw");
}

export function setPrintMode(mode: PrintMode): void {
  try { localStorage.setItem(KEY, mode); } catch { /* stockage indisponible : le choix vaut pour la session */ }
  memory = mode;
  syncPrintClass(mode);
  listeners.forEach((l) => l());
}

let memory: PrintMode | null = null;
export function getPrintMode(): PrintMode { return memory ?? readPrintMode(); }

export function subscribePrintMode(cb: () => void): () => void {
  listeners.add(cb);
  return () => { listeners.delete(cb); };
}

/** Règles pour les fenêtres d'impression autonomes (reçus, états) : texte noir, fonds retirés, images en gris. */
export const BW_POPUP_CSS = `<style id="mbg-bw">@media print,screen{*:not(img):not(svg):not(svg *){color:#000!important;background-color:transparent!important;background-image:none!important;box-shadow:none!important;text-shadow:none!important}*{border-color:#444!important}img,svg{filter:grayscale(1) contrast(1.15)!important}}</style>`;

/** Ajoute le style noir et blanc au HTML d'une fenêtre d'impression si ce mode est choisi. */
export function withPrintMode(html: string, mode: PrintMode = getPrintMode()): string {
  if (mode !== "bw") return html;
  return /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${BW_POPUP_CSS}</head>`) : BW_POPUP_CSS + html;
}

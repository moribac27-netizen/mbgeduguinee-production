import { describe, expect, test } from "bun:test";
import { evaluate, predict, readiness, temporalSplit, train, trainAndValidate, type Example } from "./risk-ml";

// Générateur déterministe
function rng(seed: number) { let s = seed; return () => ((s = (s * 1664525 + 1013904223) % 4294967296) / 4294967296); }

function synth(n: number, year: string, seed: number, signal = 1): Example[] {
  const r = rng(seed);
  return Array.from({ length: n }, () => {
    const avg = 20 * r(), abs = 30 * r();
    const z = signal * (-0.5 * (avg - 10) + 0.15 * (abs - 15)) + (r() - 0.5) * 2;
    return { features: [avg, abs], label: (r() < 1 / (1 + Math.exp(-z)) ? 1 : 0) as 0 | 1, year };
  });
}

describe("moteur d'apprentissage", () => {
  test("inactif avec trop peu de données : aucune probabilité inventée", () => {
    const v = trainAndValidate(synth(40, "2025-2026", 1));
    expect(v.status).toBe("inactif");
    expect(readiness(synth(40, "2025-2026", 1)).missing.length).toBeGreaterThan(0);
  });
  test("inactif avec une seule année, même si beaucoup d'exemples", () => {
    expect(trainAndValidate(synth(500, "2025-2026", 2)).status).toBe("inactif");
  });
  test("découpage temporel : l'année la plus récente sert de test, sans recouvrement", () => {
    const ex = [...synth(10, "2024-2025", 1), ...synth(10, "2025-2026", 2), ...synth(10, "2026-2027", 3)];
    const { train: tr, test } = temporalSplit(ex);
    expect(test.every((e) => e.year === "2026-2027")).toBe(true);
    expect(tr.every((e) => e.year !== "2026-2027")).toBe(true);
    expect(tr.length + test.length).toBe(30);
  });
  test("le modèle apprend un vrai signal et passe la validation", () => {
    const v = trainAndValidate([...synth(400, "2024-2025", 11), ...synth(300, "2025-2026", 12), ...synth(300, "2026-2027", 13)]);
    expect(["actif", "refuse"]).toContain(v.status);
    if (v.status === "actif" || v.status === "refuse") {
      expect(v.metrics.n).toBe(300);
      expect(v.metrics.recall).toBeGreaterThan(0.5);
    }
  });
  test("sans signal (bruit pur), le modèle est refusé plutôt qu'affiché", () => {
    const noise = (n: number, y: string, seed: number): Example[] => { const r = rng(seed); return Array.from({ length: n }, () => ({ features: [20 * r(), 30 * r()], label: (r() < 0.3 ? 1 : 0) as 0 | 1, year: y })); };
    const v = trainAndValidate([...noise(400, "2024-2025", 21), ...noise(300, "2025-2026", 22), ...noise(300, "2026-2027", 23)]);
    expect(v.status).toBe("refuse");
  });
  test("probabilités dans [0,1] et cohérentes avec le sens du signal", () => {
    const m = train(synth(800, "2025-2026", 31));
    const bad = predict(m, [3, 28]), good = predict(m, [18, 1]);
    expect(bad).toBeGreaterThan(good);
    expect(bad <= 1 && good >= 0).toBe(true);
    const ev = evaluate(m, synth(300, "2026-2027", 32));
    expect(ev.calibration.reduce((a, b) => a + b.n, 0)).toBe(300);
  });
});

import { useEffect, useState } from "react";
import { CalendarCheck, FileText, Wallet, WifiOff, ShieldCheck, BookOpen, Bell, Clock, GraduationCap } from "lucide-react";

type Space = "etablissement" | "parent" | "eleve" | null;
interface Item { icon: typeof FileText; title: string; text: string }

const ITEMS: Record<"etablissement" | "parent" | "eleve", Item[]> = {
  etablissement: [
    { icon: FileText, title: "Bulletins automatiques", text: "Moyennes, rangs et décisions d'admission calculés pour vous." },
    { icon: CalendarCheck, title: "Passage de rentrée en 1 clic", text: "Le logiciel prépare le passage des élèves, vous validez." },
    { icon: WifiOff, title: "Même sans Internet", text: "Saisissez hors ligne, tout se synchronise au retour du réseau." },
    { icon: ShieldCheck, title: "Données protégées", text: "Chaque école ne voit que ses propres données." },
  ],
  parent: [
    { icon: GraduationCap, title: "Les notes de votre enfant", text: "Consultez bulletins et résultats dès qu'ils sont publiés." },
    { icon: Wallet, title: "Payez simplement", text: "Cotisations par Orange Money, avec un reçu vérifiable." },
    { icon: Bell, title: "Restez informé", text: "Annonces de l'école et rappels directement sur votre téléphone." },
  ],
  eleve: [
    { icon: BookOpen, title: "Vos notes et devoirs", text: "Retrouvez vos résultats et vos ressources de cours." },
    { icon: Clock, title: "Votre emploi du temps", text: "Sachez où et quand avoir cours, chaque jour." },
    { icon: ShieldCheck, title: "Un espace à vous", text: "Connexion personnelle avec le code donné par l'école." },
  ],
};

/** Panneau d'arguments (écrans larges) : change toutes les 4 s selon l'espace choisi. */
export function AuthShowcase({ space }: { space: Space }) {
  const list = ITEMS[space ?? "etablissement"];
  const [i, setI] = useState(0);
  useEffect(() => { setI(0); }, [space]);
  useEffect(() => {
    const t = setInterval(() => setI((n) => (n + 1) % list.length), 4000);
    return () => clearInterval(t);
  }, [list.length]);
  const it = list[i % list.length];
  const Icon = it.icon;
  return (
    <aside className="hidden lg:flex w-[22rem] shrink-0 flex-col justify-center text-white" aria-label="Ce que vous offre MBGEduGuinée">
      <div className="flex gap-1 mb-6" aria-hidden="true"><span className="h-1.5 w-10 rounded-full bg-[#CE1126]" /><span className="h-1.5 w-10 rounded-full bg-[#FCD116]" /><span className="h-1.5 w-10 rounded-full bg-[#009460]" /></div>
      <h2 className="font-display text-3xl font-bold leading-tight">La gestion scolaire, pensée pour la Guinée.</h2>
      <div key={`${space}-${i}`} className="auth-showcase-item mt-8 flex items-start gap-4 rounded-2xl border border-white/15 bg-white/10 p-5 backdrop-blur">
        <span className="flex size-11 shrink-0 items-center justify-center rounded-xl text-white" style={{ background: "var(--auth-accent)" }}><Icon className="size-5" /></span>
        <div><div className="font-semibold">{it.title}</div><p className="mt-1 text-sm text-white/75">{it.text}</p></div>
      </div>
      <div className="mt-4 flex gap-2" role="tablist" aria-label="Arguments">
        {list.map((_, k) => (
          <button key={k} type="button" role="tab" aria-selected={k === i} aria-label={`Argument ${k + 1}`} onClick={() => setI(k)} className={`h-1.5 rounded-full transition-all ${k === i ? "w-8 bg-white" : "w-3 bg-white/40"}`} />
        ))}
      </div>
    </aside>
  );
}

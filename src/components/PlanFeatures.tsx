import { useState } from "react";
import { BookOpen, Baby, CalendarCheck, Wallet, ShieldCheck, Check, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import type { PublicOffer } from "@/lib/public-offers";
import { FEATURE_CATALOG, comparisonRows, type FeatureCategory } from "@/lib/plan-features";

const ICONS: Record<FeatureCategory["icon"], typeof BookOpen> = { book: BookOpen, baby: Baby, calendar: CalendarCheck, wallet: Wallet, shield: ShieldCheck };

/**
 * « Que contient chaque offre ? » : fonctionnalités par thème (incluses dans toutes les offres) et tableau
 * comparatif des options qui dépendent de l'offre, calculé en direct à partir des offres réglées par le Super Admin.
 */
export function PlanFeatures({ offers }: { offers: PublicOffer[] }) {
  const [active, setActive] = useState<string>(FEATURE_CATALOG[0].id);
  const [onlyNew, setOnlyNew] = useState(false);
  const rows = comparisonRows(offers);
  const cat = FEATURE_CATALOG.find((c) => c.id === active) ?? FEATURE_CATALOG[0];
  const list = onlyNew ? cat.features.filter((f) => f.isNew) : cat.features;

  return (
    <section className="mt-14" aria-labelledby="plan-features-title">
      <div className="mx-auto max-w-2xl text-center">
        <h2 id="plan-features-title" className="font-display text-2xl font-bold sm:text-3xl">Ce que vous obtenez avec MBGEduGuinée</h2>
        <p className="mt-2 text-sm leading-6 text-muted-foreground">Toutes ces fonctionnalités sont incluses dans chaque offre. Seules quelques options (modules, connexions, paiements) changent d'une offre à l'autre : elles sont comparées plus bas.</p>
      </div>

      <div className="mt-6 flex flex-wrap justify-center gap-2" role="tablist" aria-label="Thèmes">
        {FEATURE_CATALOG.map((c) => {
          const Icon = ICONS[c.icon];
          const on = c.id === active;
          return (
            <button key={c.id} role="tab" aria-selected={on} onClick={() => setActive(c.id)}
              className={`inline-flex items-center gap-2 rounded-full border px-4 py-2 text-sm font-medium transition ${on ? "border-[#0B57D0] bg-[#0B57D0] text-white" : "bg-white text-[#0B1F3A] hover:bg-[#EEF4FA]"}`}>
              <Icon className="size-4" />{c.label}
            </button>
          );
        })}
      </div>
      <label className="mt-4 flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <input type="checkbox" className="size-4" checked={onlyNew} onChange={(e) => setOnlyNew(e.target.checked)} />
        Afficher seulement les nouveautés
      </label>

      <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3" role="tabpanel">
        {list.length === 0 && <p className="col-span-full text-center text-sm text-muted-foreground">Aucune nouveauté dans ce thème.</p>}
        {list.map((f) => (
          <div key={f.title} className="rounded-xl border border-[#0B1F3A]/10 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-semibold leading-snug">{f.title}</h3>
              {f.isNew && <Badge className="shrink-0 bg-[#06B6D4] text-[#04222b]">Nouveau</Badge>}
            </div>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">{f.text}</p>
          </div>
        ))}
      </div>

      {rows.length > 0 && (
        <div className="mt-10">
          <h3 className="text-center font-display text-xl font-bold">Ce qui change selon l'offre</h3>
          <div className="mt-4 overflow-x-auto rounded-xl border bg-white">
            <table className="w-full min-w-[480px] text-sm">
              <thead>
                <tr className="border-b bg-[#EEF4FA]">
                  <th className="p-3 text-left font-medium">Option</th>
                  {offers.map((o) => <th key={o.code} className="p-3 text-center font-semibold">{o.name}</th>)}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.label} className="border-b last:border-0">
                    <td className="p-3">{r.label}</td>
                    {r.included.map((ok, i) => (
                      <td key={i} className="p-3 text-center">
                        {ok ? <Check className="mx-auto size-4 text-emerald-600" aria-label="Inclus" /> : <X className="mx-auto size-4 text-muted-foreground" aria-label="Non inclus" />}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </section>
  );
}

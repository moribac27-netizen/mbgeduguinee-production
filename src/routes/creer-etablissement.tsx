import { useEffect, useState } from "react";
import { createFileRoute, Link, redirect } from "@tanstack/react-router";
import { ArrowLeft, ArrowRight, Check, School, X } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { resolveUserHome } from "@/lib/auth-redirect";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { usePublicOffers } from "@/hooks/usePublicOffers";
import { PlanFeatures } from "@/components/PlanFeatures";
import { useSignupOffersState } from "@/hooks/useSignupOffers";
import { FlatOffersSection } from "@/components/FlatOffersSection";
import { FlatSimulation } from "@/components/FlatSimulation";
import { formatDateFr, studentRangeText } from "@/lib/flat-offers";
import { flatToPublicOffer, formatPublicGNF, offerFeatures, type PublicOffer } from "@/lib/public-offers";
import { OFFER_DURATION_TEXT, offerConditions, readSignupOfferCode, resolveSignupOffer, saveSignupOfferCode, clearSignupOfferCode } from "@/lib/signup-offer";

export const Route = createFileRoute("/creer-etablissement")({
  ssr: false,
  validateSearch: (s: Record<string, unknown>): { offre?: string } => ({ offre: typeof s.offre === "string" ? s.offre : undefined }),
  beforeLoad: async () => {
    const { data } = await supabase.auth.getUser();
    if (data.user) throw redirect({ to: await resolveUserHome() });
  },
  head: () => ({ meta: [{ title: "Créer mon établissement — MBGEduGuinée" }] }),
  component: CreateSchoolOffer,
});

const STEPS = ["Offre", "Confirmation", "Établissement"];

function Stepper({ current }: { current: 1 | 2 }) {
  return (
    <ol className="mx-auto mb-8 flex max-w-xl items-center justify-center gap-2 text-xs sm:text-sm">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = n < current;
        const active = n === current;
        return (
          <li key={label} className="flex items-center gap-2">
            <span className={`flex size-7 items-center justify-center rounded-full border text-xs font-bold ${done ? "border-[#06B6D4] bg-[#06B6D4] text-[#04222b]" : active ? "border-[#0B57D0] bg-[#0B57D0] text-white" : "bg-white text-muted-foreground"}`}>
              {done ? <Check className="size-4" /> : n}
            </span>
            <span className={active ? "font-semibold" : "text-muted-foreground"}>{label}</span>
            {n < STEPS.length && <span className="mx-1 hidden h-px w-6 bg-border sm:block" />}
          </li>
        );
      })}
    </ol>
  );
}

function FeatureList({ offer }: { offer: PublicOffer }) {
  return (
    <ul className="space-y-2.5 text-sm">
      {offerFeatures(offer).map((f) => (
        <li key={f.label} className={f.included ? "flex gap-3" : "flex gap-3 text-muted-foreground"}>
          {f.included ? <Check className="mt-0.5 size-4 shrink-0 text-[#0B1F3A]" /> : <X className="mt-0.5 size-4 shrink-0" />}
          <span>{f.label}{f.included ? "" : " — non inclus"}</span>
        </li>
      ))}
    </ul>
  );
}

function CreateSchoolOffer() {
  const offers = usePublicOffers();
  // Pour retrouver l'offre choisie (offre par élève OU offre établissement, ex. depuis /offres-etablissement).
  const { offers: signupOffers, loading: offersLoading } = useSignupOffersState();
  const { offre } = Route.useSearch();
  // Le choix est conservé dans la session : retour arrière, rechargement ou changement de page ne le font pas perdre.
  const [code, setCode] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [accepted, setAccepted] = useState(false);

  useEffect(() => {
    const fromUrl = offre ? resolveSignupOffer(offre, signupOffers) : null;
    if (fromUrl) saveSignupOfferCode(fromUrl.code);
    setCode(fromUrl ? fromUrl.code : readSignupOfferCode());
    setReady(true);
    // Une seule initialisation : les offres sont rafraîchies ensuite sans écraser le choix de l'utilisateur.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Lien direct /creer-etablissement?offre=etablissement_a : on attend que les offres établissement soient chargées.
  useEffect(() => {
    if (!offre || code) return;
    const f = resolveSignupOffer(offre, signupOffers);
    if (f) { saveSignupOfferCode(f.code); setCode(f.code); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signupOffers.length]);

  const selected = resolveSignupOffer(code, signupOffers);

  // Offre mémorisée mais retirée entre-temps par le Super Admin : on oublie le choix et on revient à la liste.
  useEffect(() => {
    if (ready && !offersLoading && code && !selected) {
      clearSignupOfferCode();
      setCode(null);
    }
  }, [ready, offersLoading, code, selected]);

  function choose(o: PublicOffer) {
    saveSignupOfferCode(o.code, o);
    setCode(o.code);
    window.scrollTo?.({ top: 0 });
  }
  function change() {
    clearSignupOfferCode();
    setCode(null);
    setAccepted(false);
  }
  function next() {
    if (!selected) return;
    if (selected.flat && !accepted) return;
    saveSignupOfferCode(selected.code, selected);
    // /auth lit son contexte (espace + mode) dans l'URL : navigation complète, le choix reste dans la session.
    window.location.assign("/auth?role=etablissement&mode=signup");
  }

  return (
    <div className="min-h-screen bg-[#F5F9FF] text-[#0B1F3A]">
      <header className="border-b bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 lg:px-8">
          <Link to="/" className="flex items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl bg-[#0B57D0] text-white shadow-sm"><School className="size-5" /></div>
            <div><div className="font-display font-bold leading-none">MBGEduGuinée</div><div className="mt-1 text-xs text-muted-foreground">Gestion scolaire</div></div>
          </Link>
          <Button variant="ghost" asChild className="text-[#0B1F3A]"><Link to="/"><ArrowLeft className="mr-2 size-4" /> Accueil</Link></Button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-10 lg:px-8 lg:py-14">
        {!ready ? null : !selected ? (
          <>
            <Stepper current={1} />
            <div className="mx-auto max-w-2xl text-center">
              <Badge variant="secondary" className="border-[#06B6D4]/20 bg-[#E6F7FB] text-[#0B1F3A]">Étape 1 sur 3</Badge>
              <h1 className="mt-4 font-display text-3xl font-bold sm:text-4xl">Choisissez l'offre de votre établissement</h1>
              <p className="mt-3 leading-7 text-muted-foreground">Le tarif est par élève et par année scolaire. Vous devez sélectionner une offre pour continuer ; elle pourra être modifiée ensuite par l'administration de la plateforme.</p>
            </div>
            <div className="mt-10 grid gap-6 lg:grid-cols-3">
              {offers.map((o) => {
                const featured = o.code === "standard";
                return (
                  <Card key={o.code} className={featured ? "relative border-[#06B6D4] shadow-xl" : "border-[#0B1F3A]/15 shadow-sm"}>
                    <CardContent className="flex h-full flex-col p-7">
                      {featured && <Badge className="absolute -top-3 left-7 bg-[#06B6D4] text-[#04222b]">Le plus choisi</Badge>}
                      <div className="text-sm font-medium text-muted-foreground">Offre {o.name}</div>
                      <div className="mt-2 font-display text-4xl font-bold">{formatPublicGNF(o.price).replace(" GNF", "")} <span className="text-lg">GNF</span></div>
                      <div className="mt-1 text-sm text-muted-foreground">par élève / an</div>
                      <p className="mt-2 text-xs text-muted-foreground">{OFFER_DURATION_TEXT}</p>
                      <div className="mt-5 rounded-xl bg-[#EEF4FA] p-3 text-sm">
                        {o.commission > 0 ? <>Part reversée à l'établissement : <strong>{formatPublicGNF(o.commission)}</strong> par cotisation validée</> : <>Aucune part reversée à l'établissement</>}
                      </div>
                      <div className="mt-6 flex-1"><FeatureList offer={o} /></div>
                      <Button className="mt-7" variant={featured ? "default" : "outline"} onClick={() => choose(o)}>Choisir l'offre {o.name}</Button>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
            <FlatOffersSection onChoose={(f) => choose(flatToPublicOffer(f))} selectedCode={code} />
            <PlanFeatures offers={offers} />
          </>
        ) : (
          <>
            <Stepper current={2} />
            <div className="mx-auto max-w-2xl">
              <div className="text-center">
                <Badge variant="secondary" className="border-[#06B6D4]/20 bg-[#E6F7FB] text-[#0B1F3A]">Étape 2 sur 3</Badge>
                <h1 className="mt-4 font-display text-3xl font-bold sm:text-4xl">Confirmez votre offre</h1>
              </div>
              <Card className="mt-8 border-[#0B1F3A]/15 shadow-xl">
                <CardContent className="p-7 sm:p-9">
                  <div className="text-sm font-medium text-muted-foreground">Offre choisie</div>
                  <div className="mt-1 font-display text-2xl font-bold">{selected.name}</div>
                  {selected.flat ? (
                    <>
                      <div className="mt-3 font-display text-4xl font-bold">{formatPublicGNF(selected.flat.monthlyPrice).replace(" GNF", "")} <span className="text-lg">GNF / mois</span></div>
                      <div className="mt-1 text-sm font-semibold">{studentRangeText(selected.flat)}</div>
                      <div className="mt-1 text-sm text-muted-foreground">Facturation mensuelle · valable du {formatDateFr(selected.flat.validFrom)} au {formatDateFr(selected.flat.validUntil)} (année scolaire {selected.flat.yearLabel})</div>
                      {selected.flat.freeMonths > 0 && <div className="mt-1 text-sm text-muted-foreground">Paiement annuel possible : {formatPublicGNF(selected.flat.annualPrice)} ({selected.flat.freeMonths} mois offerts)</div>}
                      <FlatSimulation offerCode={selected.code} />
                      <p className="mt-3 rounded-lg border border-[#06B6D4]/40 bg-[#EFFAFD] p-3 text-xs">Votre établissement sera créé maintenant ; le paiement se fait à l'étape suivante, sur la page « Finalisez votre abonnement ».</p>
                    </>
                  ) : (
                    <>
                      <div className="mt-3 font-display text-4xl font-bold">{formatPublicGNF(selected.price).replace(" GNF", "")} <span className="text-lg">GNF</span></div>
                      <div className="mt-1 text-sm text-muted-foreground">par élève / an — {OFFER_DURATION_TEXT.toLowerCase()}</div>
                    </>
                  )}
                  <div className="mt-6"><FeatureList offer={selected} /></div>
                  <div className="mt-6 space-y-2 rounded-xl bg-[#EEF4FA] p-4 text-sm leading-6">
                    {offerConditions(selected).map((c) => <p key={c}>{c}</p>)}
                  </div>
                  {selected.flat && (
                    <label className="mt-4 flex cursor-pointer items-start gap-3 text-sm">
                      <input type="checkbox" className="mt-1 size-4" checked={accepted} onChange={(e) => setAccepted(e.target.checked)} />
                      <span>J'ai lu et j'accepte ces conditions, y compris le calendrier de paiement mensuel.</span>
                    </label>
                  )}
                  <div className="mt-8 flex flex-col-reverse gap-3 sm:flex-row sm:justify-between">
                    <Button variant="outline" onClick={change}><ArrowLeft className="mr-2 size-4" /> Changer d'offre</Button>
                    <Button className="bg-[#0B57D0] text-white hover:bg-[#0A4BB5]" onClick={next} disabled={!!selected.flat && !accepted}>Continuer <ArrowRight className="ml-2 size-4" /></Button>
                  </div>
                </CardContent>
              </Card>
            </div>
          </>
        )}
      </main>
    </div>
  );
}

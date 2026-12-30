import { validateFullName } from "@/lib/person-name";
import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { SupportContact } from "@/components/SupportContact";
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { registerSchool } from "@/lib/school-signup.functions";
import { GradingModeChoice } from "@/components/GradingModeChoice";
import { redeemAccessCodeAndSignUp } from "@/lib/access-codes.functions";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { School, AlertCircle, CheckCircle2, HelpCircle } from "lucide-react";
import { toast } from "sonner";
import { logLogin } from "@/lib/audit";
import { loadUserContext, resolveUserHome } from "@/lib/auth-redirect";
import { offlineHomePath, resolveEntry } from "@/lib/offline-entry";
import { usePublicOffers } from "@/hooks/usePublicOffers";
import { useSignupOffersState } from "@/hooks/useSignupOffers";
import { familyFeeText } from "@/lib/public-offers";
import { InstallGate } from "@/components/InstallGate";
import { PasswordInput } from "@/components/PasswordInput";
import { AuthShowcase } from "@/components/AuthShowcase";
import { PasswordStrength } from "@/components/PasswordStrength";
import { SignupOfferGate } from "@/components/SignupOfferGate";
import { clearSignupOfferCode, readSignupOfferCode, readSignupOfferSnapshot, resolveSignupOffer } from "@/lib/signup-offer";


const emptySignUp = { email: "", password: "", fullName: "", phone: "", schoolName: "", schoolAddress: "", schoolPhone: "", maternelleGrading: "" as "" | "notes" | "appreciations" };
const emptyFamilySignUp = { code: "", email: "", password: "", fullName: "", phone: "", asRole: "parent" as "parent" | "eleve" };

// Validation du format du code : XXXXX-XXXXX
function validateAccessCodeFormat(code: string): boolean {
  const pattern = /^[A-Z0-9]{5}-[A-Z0-9]{5}$/;
  return pattern.test(code.trim());
}

function formatNumber(n: number) {
  return new Intl.NumberFormat("fr-FR").format(n);
}

type AuthSpace = "etablissement" | "parent" | "eleve";
type AuthMode = "signin" | "signup";

function readAuthContext(): { space: AuthSpace | null; mode: AuthMode } {
  if (typeof window === "undefined") return { space: null, mode: "signin" };
  const params = new URLSearchParams(window.location.search);
  const rawSpace = params.get("role");
  const rawMode = params.get("mode");
  const space = rawSpace === "etablissement" || rawSpace === "parent" || rawSpace === "eleve" ? rawSpace : null;
  const mode = rawMode === "signup" ? "signup" : "signin";
  return { space, mode };
}

export const Route = createFileRoute("/auth")({
  ssr: false,
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const entry = await resolveEntry(() => supabase.auth.getUser(), localStorage);
    if (entry.kind === "online") throw redirect({ to: await resolveUserHome() });
    if (entry.kind === "offline") {
      // Sans réseau, la connexion est impossible : on ouvre directement l'espace de l'utilisateur déjà connecté.
      const home = offlineHomePath(entry.user.id, localStorage);
      if (home) throw redirect({ to: home as any });
    }
  },
  head: () => ({ meta: [{ title: "Connexion — MBGEduGuinée" }] }),
  component: AuthPageWithInstallGate,
});

function AuthPageWithInstallGate() {
  return <InstallGate><AuthPage /></InstallGate>;
}

function AuthPage() {
  // Montant réel des offres (modifiable par le Super Admin) : jamais écrit en dur.
  const publicOffers = usePublicOffers();
  const { offers: signupOffers, loading: signupOffersLoading, failed: signupOffersFailed } = useSignupOffersState();
  const feeText = familyFeeText(publicOffers);
  // Offre choisie à l'étape précédente (page « Créer un établissement ») ; null = formulaire de création bloqué.
  const storedOfferCode = readSignupOfferCode();
  // Si la liste des offres est lente ou indisponible, on s'appuie sur la copie de l'offre choisie (le serveur revalide de toute façon).
  const signupOffer = resolveSignupOffer(storedOfferCode, signupOffers)
    ?? (signupOffersLoading || signupOffersFailed ? readSignupOfferSnapshot(storedOfferCode) : null);
  const navigate = useNavigate();
  const authContext = readAuthContext();
  const authSpace = authContext.space;
  const [dedicatedMode, setDedicatedMode] = useState<AuthMode>(authContext.mode);
  const [introDone, setIntroDone] = useState(false);
  // Animations : actives sauf si l'appareil demande de les réduire ; l'utilisateur peut les forcer (réglage Windows « animations » souvent désactivé).
  const [motion, setMotion] = useState(true);
  useEffect(() => {
    try {
      const saved = localStorage.getItem("auth-motion");
      if (saved === "on" || saved === "off") return setMotion(saved === "on");
    } catch { /* stockage indisponible */ }
    setMotion(!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches);
  }, []);
  const toggleMotion = () => setMotion((m) => { try { localStorage.setItem("auth-motion", m ? "off" : "on"); } catch { /* ignoré */ } return !m; });
  useEffect(() => { const t = setTimeout(() => setIntroDone(true), 3000); return () => clearTimeout(t); }, []);
  const [loading, setLoading] = useState(false);
  const [signIn, setSignIn] = useState({ email: "", password: "" });
  const [signUp, setSignUp] = useState(emptySignUp);
  const [trap, setTrap] = useState("");
  const formOpenedAt = useRef(Date.now());
  const [familySignUp, setFamilySignUp] = useState({
    ...emptyFamilySignUp,
    asRole: authSpace === "eleve" ? "eleve" : "parent",
  });
  const [familyMode, setFamilyMode] = useState<"signin" | "signup">("signin");
  const [resetLoading, setResetLoading] = useState(false);
  const redeemFn = useServerFn(redeemAccessCodeAndSignUp);

  useEffect(() => {
    setDedicatedMode(authContext.mode);
    if (authSpace === "parent" || authSpace === "eleve") {
      setFamilySignUp((current) => ({ ...current, asRole: authSpace }));
    }
  }, [authContext.mode, authSpace]);

  const [shake, setShake] = useState(false);
  const triggerShake = () => { setShake(true); setTimeout(() => setShake(false), 600); };
  const [welcome, setWelcome] = useState<{ name: string; school: string } | null>(null);
  const [lastUser, setLastUser] = useState<{ first: string } | null>(null);
  useEffect(() => {
    try { const raw = localStorage.getItem("auth-last-user"); if (raw) setLastUser(JSON.parse(raw)); } catch { /* ignoré */ }
  }, []);
  const afterAuth = async () => {
    const dest = await resolveUserHome();
    let name = "", school = "", mail = "";
    try {
      const { data: u } = await supabase.auth.getUser();
      if (u.user) {
        mail = String(u.user.email ?? "");
        const { data: p } = await supabase.from("profiles").select("full_name, school_id").eq("id", u.user.id).maybeSingle();
        name = String((p as any)?.full_name ?? "").trim();
        const sid = (p as any)?.school_id;
        if (sid) { const { data: sc } = await supabase.from("schools").select("name").eq("id", sid).maybeSingle(); school = String((sc as any)?.name ?? ""); }
      }
    } catch { /* l'accueil reste utilisable sans le nom */ }
    // Un « nom » identique au début de l'adresse e-mail, ou contenant chiffres/@, est un identifiant, pas un prénom.
    const local = mail.split("@")[0]?.toLowerCase() ?? "";
    const looksLikeId = !name || name.toLowerCase() === local || /[\d@_]/.test(name.split(/\s+/)[0] ?? "");
    const rawFirst = looksLikeId ? "" : (name.split(/\s+/)[0] ?? "");
    const first = rawFirst ? rawFirst.charAt(0).toUpperCase() + rawFirst.slice(1) : "";
    try { if (first) localStorage.setItem("auth-last-user", JSON.stringify({ first })); else localStorage.removeItem("auth-last-user"); } catch { /* ignoré */ }
    setWelcome({ name: first || "à vous", school });
    await new Promise((r) => setTimeout(r, motion ? 1300 : 300));
    await navigate({ to: dest, replace: true });
  };

  async function ensureSelectedSpace(): Promise<boolean> {
    if (!authSpace) return true;
    const ctx = await loadUserContext();
    if (!ctx) return false;

    const matches =
      authSpace === "parent"
        ? ctx.roles.includes("parent")
        : authSpace === "eleve"
          ? ctx.roles.includes("eleve")
          : ctx.isSuperAdmin || ctx.roles.some((role) => role !== "parent" && role !== "eleve");

    if (matches) return true;

    await supabase.auth.signOut();
    const labels = { etablissement: "Établissement", parent: "Parent / Tuteur", eleve: "Élève" };
    toast.error(`Ce compte n'est pas associé à l'espace ${labels[authSpace]}.`);
    return false;
  }

  useEffect(() => {
    if (typeof window === "undefined") return;
    const hash = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const type = hash.get("type");
    if (type === "recovery" || type === "invite") {
      void navigate({ to: "/definir-mot-de-passe", replace: true });
    }
  }, [navigate]);

  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);

  async function handleSignIn(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setLoading(true);
    const { error } = await supabase.auth.signInWithPassword(signIn);
    setLoading(false);
    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("confirm")) setUnconfirmedEmail(signIn.email.trim());
      else if (msg.includes("invalid")) { triggerShake(); return toast.error("Email ou mot de passe incorrect"); }
      return toast.error(error.message);
    }
    if (!(await ensureSelectedSpace())) {
      setLoading(false);
      return;
    }
    setUnconfirmedEmail(null);
    toast.success("Connexion réussie");
    void logLogin(signIn.email.trim());
    afterAuth();
  }

  async function handleResend() {
    const email = unconfirmedEmail ?? signIn.email.trim();
    if (!email || resending) return;
    setResending(true);
    const { error } = await supabase.auth.resend({
      type: "signup",
      email,
      options: { emailRedirectTo: window.location.origin + (authSpace ? `/auth?role=${authSpace}&mode=signin` : "/auth") },
    });
    setResending(false);
    if (error) return toast.error(error.message);
    toast.success("E-mail de confirmation renvoyé. Vérifiez votre boîte de réception.");
  }

  const [rechecking, setRechecking] = useState(false);
  async function handleRecheck() {
    if (rechecking) return;
    if (!signIn.password) return toast.error("Saisissez votre mot de passe pour vérifier.");
    setRechecking(true);
    const { error } = await supabase.auth.signInWithPassword({
      email: unconfirmedEmail ?? signIn.email.trim(),
      password: signIn.password,
    });
    setRechecking(false);
    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("confirm")) return toast.info("E-mail toujours non confirmé. Réessayez dans un instant.");
      return toast.error(error.message);
    }
    if (!(await ensureSelectedSpace())) {
      setRechecking(false);
      return;
    }
    setUnconfirmedEmail(null);
    toast.success("E-mail confirmé. Redirection...");
    afterAuth();
  }

  async function handleSignUp(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    { const nameErr = validateFullName(signUp.fullName); if (nameErr) return void toast.error(nameErr); }
    if (!signupOffer) {
      toast.error("Choisissez d'abord une offre pour créer votre établissement.");
      void navigate({ to: "/creer-etablissement", replace: true });
      return;
    }
    setLoading(true);
    try {
      const res = await registerSchool({
        data: {
          email: signUp.email.trim(),
          password: signUp.password,
          fullName: signUp.fullName.trim(),
          phone: signUp.phone.trim() || null,
          schoolName: signUp.schoolName.trim(),
          schoolAddress: signUp.schoolAddress.trim() || null,
          schoolPhone: signUp.schoolPhone.trim() || null,
          maternelleGrading: signUp.maternelleGrading || undefined,
          offerCode: signupOffer.code,
          expectedPrice: signupOffer.flat ? signupOffer.flat.monthlyPrice : signupOffer.price,
          trap,
          elapsedMs: Date.now() - formOpenedAt.current,
        },
      });
      if (!res.ok) {
        setLoading(false);
        toast.error(res.error);
        return;
      }
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: signUp.email.trim(),
        password: signUp.password,
      });
      if (signInErr) {
        clearSignupOfferCode();
        toast.success("Compte créé. Connectez-vous avec votre e-mail et mot de passe.");
        setSignUp(emptySignUp);
        setLoading(false);
        return;
      }
      const wasFlat = !!signupOffer.flat;
      toast.success(wasFlat ? "Établissement créé. Finalisez maintenant votre abonnement." : "Établissement créé avec succès. Bienvenue !");
      clearSignupOfferCode();
      setSignUp(emptySignUp);
      setLoading(false);
      // Forfait : l'établissement est créé AVANT le paiement ; on l'amène directement à la page de finalisation.
      if (wasFlat) void navigate({ to: "/mon-forfait", search: { finaliser: "1" }, replace: true });
      else afterAuth();
    } catch (err: any) {
      setLoading(false);
      toast.error(err?.message ?? "Échec de l'inscription");
    }
  }

  const [familyLoading, setFamilyLoading] = useState(false);
  async function handleFamilySignUp(e: React.FormEvent) {
    e.preventDefault();
    if (familyLoading) return;

    { const nameErr = validateFullName(familySignUp.fullName); if (nameErr) return void toast.error(nameErr); }
    // Validation du format du code
    const codeFormatted = familySignUp.code.trim().toUpperCase();
    if (!validateAccessCodeFormat(codeFormatted)) {
      return toast.error("Format du code invalide. Le code doit être au format XXXXX-XXXXX (ex: HZDVS-ZZ4WR)");
    }

    setFamilyLoading(true);
    try {
      const res = await redeemFn({
        data: {
          code: codeFormatted,
          email: familySignUp.email.trim(),
          password: familySignUp.password,
          fullName: familySignUp.fullName.trim(),
          phone: familySignUp.phone.trim() || null,
          asRole: familySignUp.asRole,
        },
      });
      if (!res.ok) {
        setFamilyLoading(false);
        // Messages d'erreur plus spécifiques
        const errorMsg = res.error?.toLowerCase() || "";
        if (errorMsg.includes("utilisé") || errorMsg.includes("used")) {
          return toast.error("Ce code a été utilisé. Contactez votre directeur ou informaticien pour un nouveau code.");
        }
        if (errorMsg.includes("invalide") || errorMsg.includes("invalid") || errorMsg.includes("found")) {
          return toast.error("Ce code d'accès est invalide ou expiré. Contactez votre directeur ou informaticien.");
        }
        if (errorMsg.includes("email")) {
          return toast.error("Cet email est déjà utilisé. Essayez un autre email ou connectez-vous directement.");
        }
        return toast.error(res.error);
      }

      // Connexion automatique après création
      const { error: signInErr } = await supabase.auth.signInWithPassword({
        email: familySignUp.email.trim(),
        password: familySignUp.password,
      });
      setFamilyLoading(false);

      if (signInErr) {
        toast.success(`✅ Compte créé avec succès. Votre dossier sera accessible une fois le paiement de ${feeText} validé par l'école.`);
        setFamilySignUp(emptyFamilySignUp);
        setFamilyMode("signin");
        if (authSpace) setDedicatedMode("signin");
        return;
      }

      toast.success(`✅ Compte créé avec succès. Votre dossier sera accessible une fois le paiement de ${feeText} validé par l'école.`);
      setFamilySignUp(emptyFamilySignUp);
      setFamilyMode("signin");
      if (authSpace) setDedicatedMode("signin");
      // Ne pas rediriger immédiatement, laisser le message affiché
      setTimeout(afterAuth, 2000);
    } catch (err: any) {
      setFamilyLoading(false);
      toast.error(err?.message ?? "Échec de l'inscription");
    }
  }

  async function handleGoogle() {
    const dest = authSpace ? `/auth?role=${authSpace}&mode=signin` : "/auth";
    const result = await lovable.auth.signInWithOAuth("google", {
      redirect_uri: window.location.origin + dest,
    });
    if (result.error) return toast.error("Connexion Google indisponible");
    if (result.redirected) return;
    afterAuth();
  }

  const signInSupport = (
    <>
      <Button
        type="button"
        variant="link"
        className="w-full text-xs"
        disabled={resetLoading}
        onClick={async () => {
          const email = signIn.email.trim();
          if (!email) return toast.error("Saisissez d’abord votre adresse e-mail.");
          setResetLoading(true);
          const { error } = await supabase.auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/definir-mot-de-passe`,
          });
          setResetLoading(false);
          if (error) return toast.error(`Impossible d’envoyer le lien : ${error.message}`);
          toast.success("Lien de récupération envoyé. Vérifiez votre boîte e-mail.");
        }}
      >
        {resetLoading ? "Envoi…" : "Mot de passe oublié ?"}
      </Button>
      {unconfirmedEmail && (
        <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 dark:bg-amber-950/30 p-3 text-sm">
          <p className="mb-2">Votre e-mail <span className="font-medium">{unconfirmedEmail}</span> n'est pas encore confirmé.</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={handleResend} disabled={resending}>
              {resending ? "Envoi..." : "Renvoyer l'e-mail de confirmation"}
            </Button>
            <Button type="button" size="sm" onClick={handleRecheck} disabled={rechecking}>
              {rechecking ? "Vérification..." : "Vérifier à nouveau"}
            </Button>
          </div>
        </div>
      )}
    </>
  );

  return (
    <div className={`auth-stage${introDone ? " auth-ready" : ""}${motion ? " auth-motion" : ""} min-h-screen flex items-center justify-center p-4`} style={{ ["--auth-accent" as any]: authSpace === "parent" ? "#10B981" : authSpace === "eleve" ? "#8B5CF6" : "#3B82F6" }}>
      <span className="auth-blob auth-blob-1" aria-hidden="true" />
      <span className="auth-blob auth-blob-2" aria-hidden="true" />
      <span className="auth-blob auth-blob-3" aria-hidden="true" />
      <button type="button" onClick={toggleMotion} className="absolute right-4 top-4 z-20 rounded-full border border-white/30 bg-white/10 px-3 py-1 text-xs text-white/90 backdrop-blur hover:bg-white/20">{motion ? "Animations : activées" : "Animations : désactivées"}</button>
      {welcome && (
        <div className="auth-welcome fixed inset-0 z-30 flex flex-col items-center justify-center bg-[#071327]/85 text-white backdrop-blur-md" role="status">
          <svg viewBox="0 0 52 52" className="size-24" aria-hidden="true"><circle className="auth-check-circle" cx="26" cy="26" r="23" fill="none" stroke="#10B981" strokeWidth="3" /><path className="auth-check-path" d="M15 27l8 8 15-17" fill="none" stroke="#10B981" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /></svg>
          <p className="mt-5 font-display text-2xl font-bold">Bienvenue, {welcome.name}</p>
          {welcome.school && <p className="mt-1 text-white/70">{welcome.school}</p>}
        </div>
      )}
      <div className="relative z-10 flex w-full max-w-5xl items-center justify-center gap-14">
      <AuthShowcase space={authSpace} />
      <div className="w-full max-w-md">
        <Link to="/" className="auth-logo flex items-center gap-3 mb-8 justify-center">
          <div className="auth-logo-mark size-12 rounded-xl text-white flex items-center justify-center">
            <School className="size-6" />
          </div>
          <div>
            <div className="font-display font-bold text-2xl leading-none text-white">MBGEduGuinée</div>
            <div className="text-xs text-white/70 mt-1">Gestion scolaire numérique</div>
          </div>
        </Link>
        <Card className={`auth-glass${shake ? " auth-shake" : ""}`}>
          <CardHeader>
            <CardTitle>{lastUser?.first && !/[\d@_]/.test(lastUser.first) && dedicatedMode !== "signup" ? `Bon retour, ${lastUser.first}` : "Bienvenue"}{lastUser && dedicatedMode !== "signup" && <button type="button" className="ml-2 text-xs font-normal text-muted-foreground underline" onClick={() => { try { localStorage.removeItem("auth-last-user"); } catch { /* ignoré */ } setLastUser(null); }}>Pas vous ?</button>}</CardTitle>
            <CardDescription>
              {authSpace === "etablissement"
                ? dedicatedMode === "signup"
                  ? "Créez votre établissement directement depuis cet espace."
                  : "Connectez-vous à votre compte établissement."
                : authSpace === "parent"
                  ? dedicatedMode === "signup"
                    ? "Créez votre compte Parent / Tuteur avec le code fourni par l'école."
                    : "Connectez-vous à votre espace Parent / Tuteur."
                  : authSpace === "eleve"
                    ? dedicatedMode === "signup"
                      ? "Créez votre compte Élève avec le code fourni par l'école."
                      : "Connectez-vous à votre espace Élève."
                    : "Connectez-vous ou créez votre compte établissement"}
            </CardDescription>
          </CardHeader>
          <CardContent key={`${authSpace ?? "none"}-${dedicatedMode}`} className="auth-flip">
            {authSpace ? (
              <div className="space-y-4">
                <nav className="flex gap-1 rounded-full bg-slate-900/5 p-1 text-xs font-medium" aria-label="Choisir mon espace">
                  {([["etablissement", "Établissement"], ["parent", "Parent"], ["eleve", "Élève"]] as const).map(([k, label]) => (
                    <a key={k} href={`/auth?role=${k}&mode=${dedicatedMode}`} aria-current={authSpace === k ? "page" : undefined}
                      className={`flex-1 rounded-full px-3 py-1.5 text-center transition ${authSpace === k ? "bg-[var(--auth-accent)] text-white shadow" : "text-slate-600 hover:bg-white/70"}`}>{label}</a>
                  ))}
                </nav>
                <div className="rounded-xl border border-[#0B1F3A]/10 bg-[#F5F9FF] p-4">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[#0B1F3A]/60">Espace sélectionné</div>
                  <div className="mt-1 text-lg font-display font-bold">{authSpace === "etablissement" ? "Établissement" : authSpace === "parent" ? "Parent / Tuteur" : "Élève"}</div>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {authSpace === "etablissement"
                      ? dedicatedMode === "signup"
                        ? "Créez votre établissement et votre compte administrateur."
                        : "Connectez-vous à votre espace établissement."
                      : authSpace === "parent"
                        ? dedicatedMode === "signup"
                          ? "Créez votre compte Parent / Tuteur avec le code fourni par l'école."
                          : "Connectez-vous à votre espace Parent / Tuteur."
                        : dedicatedMode === "signup"
                          ? "Créez votre compte Élève avec le code fourni par l'école."
                          : "Connectez-vous à votre espace Élève."}
                  </p>
                </div>

                {authSpace === "etablissement" && dedicatedMode === "signup" ? (
                  <SignupOfferGate offer={signupOffer} loading={signupOffersLoading}><form onSubmit={handleSignUp} className="space-y-3"><div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}><label>Site web<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Établissement</div>
                    <div><Label>Nom de l'établissement *</Label><Input required value={signUp.schoolName} onChange={(e) => setSignUp({ ...signUp, schoolName: e.target.value })} placeholder="Ex : École Les Palmiers" /></div>
                    <div><Label>Adresse</Label><Input value={signUp.schoolAddress} onChange={(e) => setSignUp({ ...signUp, schoolAddress: e.target.value })} placeholder="Ville, quartier" /></div>
                    <div><Label>Téléphone de l'établissement</Label><Input value={signUp.schoolPhone} onChange={(e) => setSignUp({ ...signUp, schoolPhone: e.target.value })} placeholder="+224..." /></div>
<GradingModeChoice value={signUp.maternelleGrading} onChange={(v) => setSignUp({ ...signUp, maternelleGrading: v })} />
                    <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground pt-2">Administrateur</div>
                    <div><Label>Nom complet *</Label><Input required value={signUp.fullName} onChange={(e) => setSignUp({ ...signUp, fullName: e.target.value })} /></div>
                    <div><Label>Téléphone</Label><Input value={signUp.phone} onChange={(e) => setSignUp({ ...signUp, phone: e.target.value })} placeholder="+224..." /></div>
                    <div><Label>Email *</Label><Input type="email" required value={signUp.email} onChange={(e) => setSignUp({ ...signUp, email: e.target.value })} /></div>
                    <div><Label>Mot de passe * (12 caractères min.)</Label><PasswordInput required minLength={12} value={signUp.password} onChange={(e) => setSignUp({ ...signUp, password: e.target.value })} /><PasswordStrength value={signUp.password} /></div>
                    <Button type="submit" className="w-full" disabled={loading}>{loading ? "Création en cours..." : "Créer mon établissement"}</Button>
                    <Button type="button" variant="link" className="w-full text-xs" onClick={() => setDedicatedMode("signin")}>J'ai déjà un compte établissement</Button>
                  </form></SignupOfferGate>
                ) : authSpace === "etablissement" ? (
                  <form onSubmit={handleSignIn} className="space-y-3">
                    <div><Label>Email</Label><Input type="email" required value={signIn.email} onChange={(e) => setSignIn({ ...signIn, email: e.target.value })} /></div>
                    <div><Label>Mot de passe</Label><PasswordInput required value={signIn.password} onChange={(e) => setSignIn({ ...signIn, password: e.target.value })} /></div>
                    <Button type="submit" className="w-full" disabled={loading}>{loading ? "Connexion..." : "Se connecter"}</Button>
                    {signInSupport}
                    <Button type="button" variant="link" className="w-full text-xs" onClick={() => setDedicatedMode("signup")}>Créer mon établissement</Button>
                  </form>
                ) : (
                  <>
                    {dedicatedMode === "signin" ? (
                      <form onSubmit={handleSignIn} className="space-y-3">
                        <div><Label>Email</Label><Input type="email" required value={signIn.email} onChange={(e) => setSignIn({ ...signIn, email: e.target.value })} /></div>
                        <div><Label>Mot de passe</Label><PasswordInput required value={signIn.password} onChange={(e) => setSignIn({ ...signIn, password: e.target.value })} /></div>
                        <Button type="submit" className="w-full" disabled={loading}>{loading ? "Connexion..." : "Se connecter"}</Button>
                        {signInSupport}
                        <Button type="button" variant="link" className="w-full text-xs" onClick={() => { setFamilySignUp((current) => ({ ...current, asRole: authSpace })); setDedicatedMode("signup"); }}>Créer un compte avec un code d'accès</Button>
                      </form>
                    ) : (
                      <form onSubmit={handleFamilySignUp} className="space-y-3">
                        <div>
                          <Label>Code d'accès *</Label>
                          <Input required className="font-mono tracking-wider uppercase" placeholder="XXXXX-XXXXX (ex: HZDVS-ZZ4WR)" value={familySignUp.code} onChange={(e) => setFamilySignUp({ ...familySignUp, code: e.target.value.toUpperCase() })} />
                          <p className="text-xs text-muted-foreground mt-1">Fourni par votre directeur ou informaticien — un code par personne.</p>
                        </div>
                        <div className="rounded-md bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 p-3">
                          <div className="flex gap-2 text-sm"><HelpCircle className="size-4 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" /><div className="text-blue-900 dark:text-blue-200"><p className="font-medium mb-1">Vous avez oublié votre code ?</p><p>Contactez le directeur ou l'informaticien de votre école pour obtenir un nouveau code d'accès.</p></div></div>
                        </div>
                        <div><Label>Vous êtes *</Label><div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm font-medium">{authSpace === "parent" ? "Parent / Tuteur" : "Élève"}</div></div>
                        <div><Label>Nom complet *</Label><Input required value={familySignUp.fullName} onChange={(e) => setFamilySignUp({ ...familySignUp, fullName: e.target.value })} /></div>
                        <div><Label>Téléphone</Label><Input value={familySignUp.phone} onChange={(e) => setFamilySignUp({ ...familySignUp, phone: e.target.value })} placeholder="+224..." /></div>
                        <div><Label>Email *</Label><Input type="email" required value={familySignUp.email} onChange={(e) => setFamilySignUp({ ...familySignUp, email: e.target.value })} /></div>
                        <div><Label>Mot de passe * (12 caractères min.)</Label><PasswordInput required minLength={12} value={familySignUp.password} onChange={(e) => setFamilySignUp({ ...familySignUp, password: e.target.value })} /><PasswordStrength value={familySignUp.password} /></div>
                        <div className="rounded-md bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 p-3 text-sm text-amber-900 dark:text-amber-200"><div className="flex gap-2"><AlertCircle className="size-4 flex-shrink-0 mt-0.5" /><div><p className="font-medium">Montant à payer : <span className="font-bold">{feeText}</span></p><p className="mt-1">Votre dossier sera accessible une fois ce montant validé par l'école.</p></div></div></div>
                        <Button type="submit" className="w-full" disabled={familyLoading}>{familyLoading ? "Création en cours..." : "Créer mon compte"}</Button>
                        <Button type="button" variant="link" className="w-full text-xs" onClick={() => setDedicatedMode("signin")}>Vous avez déjà un compte ? Se connecter</Button>
                      </form>
                    )}
                  </>
                )}

                <Button type="button" variant="ghost" className="w-full text-xs" onClick={() => navigate({ to: "/auth", replace: true })}>Voir les autres espaces</Button>
              </div>
            ) : (
                          <Tabs defaultValue="signin">
                            <TabsList className="grid grid-cols-3 mb-4">
                              <TabsTrigger value="signin">Connexion</TabsTrigger>
                              <TabsTrigger value="signup">Établissement</TabsTrigger>
                              <TabsTrigger value="family">Parent/Élève</TabsTrigger>
                            </TabsList>
                            <TabsContent value="signin">
                              <form onSubmit={handleSignIn} className="space-y-3">
                                <div><Label>Email</Label><Input type="email" required value={signIn.email} onChange={(e) => setSignIn({ ...signIn, email: e.target.value })} /></div>
                                <div><Label>Mot de passe</Label><PasswordInput required value={signIn.password} onChange={(e) => setSignIn({ ...signIn, password: e.target.value })} /></div>
                                <Button type="submit" className="w-full" disabled={loading}>{loading ? "Connexion..." : "Se connecter"}</Button>
                                <Button
                                  type="button"
                                  variant="link"
                                  className="w-full text-xs"
                                  disabled={resetLoading}
                                  onClick={async () => {
                                    const email = signIn.email.trim();
                                    if (!email) return toast.error("Saisissez d’abord votre adresse e-mail.");
                                    setResetLoading(true);
                                    const { error } = await supabase.auth.resetPasswordForEmail(email, {
                                      redirectTo: `${window.location.origin}/definir-mot-de-passe`,
                                    });
                                    setResetLoading(false);
                                    if (error) return toast.error(`Impossible d’envoyer le lien : ${error.message}`);
                                    toast.success("Lien de récupération envoyé. Vérifiez votre boîte e-mail.");
                                  }}
                                >
                                  {resetLoading ? "Envoi…" : "Mot de passe oublié ?"}
                                </Button>
                                {unconfirmedEmail && (
                                  <div className="mt-2 rounded-md border border-amber-200 bg-amber-50 dark:bg-amber-950/30 p-3 text-sm">
                                    <p className="mb-2">Votre e-mail <span className="font-medium">{unconfirmedEmail}</span> n'est pas encore confirmé.</p>
                                    <div className="flex flex-wrap gap-2">
                                      <Button type="button" variant="outline" size="sm" onClick={handleResend} disabled={resending}>
                                        {resending ? "Envoi..." : "Renvoyer l'e-mail de confirmation"}
                                      </Button>
                                      <Button type="button" size="sm" onClick={handleRecheck} disabled={rechecking}>
                                        {rechecking ? "Vérification..." : "Vérifier à nouveau"}
                                      </Button>
                                    </div>
                                  </div>
                                )}
                              </form>
                            </TabsContent>
                            <TabsContent value="signup">
                              <SignupOfferGate offer={signupOffer} loading={signupOffersLoading}><form onSubmit={handleSignUp} className="space-y-3"><div aria-hidden="true" style={{ position: "absolute", left: "-10000px", width: 1, height: 1, overflow: "hidden" }}><label>Site web<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>
                                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Établissement</div>
                                <div><Label>Nom de l'établissement *</Label><Input required value={signUp.schoolName} onChange={(e) => setSignUp({ ...signUp, schoolName: e.target.value })} placeholder="Ex : École Les Palmiers" /></div>
                                <div><Label>Adresse</Label><Input value={signUp.schoolAddress} onChange={(e) => setSignUp({ ...signUp, schoolAddress: e.target.value })} placeholder="Ville, quartier" /></div>
                                <div><Label>Téléphone de l'établissement</Label><Input value={signUp.schoolPhone} onChange={(e) => setSignUp({ ...signUp, schoolPhone: e.target.value })} placeholder="+224..." /></div>
<GradingModeChoice value={signUp.maternelleGrading} onChange={(v) => setSignUp({ ...signUp, maternelleGrading: v })} />
                                <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground pt-2">Administrateur</div>
                                <div><Label>Nom complet *</Label><Input required value={signUp.fullName} onChange={(e) => setSignUp({ ...signUp, fullName: e.target.value })} /></div>
                                <div><Label>Téléphone</Label><Input value={signUp.phone} onChange={(e) => setSignUp({ ...signUp, phone: e.target.value })} placeholder="+224..." /></div>
                                <div><Label>Email *</Label><Input type="email" required value={signUp.email} onChange={(e) => setSignUp({ ...signUp, email: e.target.value })} /></div>
                                <div><Label>Mot de passe * (12 caractères min.)</Label><PasswordInput required minLength={12} value={signUp.password} onChange={(e) => setSignUp({ ...signUp, password: e.target.value })} /><PasswordStrength value={signUp.password} /></div>
                                <Button type="submit" className="w-full" disabled={loading}>
                                  {loading ? "Création en cours..." : "Créer mon établissement"}
                                </Button>
                              </form></SignupOfferGate>
                            </TabsContent>
                            <TabsContent value="family">
                              {familyMode === "signin" ? (
                                <form onSubmit={handleSignIn} className="space-y-3">
                                  <div><Label>Email</Label><Input type="email" required value={signIn.email} onChange={(e) => setSignIn({ ...signIn, email: e.target.value })} /></div>
                                  <div><Label>Mot de passe</Label><PasswordInput required value={signIn.password} onChange={(e) => setSignIn({ ...signIn, password: e.target.value })} /></div>
                                  <Button type="submit" className="w-full" disabled={loading}>{loading ? "Connexion..." : "Se connecter"}</Button>
                                  <Button type="button" variant="link" className="w-full text-xs" onClick={() => setFamilyMode("signup")}>Créer un nouveau compte avec un code d'accès</Button>
                                </form>
                              ) : (
                                <form onSubmit={handleFamilySignUp} className="space-y-3">
                                  <div>
                                    <Label>Code d'accès *</Label>
                                    <Input
                                      required
                                      className="font-mono tracking-wider uppercase"
                                      placeholder="XXXXX-XXXXX (ex: HZDVS-ZZ4WR)"
                                      value={familySignUp.code}
                                      onChange={(e) => setFamilySignUp({ ...familySignUp, code: e.target.value.toUpperCase() })}
                                    />
                                    <p className="text-xs text-muted-foreground mt-1">Fourni par votre directeur ou informaticien — un code par personne.</p>
                                  </div>

                                  <div className="rounded-md bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-900 p-3">
                                    <div className="flex gap-2 text-sm">
                                      <HelpCircle className="size-4 text-blue-600 dark:text-blue-400 flex-shrink-0 mt-0.5" />
                                      <div className="text-blue-900 dark:text-blue-200">
                                        <p className="font-medium mb-1">Vous avez oublié votre code ?</p>
                                        <p>Contactez le directeur ou l'informaticien de votre école pour obtenir un nouveau code d'accès.</p>
                                      </div>
                                    </div>
                                  </div>

                                  <div>
                                    <Label>Vous êtes *</Label>
                                    <RadioGroup
                                      className="flex gap-4 mt-1"
                                      value={familySignUp.asRole}
                                      onValueChange={(v) => setFamilySignUp({ ...familySignUp, asRole: v as "parent" | "eleve" })}
                                    >
                                      <div className="flex items-center gap-2">
                                        <RadioGroupItem value="parent" id="role-parent" />
                                        <Label htmlFor="role-parent" className="font-normal">Parent</Label>
                                      </div>
                                      <div className="flex items-center gap-2">
                                        <RadioGroupItem value="eleve" id="role-eleve" />
                                        <Label htmlFor="role-eleve" className="font-normal">Élève</Label>
                                      </div>
                                    </RadioGroup>
                                  </div>
                                  <div><Label>Nom complet *</Label><Input required value={familySignUp.fullName} onChange={(e) => setFamilySignUp({ ...familySignUp, fullName: e.target.value })} /></div>
                                  <div><Label>Téléphone</Label><Input value={familySignUp.phone} onChange={(e) => setFamilySignUp({ ...familySignUp, phone: e.target.value })} placeholder="+224..." /></div>
                                  <div><Label>Email *</Label><Input type="email" required value={familySignUp.email} onChange={(e) => setFamilySignUp({ ...familySignUp, email: e.target.value })} /></div>
                                  <div><Label>Mot de passe * (12 caractères min.)</Label><PasswordInput required minLength={12} value={familySignUp.password} onChange={(e) => setFamilySignUp({ ...familySignUp, password: e.target.value })} /><PasswordStrength value={familySignUp.password} /></div>

                                  <div className="rounded-md bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900 p-3 text-sm text-amber-900 dark:text-amber-200">
                                    <div className="flex gap-2">
                                      <AlertCircle className="size-4 flex-shrink-0 mt-0.5" />
                                      <div>
                                        <p className="font-medium">Montant à payer : <span className="font-bold">{feeText}</span></p>
                                        <p className="mt-1">Votre dossier sera accessible une fois ce montant validé par l'école.</p>
                                      </div>
                                    </div>
                                  </div>

                                  <Button type="submit" className="w-full" disabled={familyLoading}>
                                    {familyLoading ? "Création en cours..." : "Créer mon compte"}
                                  </Button>
                                  <Button type="button" variant="link" className="w-full text-xs" onClick={() => setFamilyMode("signin")}>Vous avez déjà un compte ?</Button>
                                </form>
                              )}
                            </TabsContent>
                          </Tabs>

            )}
            <div className="my-4 flex items-center gap-3">
              <div className="h-px bg-border flex-1" />
              <span className="text-xs text-muted-foreground">ou</span>
              <div className="h-px bg-border flex-1" />
            </div>
            <Button variant="outline" className="w-full" onClick={handleGoogle} disabled={loading}>Continuer avec Google</Button>
          </CardContent>
        </Card>
        <div className="auth-onDark">
        <p className="text-center text-xs mt-4">
          {authSpace === "etablissement" ? "En créant un compte établissement, vous devenez administrateur de votre établissement." : "Les comptes Parent / Tuteur et Élève sont rattachés à leur établissement via un code d'accès."}
        </p>
        <SupportContact className="mt-6" />
        </div>
      </div>
      </div>
    </div>
  );
}

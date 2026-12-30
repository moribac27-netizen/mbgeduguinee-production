import { createFileRoute, Link, redirect, useNavigate } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { resolveUserHome } from "@/lib/auth-redirect";
import { offlineHomePath, resolveEntry } from "@/lib/offline-entry";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ORANGE_MONEY } from "@/lib/orange-money";
import { COMPANY, companyAddress, companyMailto, companyMapUrl, companyTel, companyWhatsapp } from "@/lib/company";
import {
  ArrowRight,
  BarChart3,
  Baby,
  Bell,
  BookOpen,
  Building2,
  CalendarCheck,
  CalendarClock,
  Check,
  ChevronRight,
  ClipboardList,
  Clock,
  CreditCard,
  FileText,
  GraduationCap,
  Landmark,
  Layers,
  Library,
  LockKeyhole,
  Mail,
  MapPin,
  Menu,
  Phone,
  MessagesSquare,
  Receipt,
  School,
  ShieldCheck,
  Sparkles,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";

export const Route = createFileRoute("/")({
  // Sans réseau, ou application installée : un utilisateur déjà connecté arrive dans son espace, pas sur la page publique.
  beforeLoad: async () => {
    if (typeof window === "undefined") return;
    const standalone = window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;
    if (!standalone && navigator.onLine !== false) return;
    const entry = await resolveEntry(() => supabase.auth.getUser(), localStorage);
    if (entry.kind === "online" && standalone) throw redirect({ to: (await resolveUserHome()) as any });
    if (entry.kind === "offline") {
      const home = offlineHomePath(entry.user.id, localStorage);
      if (home) throw redirect({ to: home as any });
    }
  },
  head: () => ({
    meta: [
      { title: "MBGEduGuinée — Gestion scolaire numérique" },
      {
        name: "description",
        content:
          "MBGEduGuinée centralise la gestion des établissements, des élèves, des notes, des présences, des paiements et de la communication en Guinée.",
      },
    ],
  }),
  component: Landing,
});

const BLUE = "#0B57D0";
const DEEP = "#06306B";
const CYAN = "#06B6D4";


const NAV = [
  { href: "#presentation", label: "Présentation" },
  { href: "#fonctionnalites", label: "Fonctionnalités" },
  { href: "#modules", label: "Modules" },
  { href: "#pourquoi", label: "Pourquoi MBGEduGuinée ?" },
  { href: "#contact", label: "Contact" },
];

const SCHOOL_TYPES = [
  { icon: Baby, label: "Écoles maternelles" },
  { icon: School, label: "Écoles primaires" },
  { icon: BookOpen, label: "Collèges" },
  { icon: GraduationCap, label: "Lycées" },
  { icon: Building2, label: "Complexes scolaires" },
  { icon: Landmark, label: "Groupes scolaires" },
];

const PILLARS = [
  { icon: Layers, title: "Gestion centralisée", desc: "Toutes les activités de l'établissement réunies dans un seul environnement : élèves, notes, présences, finances et communication." },
  { icon: ShieldCheck, title: "Sécurité et confidentialité", desc: "Accès selon les rôles, contrôles côté serveur et séparation des données entre établissements." },
  { icon: MessagesSquare, title: "Collaboration simplifiée", desc: "Une meilleure coordination entre administration, enseignants, élèves et parents." },
];

const MODULES = [
  { icon: Users, title: "Inscriptions et élèves", desc: "Inscriptions, dossiers, photos, classes et import de vos listes existantes." },
  { icon: GraduationCap, title: "Enseignants", desc: "Fiches du personnel enseignant, affectations par classe et matière." },
  { icon: Layers, title: "Classes et niveaux", desc: "Organisation des classes, des niveaux et suivi des effectifs." },
  { icon: BookOpen, title: "Matières et coefficients", desc: "Définissez les matières et leurs coefficients pour des moyennes justes." },
  { icon: ClipboardList, title: "Notes et évaluations", desc: "Saisie par période, pondération par type d'évaluation et calcul automatique." },
  { icon: FileText, title: "Bulletins scolaires", desc: "Bulletins, classements et résultats prêts à imprimer en PDF." },
  { icon: TrendingUp, title: "Moyennes et performances", desc: "Analyse scolaire et résultats généraux pour suivre la progression." },
  { icon: CalendarCheck, title: "Absences et retards", desc: "Appel quotidien, retards et absences consignés par classe." },
  { icon: CalendarClock, title: "Emplois du temps", desc: "Planning par classe et par enseignant." },
  { icon: Wallet, title: "Paiements et frais scolaires", desc: "Scolarité, reçus, soldes et suivi des règlements des familles." },
  { icon: CreditCard, title: "Cotisations", desc: "Cotisation annuelle par élève et suivi des validations." },
  { icon: Receipt, title: "Comptabilité", desc: "Dépenses, soldes, rapports financiers et prévisions de trésorerie." },
  { icon: Users, title: "Espaces parents et élèves", desc: "Chaque famille suit la scolarité depuis son propre espace." },
  { icon: Bell, title: "Annonces et communication", desc: "Annonces, messagerie et notifications aux familles." },
  { icon: BookOpen, title: "Cours en ligne", desc: "Ressources de cours, devoirs et dépôt de travaux par les élèves." },
  { icon: Library, title: "Bibliothèque, cantine, transport", desc: "Les services de la vie scolaire suivis au même endroit." },
  { icon: BarChart3, title: "Tableaux de bord et statistiques", desc: "Indicateurs de pilotage, risques élèves et stocks de fournitures." },
];

const PROFILES = [
  { icon: LockKeyhole, title: "Administrateurs", desc: "Paramétrage de l'établissement, des périodes, des accès et des utilisateurs.", points: ["Gestion des comptes et rôles", "Paramètres de l'école", "Sauvegarde et journal d'activité"] },
  { icon: School, title: "Directeurs", desc: "Une vue d'ensemble pour piloter l'école et décider avec des indicateurs clairs.", points: ["Tableau de bord de direction", "Résultats et statistiques", "Suivi financier"] },
  { icon: GraduationCap, title: "Enseignants", desc: "Classes, notes, présences et cours réunis dans un même environnement.", points: ["Saisie des notes", "Appel et absences", "Cours et devoirs en ligne"] },
  { icon: Users, title: "Parents", desc: "Un suivi simple de la scolarité de leurs enfants, quand ils le souhaitent.", points: ["Notes et bulletins", "Paiements et reçus", "Annonces de l'école"] },
  { icon: GraduationCap, title: "Élèves", desc: "Un espace personnel pour retrouver résultats, cours et devoirs.", points: ["Résultats scolaires", "Cours en ligne", "Remise des devoirs"] },
];

const BENEFITS = [
  { icon: Clock, title: "Réduire les tâches administratives", desc: "Moins de saisies répétées et de papiers à classer." },
  { icon: Sparkles, title: "Gagner du temps au quotidien", desc: "Appel, notes, reçus et bulletins se font en quelques clics." },
  { icon: Layers, title: "Centraliser les informations", desc: "Une seule source de vérité pour tout l'établissement." },
  { icon: TrendingUp, title: "Faciliter le suivi des résultats", desc: "Moyennes pondérées, classements et analyses automatiques." },
  { icon: MessagesSquare, title: "Mieux communiquer avec les familles", desc: "Annonces, messagerie et espaces dédiés aux parents." },
  { icon: Wallet, title: "Suivre paiements et finances", desc: "Soldes, reçus, dépenses et prévisions en toute clarté." },
  { icon: BarChart3, title: "Décider grâce aux statistiques", desc: "Des indicateurs lisibles pour la direction." },
];

const STEPS = [
  { icon: UserPlus, title: "Créez votre établissement", desc: "Inscription et configuration de votre école ou centre de formation." },
  { icon: Users, title: "Ajoutez vos élèves", desc: "Import ou saisie manuelle des élèves et de leurs classes." },
  { icon: CreditCard, title: "Déclarez les cotisations", desc: "Cotisation de votre offre par élève et par année scolaire, individuellement ou en groupe." },
  { icon: ShieldCheck, title: "Suivez l'accès", desc: "20 cotisations VALIDATED activent le mode FULL de l'établissement." },
];

const FAQ = [
  { q: "Quel est le modèle financier ?", a: "Une cotisation annuelle par élève et par année scolaire, selon l'offre que vous choisissez lors de la création de votre établissement. Les offres disponibles et leurs conditions vous sont présentées à ce moment-là." },
  { q: "Comment fonctionne le seuil de 20 ?", a: "Le compteur global utilise uniquement les cotisations au statut VALIDATED. De 0 à 19, l'établissement reste en mode RESTRICTED ; à partir de 20, il passe en mode FULL." },
  { q: "Un élève est-il automatiquement débloqué à 20 cotisations ?", a: "Non. Le seuil global et le dossier individuel sont indépendants. Le dossier d'un élève reste verrouillé tant que sa propre cotisation n'est pas VALIDATED." },
  { q: "Comment payer avec Orange Money ?", a: `Le transfert se fait vers le ${ORANGE_MONEY.local}, bénéficiaire ${ORANGE_MONEY.holder}, via ${ORANGE_MONEY.ussd}. La référence déclarée est ensuite contrôlée ; elle ne constitue pas à elle seule une preuve automatique de paiement.` },
  { q: "Qui peut utiliser MBGEduGuinée ?", a: "La plateforme est conçue pour la Maternelle, les écoles primaires, collèges, lycées et centres de formation, avec des espaces adaptés aux différents rôles." },
  { q: "Les données des établissements sont-elles séparées ?", a: "L'application prévoit une séparation des données par établissement, des contrôles d'accès par rôle et des vérifications côté serveur pour les opérations sensibles." },
];

/** Apparition douce au défilement (désactivée si l'utilisateur préfère moins d'animations). */
function Reveal({ children, className = "", delay = 0 }: { children: ReactNode; className?: string; delay?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (typeof IntersectionObserver === "undefined" || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(true);
      return;
    }
    const io = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setShown(true);
        io.disconnect();
      }
    }, { threshold: 0.1 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return (
    <div
      ref={ref}
      style={{ transitionDelay: `${delay}ms` }}
      className={`transition-all duration-700 ease-out motion-reduce:transition-none ${shown ? "translate-y-0 opacity-100" : "translate-y-4 opacity-0"} ${className}`}
    >
      {children}
    </div>
  );
}

function SectionHead({ badge, title, desc, center = true }: { badge: string; title: ReactNode; desc?: string; center?: boolean }) {
  return (
    <div className={center ? "mx-auto max-w-2xl text-center" : "max-w-2xl"}>
      <Badge variant="outline" className="border-[#0B57D0]/20 bg-white text-[#0B57D0]">{badge}</Badge>
      <h2 className="mt-4 font-display text-3xl font-bold tracking-tight sm:text-4xl">{title}</h2>
      {desc && <p className="mt-4 leading-7 text-slate-600">{desc}</p>}
    </div>
  );
}

function LoginChoice({ onClose }: { onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-foreground/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="login-choice-title">
      <button className="absolute inset-0 cursor-default" aria-label="Fermer" onClick={onClose} />
      <div className="relative w-full max-w-lg rounded-2xl border border-[#0B1F3A]/10 bg-white p-6 shadow-2xl sm:p-7">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl bg-[#0B1F3A] text-white shadow-sm">
            <School className="size-6" />
          </div>
          <h2 id="login-choice-title" className="font-display text-2xl font-bold">Accéder à MBGEduGuinée</h2>
          <p className="mt-2 text-sm text-muted-foreground">Choisissez votre espace</p>
        </div>
        <div className="grid gap-3">
          <Link to="/auth?role=etablissement&mode=signin" onClick={onClose} className="group rounded-xl border p-4 transition hover:border-[#06B6D4]/60 hover:bg-[#EEF4FA]/80">
            <div className="flex items-center gap-4"><span className="flex size-11 items-center justify-center rounded-xl bg-[#06B6D4]/10 text-[#0B1F3A]"><School className="size-5" /></span><span className="min-w-0 flex-1"><strong className="block">Établissement</strong><span className="text-sm text-muted-foreground">Direction, enseignants et personnel</span></span><ChevronRight className="size-5 text-muted-foreground transition group-hover:translate-x-1" /></div>
          </Link>
          <Link to="/auth?role=parent&mode=signin" onClick={onClose} className="group rounded-xl border p-4 transition hover:border-[#06B6D4]/60 hover:bg-[#EEF4FA]/80">
            <div className="flex items-center gap-4"><span className="flex size-11 items-center justify-center rounded-xl bg-[#EAF7F5] text-[#0B1F3A]"><Users className="size-5" /></span><span className="min-w-0 flex-1"><strong className="block">Parent / Tuteur</strong><span className="text-sm text-muted-foreground">Suivre la scolarité de vos enfants</span></span><ChevronRight className="size-5 text-muted-foreground transition group-hover:translate-x-1" /></div>
          </Link>
          <Link to="/auth?role=eleve&mode=signin" onClick={onClose} className="group rounded-xl border p-4 transition hover:border-[#06B6D4]/60 hover:bg-[#EEF4FA]/80">
            <div className="flex items-center gap-4"><span className="flex size-11 items-center justify-center rounded-xl bg-[#EEF4FA] text-[#0B1F3A]"><GraduationCap className="size-5" /></span><span className="min-w-0 flex-1"><strong className="block">Élève</strong><span className="text-sm text-muted-foreground">Accéder à votre espace scolaire</span></span><ChevronRight className="size-5 text-muted-foreground transition group-hover:translate-x-1" /></div>
          </Link>
        </div>
        <div className="mt-6 border-t pt-5 text-center text-sm">
          <Link to="/auth" onClick={onClose} className="font-medium text-[#0B1F3A] hover:underline">Vous n'avez pas encore accès ? Demander un accès</Link>
        </div>
        <button onClick={onClose} className="absolute right-4 top-4 rounded-md p-2 text-muted-foreground hover:bg-[#EEF4FA]" aria-label="Fermer">×</button>
      </div>
    </div>
  );
}


function LegalDialog({ kind, onClose }: { kind: "mentions" | "confidentialite" | "cgu"; onClose: () => void }) {
  const mentions = kind === "mentions";
  const cgu = kind === "cgu";
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="legal-title">
      <button className="absolute inset-0 cursor-default" aria-label="Fermer" onClick={onClose} />
      <div className="relative max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border bg-white p-6 shadow-2xl sm:p-8">
        <button onClick={onClose} className="absolute right-4 top-4 rounded-md p-2 text-slate-500 hover:bg-slate-100" aria-label="Fermer"><X className="size-5" /></button>
        <h2 id="legal-title" className="font-display text-2xl font-bold">{mentions ? "Mentions légales" : cgu ? "Conditions générales d'utilisation" : "Politique de confidentialité"}</h2>
        <div className="mt-5 space-y-4 text-sm leading-7 text-slate-600">
          {cgu ? (
            <>
              <p><strong className="text-slate-900">1. Objet.</strong> Les présentes conditions encadrent l'utilisation de MBGEduGuinée, plateforme de gestion scolaire éditée par Makonon Business Group (Conakry, Guinée), par les établissements et leurs utilisateurs.</p>
              <p><strong className="text-slate-900">2. Comptes et accès.</strong> Chaque établissement dispose d'un espace distinct. L'administrateur de l'établissement crée et gère les accès de son personnel, de ses élèves et de leurs parents, et reste responsable de la confidentialité des identifiants. Chaque utilisateur s'engage à fournir des informations exactes et à ne pas partager son mot de passe.</p>
              <p><strong className="text-slate-900">3. Offres et paiement.</strong> L'établissement choisit une offre lors de la création de son espace ; les tarifs et conditions affichés à ce moment-là font foi. Les paiements sont effectués par les moyens indiqués dans l'application (notamment Orange Money) et le service est activé après vérification et validation du paiement par l'éditeur. Le non-paiement à l'échéance, après la période de tolérance indiquée dans l'application, peut entraîner la suspension de l'accès, sans suppression des données.</p>
              <p><strong className="text-slate-900">4. Données.</strong> Les informations saisies (élèves, notes, paiements, etc.) sont placées sous la responsabilité de l'établissement, qui garantit disposer des autorisations nécessaires pour les traiter, notamment à l'égard des parents. Leur traitement est décrit dans la politique de confidentialité.</p>
              <p><strong className="text-slate-900">5. Utilisation conforme.</strong> Il est interdit d'utiliser la plateforme pour des contenus illicites, de tenter d'accéder aux données d'un autre établissement, de perturber le service ou de contourner ses protections.</p>
              <p><strong className="text-slate-900">6. Disponibilité.</strong> L'éditeur met en oeuvre les moyens raisonnables pour assurer un service continu et des sauvegardes régulières, sans garantir l'absence totale d'interruption (maintenance, coupure de réseau ou d'électricité).</p>
              <p><strong className="text-slate-900">7. Propriété.</strong> La plateforme, son nom et ses contenus restent la propriété de leur éditeur. L'établissement conserve la propriété de ses propres données.</p>
              <p><strong className="text-slate-900">8. Résiliation.</strong> L'établissement peut cesser d'utiliser le service à tout moment. L'éditeur peut suspendre un compte en cas de manquement grave à ces conditions.</p>
              <p><strong className="text-slate-900">9. Droit applicable et contact.</strong> Ces conditions sont régies par le droit guinéen. Pour toute question : {COMPANY.email}.</p>
            </>
          ) : mentions ? (
            <>
              <p><strong className="text-slate-900">Éditeur.</strong> MBGEduGuinée est une plateforme de gestion scolaire éditée par Makonon Business Group, Conakry, Guinée.</p>
              <p><strong className="text-slate-900">Hébergement.</strong> L'application est servie via Vercel et ses données sont hébergées sur l'infrastructure Supabase.</p>
              <p><strong className="text-slate-900">Propriété.</strong> Le nom, le logo et l'ensemble des contenus de la plateforme sont la propriété de leur éditeur. Toute reproduction non autorisée est interdite.</p>
              <p><strong className="text-slate-900">Responsabilité.</strong> Les informations d'un établissement (élèves, notes, paiements) sont saisies et gérées sous la responsabilité de cet établissement.</p>
            </>
          ) : (
            <>
              <p><strong className="text-slate-900">Données traitées.</strong> La plateforme traite les informations nécessaires à la gestion scolaire : comptes utilisateurs, dossiers d'élèves, notes, présences, paiements et messages.</p>
              <p><strong className="text-slate-900">Séparation.</strong> Les données de chaque établissement sont séparées et accessibles uniquement aux utilisateurs autorisés, selon leur rôle.</p>
              <p><strong className="text-slate-900">Utilisation.</strong> Les données ne servent qu'au fonctionnement du service pour l'établissement concerné. Elles ne sont pas revendues.</p>
              <p><strong className="text-slate-900">Vos droits.</strong> Pour consulter, corriger ou faire supprimer des informations vous concernant, adressez-vous à la direction de votre établissement ou à l'éditeur de la plateforme.</p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function DashboardPreview() {
  const bars = [38, 56, 44, 72, 52, 84, 66];
  const days = ["L", "M", "M", "J", "V", "S", "D"];
  const stats = [
    { icon: Users, label: "Élèves", value: "1 248" },
    { icon: GraduationCap, label: "Enseignants", value: "64" },
    { icon: Layers, label: "Classes", value: "32" },
    { icon: CalendarCheck, label: "Présences", value: "94 %" },
  ];
  return (
    <div className="relative mx-auto w-full max-w-2xl">
      <div className="absolute -inset-6 -z-10 rounded-[2.5rem] bg-gradient-to-br from-[#0B57D0]/20 to-[#06B6D4]/20 blur-3xl" />
      <div className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-[0_30px_80px_-30px_rgba(11,87,208,0.45)]">
        <div className="flex items-center justify-between border-b bg-slate-50 px-4 py-3">
          <div className="flex items-center gap-1.5"><span className="size-2.5 rounded-full bg-red-400" /><span className="size-2.5 rounded-full bg-amber-400" /><span className="size-2.5 rounded-full bg-emerald-400" /></div>
          <span className="text-xs font-medium text-slate-500">Aperçu de démonstration</span>
        </div>
        <div className="p-4 sm:p-6">
          <div className="grid grid-cols-2 gap-3">
            {stats.map(({ icon: Icon, label, value }) => (
              <div key={label} className="rounded-2xl border border-slate-200 p-4">
                <Icon className="size-5 text-[#0B57D0]" />
                <div className="mt-3 font-display text-2xl font-bold">{value}</div>
                <div className="text-sm text-slate-500">{label}</div>
              </div>
            ))}
          </div>
          <div className="mt-3 grid gap-3 sm:grid-cols-3">
            <div className="rounded-2xl border border-slate-200 p-4 sm:col-span-2">
              <div className="flex items-center justify-between"><span className="font-semibold">Résultats de la semaine</span><span className="text-xs text-slate-500">Moyenne générale</span></div>
              <div className="mt-4 flex h-24 items-end gap-2">
                {bars.map((h, i) => (
                  <div key={i} className="flex flex-1 flex-col items-center gap-1">
                    <div className="w-full rounded-t-md bg-gradient-to-t from-[#0B57D0] to-[#06B6D4]" style={{ height: `${h}%`, opacity: 0.55 + i * 0.07 }} />
                    <span className="text-[10px] text-slate-400">{days[i]}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-2xl bg-gradient-to-br from-[#0B57D0] to-[#06306B] p-4 text-white">
              <Wallet className="size-5 opacity-90" />
              <div className="mt-3 text-xs opacity-80">Situation financière</div>
              <div className="mt-1 font-display text-lg font-bold">Soldes à jour</div>
              <div className="mt-3 h-1.5 rounded-full bg-white/25"><div className="h-full w-3/4 rounded-full bg-[#06B6D4]" /></div>
            </div>
          </div>
          <div className="mt-3 rounded-2xl border border-slate-200 p-4">
            <div className="text-sm font-semibold">Activité récente</div>
            <div className="mt-3 space-y-2.5 text-sm text-slate-600">
              {["Notes de composition saisies — 6e A", "Reçu de scolarité émis", "Annonce envoyée aux parents"].map((t) => (
                <div key={t} className="flex items-center gap-3"><span className="size-2 rounded-full bg-[#06B6D4]" />{t}</div>
              ))}
            </div>
          </div>
        </div>
      </div>
      <p className="mt-3 text-center text-xs text-slate-500">Illustration — chiffres de démonstration, non issus de données réelles.</p>
    </div>
  );
}

function Landing() {
  const navigate = useNavigate();
  const [loginOpen, setLoginOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [legal, setLegal] = useState<null | "mentions" | "confidentialite" | "cgu">(null);
  // « Se connecter » ouvre directement la page de connexion (le choix de l'espace s'y fait par les onglets Établissement / Parent / Élève).
  const openLogin = () => { setMenuOpen(false); void navigate({ to: "/auth", search: { role: "etablissement", mode: "signin" } as never }); };

  return (
    <div className="min-h-screen overflow-x-clip bg-[#F5F9FF] text-[#0B1F3A]">
      <header className="sticky top-0 z-50 border-b border-slate-200/70 bg-white/90 shadow-sm backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 lg:px-8">
          <Link to="/" className="flex shrink-0 items-center gap-3">
            <div className="flex size-10 items-center justify-center rounded-xl text-white shadow-sm" style={{ background: `linear-gradient(135deg, ${BLUE}, ${DEEP})` }}><School className="size-5" /></div>
            <div className="font-display text-lg font-bold leading-none">MBG<span style={{ color: BLUE }}>EduGuinée</span></div>
          </Link>
          <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 xl:flex">
            {NAV.map((n) => <a key={n.href} href={n.href} className="transition hover:text-[#0B57D0]">{n.label}</a>)}
          </nav>
          <div className="flex items-center gap-2">
            <Button variant="ghost" className="hidden text-slate-700 hover:bg-blue-50 hover:text-[#0B57D0] sm:inline-flex" onClick={openLogin}>Se connecter</Button>
            <Button asChild className="hidden bg-[#0B57D0] text-white shadow-md shadow-blue-600/20 hover:bg-[#0A4BB5] sm:inline-flex"><Link to="/creer-etablissement">Créer mon établissement <ArrowRight className="ml-2 size-4" /></Link></Button>
            <button className="rounded-lg p-2 text-slate-700 hover:bg-slate-100 xl:hidden" aria-label={menuOpen ? "Fermer le menu" : "Ouvrir le menu"} aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
              {menuOpen ? <X className="size-6" /> : <Menu className="size-6" />}
            </button>
          </div>
        </div>
        {menuOpen && (
          <div className="border-t bg-white px-4 pb-5 pt-3 xl:hidden">
            <nav className="grid gap-1">
              {NAV.map((n) => <a key={n.href} href={n.href} onClick={() => setMenuOpen(false)} className="rounded-lg px-3 py-3 text-base font-medium text-slate-700 hover:bg-blue-50">{n.label}</a>)}
            </nav>
            <div className="mt-4 grid gap-2">
              <Button variant="outline" size="lg" onClick={openLogin}>Se connecter</Button>
              <Button asChild size="lg" className="bg-[#0B57D0] text-white hover:bg-[#0A4BB5]"><Link to="/creer-etablissement" onClick={() => setMenuOpen(false)}>Créer mon établissement</Link></Button>
            </div>
          </div>
        )}
      </header>

      <main>
        {/* A/B. Hero */}
        <section className="relative overflow-hidden" id="presentation-top">
          <div className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px] bg-[radial-gradient(60%_60%_at_80%_0%,rgba(6,182,212,0.14),transparent),radial-gradient(50%_50%_at_10%_10%,rgba(11,87,208,0.10),transparent)]" />
          <div className="mx-auto grid max-w-7xl items-center gap-12 px-4 py-14 sm:py-20 lg:grid-cols-[0.95fr_1.05fr] lg:px-8 lg:py-24">
            <div>
              <div className="inline-flex max-w-full items-center gap-2 rounded-full border border-[#0B57D0]/25 bg-blue-50 px-3 py-1.5 text-xs font-medium text-[#0B57D0] sm:text-sm"><ShieldCheck className="size-4 shrink-0" /><span>Solution scolaire intelligente • Multi-établissements • Sécurisée</span></div>
              <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">La gestion scolaire entre dans une <span className="bg-gradient-to-r from-[#0B57D0] to-[#06B6D4] bg-clip-text text-transparent">nouvelle ère</span></h1>
              <p className="mt-6 max-w-xl text-base leading-8 text-slate-600 sm:text-lg">MBGEduGuinée centralise et simplifie la gestion de votre établissement scolaire. Des inscriptions aux résultats académiques, en passant par les paiements, les présences et la communication avec les parents, pilotez toute votre école depuis une plateforme unique.</p>
              <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                <Button size="lg" asChild className="bg-[#0B57D0] text-white shadow-lg shadow-blue-600/25 hover:bg-[#0A4BB5]"><Link to="/creer-etablissement">Démarrer maintenant <ArrowRight className="ml-2 size-4" /></Link></Button>
                <Button size="lg" variant="outline" asChild className="border-slate-300 bg-white"><a href="#fonctionnalites">Découvrir les fonctionnalités</a></Button>
              </div>
              <div className="mt-10 grid max-w-md grid-cols-3 gap-4 border-t border-slate-200 pt-6">
                <div><div className="font-display text-2xl font-bold text-[#0B57D0]">17+</div><div className="text-xs text-slate-500">Modules intégrés</div></div>
                <div><div className="font-display text-2xl font-bold text-[#0B57D0]">5</div><div className="text-xs text-slate-500">Profils d'utilisateurs</div></div>
                <div><div className="font-display text-2xl font-bold text-[#0B57D0]">RLS</div><div className="text-xs text-slate-500">Séparation des données</div></div>
              </div>
            </div>
            <Reveal><DashboardPreview /></Reveal>
          </div>
        </section>

        {/* C. Types d'établissements */}
        <section className="border-y border-slate-200 bg-white">
          <div className="mx-auto max-w-7xl px-4 py-10 lg:px-8">
            <p className="text-center text-xs font-semibold uppercase tracking-widest text-slate-500">Conçu pour tous les établissements scolaires</p>
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
              {SCHOOL_TYPES.map(({ icon: Icon, label }) => (
                <div key={label} className="flex flex-col items-center gap-2 rounded-2xl border border-slate-100 bg-[#F5F9FF] p-4 text-center transition hover:-translate-y-0.5 hover:border-[#0B57D0]/30 hover:shadow-md">
                  <span className="flex size-11 items-center justify-center rounded-xl bg-blue-100 text-[#0B57D0]"><Icon className="size-5" /></span>
                  <span className="text-sm font-semibold">{label}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* D. Plateforme */}
        <section className="mx-auto max-w-7xl scroll-mt-20 px-4 py-20 lg:px-8" id="presentation">
          <Reveal><SectionHead badge="Présentation" title="Une plateforme pensée pour votre établissement" desc="Un seul outil, pensé pour les réalités des écoles en Guinée, pour remplacer les registres dispersés." /></Reveal>
          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {PILLARS.map(({ icon: Icon, title, desc }, i) => (
              <Reveal key={title} delay={i * 90}>
                <Card className="h-full border-slate-200 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:border-[#0B57D0]/30 hover:shadow-xl">
                  <CardContent className="p-7">
                    <span className="flex size-12 items-center justify-center rounded-2xl bg-blue-100 text-[#0B57D0]"><Icon className="size-6" /></span>
                    <h3 className="mt-5 font-display text-xl font-bold">{title}</h3>
                    <p className="mt-2 leading-7 text-slate-600">{desc}</p>
                  </CardContent>
                </Card>
              </Reveal>
            ))}
          </div>
        </section>

        {/* E. Modules */}
        <section className="scroll-mt-20 border-y border-slate-200 bg-white" id="modules">
          <div className="mx-auto max-w-7xl px-4 py-20 lg:px-8">
            <Reveal><SectionHead badge="Modules" title="Tous les modules essentiels" desc="Une plateforme complète pour digitaliser vos activités pédagogiques, administratives et financières." /></Reveal>
            <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {MODULES.map(({ icon: Icon, title, desc }, i) => (
                <Reveal key={title} delay={(i % 3) * 70}>
                  <div className="group h-full rounded-2xl border border-slate-200 bg-white p-5 transition duration-300 hover:-translate-y-1 hover:border-[#0B57D0]/35 hover:shadow-lg">
                    <div className="flex items-start gap-4">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-blue-100 text-[#0B57D0] transition group-hover:bg-[#0B57D0] group-hover:text-white"><Icon className="size-5" /></span>
                      <div><h3 className="font-display font-bold">{title}</h3><p className="mt-1 text-sm leading-6 text-slate-600">{desc}</p></div>
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>

        {/* F. Profils */}
        <section className="mx-auto max-w-7xl scroll-mt-20 px-4 py-20 lg:px-8" id="fonctionnalites">
          <Reveal><SectionHead badge="Fonctionnalités" title="Une solution adaptée à chaque utilisateur" desc="Chaque profil dispose d'un espace pensé pour ses responsabilités, avec des accès contrôlés par rôle." /></Reveal>
          <div className="mt-12 grid gap-5 md:grid-cols-2 lg:grid-cols-6">
            {PROFILES.map(({ icon: Icon, title, desc, points }, i) => (
              <Reveal key={title} delay={i * 70} className={i < 3 ? "lg:col-span-2" : "lg:col-span-3"}>
                <Card className="h-full overflow-hidden border-slate-200 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:shadow-xl">
                  <div className="h-1.5 bg-gradient-to-r from-[#0B57D0] to-[#06B6D4]" />
                  <CardContent className="p-6">
                    <div className="flex items-center gap-3"><span className="flex size-11 items-center justify-center rounded-xl bg-blue-100 text-[#0B57D0]"><Icon className="size-5" /></span><h3 className="font-display text-lg font-bold">{title}</h3></div>
                    <p className="mt-3 text-sm leading-6 text-slate-600">{desc}</p>
                    <ul className="mt-4 space-y-2 text-sm">{points.map((p) => <li key={p} className="flex gap-2.5"><Check className="mt-0.5 size-4 shrink-0 text-[#06B6D4]" />{p}</li>)}</ul>
                  </CardContent>
                </Card>
              </Reveal>
            ))}
          </div>
        </section>

        {/* G. Avantages */}
        <section className="scroll-mt-20 bg-gradient-to-b from-white to-[#EAF2FF]" id="pourquoi">
          <div className="mx-auto max-w-7xl px-4 py-20 lg:px-8">
            <div className="grid gap-12 lg:grid-cols-[0.8fr_1.2fr] lg:items-start">
              <Reveal>
                <SectionHead center={false} badge="Pourquoi MBGEduGuinée ?" title="Des bénéfices concrets, dès les premières semaines" desc="Moins de dispersion, plus de visibilité : la plateforme transforme le quotidien de la direction, du personnel et des familles." />
                <Button size="lg" asChild className="mt-8 bg-[#0B57D0] text-white hover:bg-[#0A4BB5]"><Link to="/creer-etablissement">Créer mon établissement <ArrowRight className="ml-2 size-4" /></Link></Button>
              </Reveal>
              <div className="grid gap-4 sm:grid-cols-2">
                {BENEFITS.map(({ icon: Icon, title, desc }, i) => (
                  <Reveal key={title} delay={(i % 2) * 80}>
                    <div className="h-full rounded-2xl border border-slate-200 bg-white p-5 transition hover:shadow-lg">
                      <span className="flex size-10 items-center justify-center rounded-xl bg-blue-100 text-[#0B57D0]"><Icon className="size-5" /></span>
                      <h3 className="mt-4 font-display font-bold">{title}</h3>
                      <p className="mt-1 text-sm leading-6 text-slate-600">{desc}</p>
                    </div>
                  </Reveal>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section className="border-y bg-[#EEF4FA]" id="comment-ca-marche"><div className="mx-auto max-w-7xl px-4 py-20 lg:px-8"><div className="max-w-2xl"><Badge variant="secondary" className="border-[#06B6D4]/20 bg-[#EAF7F5] text-[#0B1F3A]">Simple à comprendre</Badge><h2 className="mt-4 font-display text-3xl font-bold sm:text-4xl">Comment ça fonctionne</h2><p className="mt-3 text-muted-foreground">Un parcours clair pour démarrer et suivre le fonctionnement de votre établissement.</p></div><div className="mt-10 grid gap-5 md:grid-cols-2 lg:grid-cols-4">{STEPS.map((s,i)=>{const Icon=s.icon;return <Card key={s.title} className="border-[#0B1F3A]/10 bg-white shadow-sm"><CardContent className="p-6"><div className="mb-5 flex items-center justify-between"><div className="flex size-10 items-center justify-center rounded-full bg-[#0B1F3A] text-sm font-bold text-white">{i+1}</div><Icon className="size-5 text-[#0B1F3A]" /></div><div className="font-display font-bold">{s.title}</div><p className="mt-2 text-sm leading-6 text-muted-foreground">{s.desc}</p></CardContent></Card>})}</div></div></section>

        <section className="border-y bg-[#EEF4FA]"><div className="mx-auto max-w-5xl px-4 py-16 text-center lg:px-8"><Badge variant="secondary" className="border-[#06B6D4]/20 bg-[#EAF7F5] text-[#0B1F3A]">Orange Money</Badge><h2 className="mt-4 font-display text-3xl font-bold">Un parcours de paiement simple à déclarer</h2><p className="mx-auto mt-3 max-w-2xl text-muted-foreground">Effectuez le transfert puis déclarez la référence dans la plateforme pour permettre son contrôle.</p><div className="mx-auto mt-8 grid max-w-3xl gap-4 text-left sm:grid-cols-3"><div className="rounded-2xl border border-[#0B1F3A]/10 bg-white p-5"><div className="text-xs text-muted-foreground">Numéro</div><div className="mt-1 font-display text-xl font-bold">{ORANGE_MONEY.local}</div></div><div className="rounded-2xl border border-[#0B1F3A]/10 bg-white p-5"><div className="text-xs text-muted-foreground">Bénéficiaire</div><div className="mt-1 font-display text-xl font-bold">{ORANGE_MONEY.holder}</div></div><div className="rounded-2xl border border-[#0B1F3A]/10 bg-white p-5"><div className="text-xs text-muted-foreground">Code</div><div className="mt-1 font-display text-xl font-bold">{ORANGE_MONEY.ussd}</div></div></div><p className="mx-auto mt-5 max-w-2xl text-xs text-muted-foreground">La référence déclarée est une déclaration tant qu'elle n'a pas été vérifiée. Aucun montant ou statut ne doit être considéré comme validé sur la seule saisie côté utilisateur.</p></div></section>

        {/* H. Appel à l'action */}
        <section className="scroll-mt-20 px-4 py-20 lg:px-8" id="contact">
          <Reveal>
            <div className="relative mx-auto max-w-5xl overflow-hidden rounded-[2rem] px-6 py-16 text-center text-white shadow-2xl shadow-blue-900/20 sm:px-12" style={{ background: `linear-gradient(135deg, ${DEEP} 0%, ${BLUE} 60%, #0891B2 100%)` }}>
              <div className="pointer-events-none absolute -right-20 -top-20 size-72 rounded-full bg-white/10 blur-3xl" />
              <h2 className="relative font-display text-3xl font-bold tracking-tight sm:text-4xl">Prêt à moderniser la gestion de votre établissement ?</h2>
              <p className="relative mx-auto mt-4 max-w-2xl text-white/85">Rejoignez une nouvelle génération d'établissements scolaires qui simplifient leur gestion grâce au numérique. Vous choisissez votre offre lors de la création de votre établissement.</p>
              <div className="relative mt-8 flex flex-col justify-center gap-3 sm:flex-row">
                <Button size="lg" asChild className="bg-white text-[#06306B] hover:bg-blue-50"><Link to="/creer-etablissement">Créer mon établissement <ArrowRight className="ml-2 size-4" /></Link></Button>
                <Button size="lg" variant="outline" asChild className="border-white/40 bg-transparent text-white hover:bg-white/10 hover:text-white"><a href={companyWhatsapp()} target="_blank" rel="noopener noreferrer">Nous contacter</a></Button>
              </div>
              <div className="relative mx-auto mt-8 grid max-w-3xl gap-3 text-left sm:grid-cols-3">
                <a href={companyMailto()} className="rounded-2xl bg-white/10 p-4 transition hover:bg-white/20"><Mail className="size-5" /><div className="mt-2 text-xs text-white/70">E-mail</div><div className="break-all text-sm font-semibold">{COMPANY.email}</div></a>
                <a href={companyTel()} className="rounded-2xl bg-white/10 p-4 transition hover:bg-white/20"><Phone className="size-5" /><div className="mt-2 text-xs text-white/70">Téléphone / WhatsApp</div><div className="text-sm font-semibold">{COMPANY.phoneDisplay}</div></a>
                <a href={companyMapUrl()} target="_blank" rel="noopener noreferrer" className="rounded-2xl bg-white/10 p-4 transition hover:bg-white/20"><MapPin className="size-5" /><div className="mt-2 text-xs text-white/70">Adresse (voir sur la carte)</div><div className="text-sm font-semibold">{companyAddress()}</div></a>
              </div>
              <p className="relative mt-5 text-sm text-white/75">Vous avez déjà un compte ? <button onClick={openLogin} className="font-semibold underline underline-offset-4">Se connecter</button></p>
            </div>
          </Reveal>
        </section>

        <section className="mx-auto max-w-4xl px-4 py-20 lg:px-8" id="faq"><div className="mb-10 text-center"><Badge variant="outline" className="border-[#0B1F3A]/15 bg-white text-[#0B1F3A]">FAQ</Badge><h2 className="mt-4 font-display text-3xl font-bold sm:text-4xl">Questions fréquentes</h2></div><Accordion type="single" collapsible>{FAQ.map((f,i)=><AccordionItem key={f.q} value={`faq-${i}`}><AccordionTrigger className="text-left">{f.q}</AccordionTrigger><AccordionContent className="leading-7 text-muted-foreground">{f.a}</AccordionContent></AccordionItem>)}</Accordion></section>
      </main>

      {/* I. Pied de page */}
      <footer className="border-t border-slate-200 bg-white">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_1fr] lg:px-8">
          <div>
            <Link to="/" className="flex items-center gap-3"><div className="flex size-10 items-center justify-center rounded-xl text-white" style={{ background: `linear-gradient(135deg, ${BLUE}, ${DEEP})` }}><School className="size-5" /></div><span className="font-display text-lg font-bold">MBG<span style={{ color: BLUE }}>EduGuinée</span></span></Link>
            <p className="mt-4 max-w-sm text-sm leading-6 text-slate-600">La plateforme de gestion scolaire pensée pour les établissements en Guinée : élèves, notes, paiements, présences et communication.</p>
          </div>
          <div><div className="font-semibold">Navigation</div><div className="mt-4 space-y-2 text-sm text-slate-600">{NAV.map((n) => <a key={n.href} href={n.href} className="block hover:text-[#0B57D0]">{n.label}</a>)}<a href="#faq" className="block hover:text-[#0B57D0]">FAQ</a></div></div>
          <div><div className="font-semibold">Accès</div><div className="mt-4 space-y-2 text-sm text-slate-600"><button onClick={openLogin} className="block hover:text-[#0B57D0]">Se connecter</button><Link to="/creer-etablissement" className="block hover:text-[#0B57D0]">Créer un établissement</Link><Link to="/auth" className="block hover:text-[#0B57D0]">Demander un accès</Link></div></div>
          <div><div className="font-semibold">Informations</div><div className="mt-4 space-y-2 text-sm text-slate-600"><button onClick={() => setLegal("mentions")} className="block hover:text-[#0B57D0]">Mentions légales</button><button onClick={() => setLegal("confidentialite")} className="block hover:text-[#0B57D0]">Politique de confidentialité</button><button onClick={() => setLegal("cgu")} className="block hover:text-[#0B57D0]">Conditions générales d'utilisation</button><a href={companyMailto()} className="block break-all hover:text-[#0B57D0]">{COMPANY.email}</a><a href={companyTel()} className="block hover:text-[#0B57D0]">{COMPANY.phoneDisplay}</a><a href={companyMapUrl()} target="_blank" rel="noopener noreferrer" className="block hover:text-[#0B57D0]">{companyAddress()}</a></div></div>
        </div>
        <div className="border-t border-slate-200"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-slate-500 lg:px-8"><span>© {new Date().getFullYear()} MBGEduGuinée. Tous droits réservés.</span><span>Gestion scolaire numérique</span></div></div>
      </footer>
      {loginOpen && <LoginChoice onClose={() => setLoginOpen(false)} />}
      {legal && <LegalDialog kind={legal} onClose={() => setLegal(null)} />}
    </div>
  );
}

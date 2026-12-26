/**
 * Catalogue des fonctionnalités présentées avant la création du compte.
 * Deux familles :
 *  - « incluses dans toutes les offres » : le catalogue ci-dessous (textes simples, sans jargon) ;
 *  - « selon l'offre » : calculées en direct à partir des offres Supabase (modules, connexions, paiements),
 *    donc toujours conformes à ce que le Super Admin a réglé.
 */
import { offerFeatures, type PublicOffer } from "@/lib/public-offers";

export type FeatureCategoryId = "notes" | "maternelle" | "rentree" | "gestion" | "securite";

export interface CatalogFeature { title: string; text: string; isNew?: boolean }
export interface FeatureCategory { id: FeatureCategoryId; label: string; icon: "book" | "baby" | "calendar" | "wallet" | "shield"; features: CatalogFeature[] }

export const FEATURE_CATALOG: FeatureCategory[] = [
  {
    id: "notes", label: "Notes et bulletins", icon: "book",
    features: [
      { title: "Bulletins automatiques", text: "Moyennes, rangs et appréciations calculés par le logiciel pour chaque période (trimestre, semestre…).", },
      { title: "Matières par niveau", text: "Chaque matière est réservée aux niveaux concernés (Primaire, Collège, Lycée) : plus de matière en trop sur les bulletins.", isNew: true },
      { title: "Coefficient propre à chaque niveau", text: "Une même matière peut avoir un coefficient différent au Collège et au Lycée.", isNew: true },
      { title: "Barème automatique", text: "Notes sur 10 en Maternelle et Primaire, sur 20 au Collège et au Lycée, sans réglage à faire.", isNew: true },
      { title: "Décision d'admission et mentions", text: "Le logiciel propose « Admis(e) » ou « Redouble » pour chaque élève à partir de sa moyenne annuelle, avec des seuils réglables par l'école.", isNew: true },
      { title: "Résultats généraux et classements", text: "Liste de la classe, classement par niveau, impression et export." },
    ],
  },
  {
    id: "maternelle", label: "Maternelle", icon: "baby",
    features: [
      { title: "Notation au choix de l'école", text: "Dès la création, choisissez : notes sur 10, appréciations par compétences, ou les deux.", isNew: true },
      { title: "Bulletin mixte", text: "Notes sur 10, moyenne et appréciations réunies sur un seul bulletin de Maternelle.", isNew: true },
      { title: "Périodes de l'école", text: "Le module Maternelle suit les trimestres ou semestres réglés par votre école.", isNew: true },
    ],
  },
  {
    id: "rentree", label: "Rentrée et suivi des années", icon: "calendar",
    features: [
      { title: "Année scolaire automatique", text: "L'année change toute seule le 1er septembre : notes, bulletins et paiements repartent sur la nouvelle année.", isNew: true },
      { title: "Passage de rentrée en un clic", text: "Le logiciel prépare le passage de chaque élève en classe supérieure ; la direction vérifie et valide d'un clic. Rien ne bouge sans validation.", isNew: true },
      { title: "Examens nationaux", text: "Pour le CM2, la 10ème et la Terminale : un élève ajourné redouble, un élève admis passe ou quitte l'école.", isNew: true },
      { title: "Élèves sortants", text: "Les élèves qui quittent l'école gardent leur historique (notes, bulletins) et libèrent une place dans votre forfait.", isNew: true },
      { title: "Enseignants reconduits", text: "Les affectations des enseignants sont reconduites d'une année à l'autre, sans tout ressaisir.", isNew: true },
    ],
  },
  {
    id: "gestion", label: "Gestion de l'école", icon: "wallet",
    features: [
      { title: "Élèves, classes et enseignants", text: "Inscriptions, matricules, classes, affectations des enseignants et emploi du temps." },
      { title: "Présences et notifications", text: "Suivi des absences, annonces et messages aux familles." },
      { title: "Paiements et reçus", text: "Cotisations par Orange Money, reçus vérifiables, comptabilité et salaires." },
      { title: "Rappels par SMS", text: "Rappels de paiement envoyés aux familles avec un lien pour payer." },
    ],
  },
  {
    id: "securite", label: "Sécurité et fiabilité", icon: "shield",
    features: [
      { title: "Données séparées par école", text: "Chaque établissement ne voit que ses propres données." },
      { title: "Fonctionne même sans connexion", text: "La saisie continue hors ligne et se synchronise dès le retour d'Internet.", isNew: true },
      { title: "Journal d'activité", text: "Les changements importants (réglages, suppression de notes) sont enregistrés : qui, quand, quoi.", isNew: true },
      { title: "Suppression réservée à la direction", text: "Seule la direction peut supprimer une note, et jamais une note déjà validée.", isNew: true },
    ],
  },
];

export interface ComparisonRow { label: string; included: boolean[] }

/** Lignes « selon l'offre » : une ligne par option, une case par offre, lues en direct dans les offres. */
export function comparisonRows(offers: PublicOffer[]): ComparisonRow[] {
  if (!offers.length) return [];
  const perOffer = offers.map((o) => offerFeatures(o));
  const labels: string[] = [];
  for (const list of perOffer) for (const f of list) if (!labels.includes(f.label)) labels.push(f.label);
  return labels.map((label) => ({ label, included: perOffer.map((list) => list.find((f) => f.label === label)?.included ?? false) }));
}

export const countFeatures = () => FEATURE_CATALOG.reduce((n, c) => n + c.features.length, 0);

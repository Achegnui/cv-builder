import type { RegionProfile, RegionProfileId, SectionKey } from "@/lib/regions/types";
import type { Locale } from "./types";

const MONTHS_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
];

const MONTHS_FR = [
  "janv.",
  "févr.",
  "mars",
  "avr.",
  "mai",
  "juin",
  "juil.",
  "août",
  "sept.",
  "oct.",
  "nov.",
  "déc.",
];

export const DEFAULT_SECTION_LABELS_EN: Record<SectionKey, string> = {
  summary: "Summary",
  experience: "Experience",
  education: "Education",
  skills: "Skills",
  projects: "Projects",
  certifications: "Certifications",
  awards: "Honors & Awards",
  languages: "Languages",
  publications: "Publications",
  grants: "Grants & Funding",
  teaching: "Teaching Experience",
  conferences: "Conferences & Talks",
};

export const DEFAULT_SECTION_LABELS_FR: Record<SectionKey, string> = {
  summary: "Profil professionnel",
  experience: "Expérience professionnelle",
  education: "Formation",
  skills: "Compétences",
  projects: "Projets",
  certifications: "Certifications",
  awards: "Distinctions et prix",
  languages: "Langues",
  publications: "Publications",
  grants: "Bourses et financements",
  teaching: "Expérience d'enseignement",
  conferences: "Conférences et communications",
};

const PROFILE_FR_LABEL_OVERRIDES: Partial<Record<RegionProfileId, Partial<Record<SectionKey, string>>>> = {
  uk: {
    summary: "Profil personnel",
    experience: "Parcours professionnel",
    education: "Formation et diplômes",
    skills: "Compétences clés",
  },
  german: {
    experience: "Beruflicher Werdegang (Expérience)",
    education: "Ausbildung & Studium (Formation)",
    skills: "Kenntnisse & Fähigkeiten (Compétences)",
  },
  europass: {
    summary: "À propos de moi",
    experience: "Expérience professionnelle",
    education: "Éducation et formation",
    skills: "Compétences personnelles",
  },
  academic: {
    summary: "Intérêts de recherche",
    education: "Formation universitaire",
    experience: "Postes académiques et recherche",
  },
  scholarship: {
    summary: "Objectifs académiques et motivation",
    education: "Parcours académique et résultats",
    grants: "Bourses, prix et financements",
    projects: "Projets de recherche et initiatives",
    experience: "Expérience pertinente et stages",
  },
  technical: {
    skills: "Compétences techniques et outils",
    projects: "Projets techniques",
    experience: "Expérience en ingénierie",
  },
};

/**
 * Formats a stored `YYYY-MM` date string at display time according to locale.
 * Stored dates remain `YYYY-MM` per AGENTS.md.
 */
export function formatCVDate(dateStr: string | undefined, locale: Locale = "en"): string {
  if (!dateStr) return "";
  const trimmed = dateStr.trim();
  if (!trimmed) return "";

  if (/^present$/i.test(trimmed) || /^présent$/i.test(trimmed)) {
    return locale === "fr" ? "Présent" : "Present";
  }

  const ymMatch = /^(\d{4})-(\d{2})$/.exec(trimmed);
  if (ymMatch) {
    const year = ymMatch[1];
    const monthIndex = parseInt(ymMatch[2], 10) - 1;
    if (monthIndex >= 0 && monthIndex < 12) {
      const monthLabel = locale === "fr" ? MONTHS_FR[monthIndex] : MONTHS_EN[monthIndex];
      return `${monthLabel} ${year}`;
    }
  }

  return trimmed;
}

/**
 * Formats a start/end date range for display in templates, print, and DOCX export.
 */
export function formatDateRange(
  startDate: string | undefined,
  endDate: string | undefined,
  isCurrent: boolean | undefined,
  locale: Locale = "en",
  separator = " - "
): string {
  const start = formatCVDate(startDate, locale);
  const end = isCurrent
    ? locale === "fr"
      ? "Présent"
      : "Present"
    : formatCVDate(endDate, locale);

  if (start && end) return `${start}${separator}${end}`;
  return start || end || "";
}

/**
 * Returns section labels for a region profile in the requested language.
 */
export function getLocalizedSectionLabels(
  regionProfile: RegionProfile | undefined,
  locale: Locale = "en"
): Record<SectionKey, string> {
  if (locale === "en") {
    return regionProfile?.sectionLabels || DEFAULT_SECTION_LABELS_EN;
  }

  const profileOverrides = regionProfile?.id
    ? PROFILE_FR_LABEL_OVERRIDES[regionProfile.id] || {}
    : {};

  return {
    ...DEFAULT_SECTION_LABELS_FR,
    ...profileOverrides,
  };
}

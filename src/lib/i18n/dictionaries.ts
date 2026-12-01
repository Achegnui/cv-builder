import type { Locale } from "./types";

export interface TranslationDictionary {
  app: {
    title: string;
    tagline: string;
    languageLabel: string;
    privacyLink: string;
    termsLink: string;
    builderLink: string;
  };
  nav: {
    formTab: string;
    previewTab: string;
    doctorTab: string;
    vaultTab: string;
    regionsTab: string;
    coachButton: string;
    tailorButton: string;
    exportPdf: string;
    exportDocx: string;
    exportJson: string;
    importJson: string;
    resetForm: string;
    pricingButton: string;
    accountButton: string;
  };
  regions: {
    switcherTitle: string;
    switcherSubtitle: string;
    paperSizeLabel: string;
    warningsTitle: string;
    whyLabel: string;
    frenchNoteLabel: string;
    dismissWarning: string;
    dateFormatLabel: string;
  };
  coach: {
    title: string;
    subtitle: string;
    topicGeneral: string;
    topicScholarshipSop: string;
    topicLabel: string;
    aiRulesBanner: string;
    interviewMode: string;
    outlineMode: string;
    reviewMode: string;
    sopHint: string;
    neverGhostwrites: string;
  };
  legal: {
    frNoticeTitle: string;
    frNoticeBody: string;
    needsLegalReviewBadge: string;
  };
  footer: {
    promise: string;
  };
}

export const DICTIONARIES: Record<Locale, TranslationDictionary> = {
  en: {
    app: {
      title: "CV Builder",
      tagline: "One profile for every format. Honest, verifiable, and mistake-free.",
      languageLabel: "Interface language",
      privacyLink: "Privacy Policy",
      termsLink: "Terms of Service",
      builderLink: "CV Builder",
    },
    nav: {
      formTab: "Edit CV",
      previewTab: "Preview",
      doctorTab: "CV Doctor",
      vaultTab: "Evidence Vault",
      regionsTab: "Format & Region",
      coachButton: "Coach Mode",
      tailorButton: "Job Tailoring",
      exportPdf: "Export PDF",
      exportDocx: "Export Word (.docx)",
      exportJson: "Export JSON",
      importJson: "Import JSON",
      resetForm: "Reset form",
      pricingButton: "Clean Export Pass",
      accountButton: "Account",
    },
    regions: {
      switcherTitle: "Target Country & Purpose",
      switcherSubtitle: "Conventions vary by employer — adjust any toggle below.",
      paperSizeLabel: "Paper size",
      warningsTitle: "Format & Convention Notes",
      whyLabel: "Why this matters",
      frenchNoteLabel: "French / Francophone note",
      dismissWarning: "Dismiss note",
      dateFormatLabel: "Date format",
    },
    coach: {
      title: "Honest Application Coach",
      subtitle: "Questions, outlines from your own words, and draft review — never ghostwritten.",
      topicGeneral: "Job & General Application",
      topicScholarshipSop: "Scholarship / Masters Statement of Purpose",
      topicLabel: "Application type",
      aiRulesBanner:
        "Reminder: Always check each employer's or scholarship committee's rules on AI assistance before submitting.",
      interviewMode: "1. Interview Me",
      outlineMode: "2. Build Outline",
      reviewMode: "3. Review My Draft",
      sopHint:
        "Scholarship SOP mode helps structure your motivation, academic fit, and impact using only your real experiences.",
      neverGhostwrites:
        "Coach mode will never write the final essay or answer for you.",
    },
    legal: {
      frNoticeTitle: "Needs legal review — English legal text shown",
      frNoticeBody:
        "This legal document has not been machine-translated into French. A formal French translation needs legal review before publication.",
      needsLegalReviewBadge: "Needs legal review",
    },
    footer: {
      promise: "Built with honest AI — never invents facts, never logs CV content.",
    },
  },
  fr: {
    app: {
      title: "CV Builder",
      tagline: "Un profil unique pour chaque format. Honnête, vérifiable et sans erreur.",
      languageLabel: "Langue de l'interface",
      privacyLink: "Confidentialité",
      termsLink: "Conditions d'utilisation",
      builderLink: "Créateur de CV",
    },
    nav: {
      formTab: "Éditer le CV",
      previewTab: "Aperçu",
      doctorTab: "Docteur CV",
      vaultTab: "Coffre de preuves",
      regionsTab: "Format et région",
      coachButton: "Mode Coach",
      tailorButton: "Adapter à une offre",
      exportPdf: "Exporter en PDF",
      exportDocx: "Exporter en Word (.docx)",
      exportJson: "Exporter JSON",
      importJson: "Importer JSON",
      resetForm: "Réinitialiser",
      pricingButton: "Pass Export sans filigrane",
      accountButton: "Compte",
    },
    regions: {
      switcherTitle: "Pays cible et objectif",
      switcherSubtitle:
        "Les usages varient selon les recruteurs — ajustez librement les options ci-dessous.",
      paperSizeLabel: "Format de papier",
      warningsTitle: "Conseils de format et conventions",
      whyLabel: "Pourquoi cette remarque",
      frenchNoteLabel: "Note pour les candidatures francophones",
      dismissWarning: "Masquer la note",
      dateFormatLabel: "Format des dates",
    },
    coach: {
      title: "Coach de candidature honnête",
      subtitle:
        "Questions guidées, plan à partir de vos propres mots et relecture — jamais de rédaction à votre place.",
      topicGeneral: "Emploi et candidature générale",
      topicScholarshipSop: "Bourse / Lettre de motivation (Master / Financement)",
      topicLabel: "Type de candidature",
      aiRulesBanner:
        "Rappel : vérifiez toujours les règles de chaque employeur ou comité de bourse concernant l'utilisation de l'IA.",
      interviewMode: "1. Me poser des questions",
      outlineMode: "2. Créer un plan",
      reviewMode: "3. Relire mon brouillon",
      sopHint:
        "Le mode Bourse / Lettre de motivation vous aide à structurer votre projet d'études, votre parcours et votre impact à partir de vos propres faits.",
      neverGhostwrites:
        "Le mode Coach ne rédigera jamais la réponse ou la lettre finale à votre place.",
    },
    legal: {
      frNoticeTitle: "Révision juridique requise (needs legal review) — texte anglais affiché",
      frNoticeBody:
        "Cette page juridique n'est pas traduite automatiquement en français. Une traduction française officielle nécessite une révision juridique avant publication.",
      needsLegalReviewBadge: "Needs legal review / Révision juridique requise",
    },
    footer: {
      promise:
        "Conçu avec une IA honnête — n'invente jamais de faits, n'enregistre jamais le contenu de votre CV.",
    },
  },
};

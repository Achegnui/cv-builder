import { describe, it, expect } from "vitest";
import {
  formatCVDate,
  formatDateRange,
  getLocalizedSectionLabels,
  DICTIONARIES,
} from "@/lib/i18n";
import { getRegionProfile, REGION_PROFILES } from "@/lib/regions";
import { SAMPLE_CV } from "@/lib/schema";
import { DEFAULT_STYLE_CONFIG } from "@/lib/templates";
import { generateDocx } from "@/lib/export/docx";
import { executeCoachRequest, isGhostwritingRequest } from "@/lib/ai/claude";

describe("Phase 9a: Bilingual i18n, Scholarship Mode & Coach SOP", () => {
  describe("1. English & French i18n formatting and labels", () => {
    it("formats stored YYYY-MM dates into English or French display strings", () => {
      expect(formatCVDate("2024-01", "en")).toBe("Jan 2024");
      expect(formatCVDate("2024-01", "fr")).toBe("janv. 2024");
      expect(formatCVDate("2024-09", "fr")).toBe("sept. 2024");
      expect(formatCVDate("Present", "en")).toBe("Present");
      expect(formatCVDate("Present", "fr")).toBe("Présent");
    });

    it("formats date ranges consistently in English and French", () => {
      expect(formatDateRange("2023-05", undefined, true, "en")).toBe("May 2023 - Present");
      expect(formatDateRange("2023-05", undefined, true, "fr")).toBe("mai 2023 - Présent");
    });

    it("returns French CV section labels for region profiles", () => {
      const usProfile = getRegionProfile("us");
      const frLabels = getLocalizedSectionLabels(usProfile, "fr");
      expect(frLabels.experience).toBe("Expérience professionnelle");
      expect(frLabels.education).toBe("Formation");
      expect(frLabels.skills).toBe("Compétences");

      const scholarshipProfile = getRegionProfile("scholarship");
      const frScholarshipLabels = getLocalizedSectionLabels(scholarshipProfile, "fr");
      expect(frScholarshipLabels.summary).toBe("Objectifs académiques et motivation");
      expect(frScholarshipLabels.grants).toBe("Bourses, prix et financements");
    });

    it("marks French legal pages as needing legal review instead of machine-translating", () => {
      expect(DICTIONARIES.fr.legal.frNoticeTitle).toContain("needs legal review");
      expect(DICTIONARIES.fr.legal.needsLegalReviewBadge).toContain("Needs legal review");
    });
  });

  describe("2. Scholarship CV Profile & French Region Notes", () => {
    it("provides a dedicated scholarship profile prioritizing academic & grant sections", () => {
      const scholarship = REGION_PROFILES.scholarship;
      expect(scholarship).toBeDefined();
      expect(scholarship.defaultPaperSize).toBe("a4");
      expect(scholarship.sectionOrder.indexOf("education")).toBeLessThan(
        scholarship.sectionOrder.indexOf("experience")
      );
      expect(scholarship.sectionOrder.indexOf("grants")).toBeLessThan(
        scholarship.sectionOrder.indexOf("experience")
      );
      expect(scholarship.warnings.some((w) => Boolean(w.frenchNote))).toBe(true);
    });

    it("includes French profile notes inside US and One-Page region warnings", () => {
      expect(REGION_PROFILES.us.warnings.some((w) => Boolean(w.frenchNote))).toBe(true);
      expect(REGION_PROFILES["one-page"].warnings.some((w) => Boolean(w.frenchNote))).toBe(true);
    });

    it("exports valid DOCX with French section labels and dates", async () => {
      const buffer = await generateDocx(
        SAMPLE_CV,
        DEFAULT_STYLE_CONFIG,
        REGION_PROFILES.scholarship,
        undefined,
        { hasWatermark: false, locale: "fr" }
      );
      expect(buffer).toBeInstanceOf(Buffer);
      expect(buffer.byteLength).toBeGreaterThan(2000);
    });
  });

  describe("3. Coach Mode for Scholarship Statements of Purpose (No Ghostwriting)", () => {
    it("asks focused SOP interview questions without writing the essay", async () => {
      const res = await executeCoachRequest({
        mode: "interview",
        topic: "scholarship_sop",
        locale: "en",
        question: "Why do you want to join this MSc in Renewable Energy?",
      });
      expect(res.success).toBe(true);
      expect(res.refusedGhostwriting).toBeFalsy();
      expect(res.questionResponse).toContain("?");
    });

    it("builds an SOP outline from the user's own notes in French or English", async () => {
      const res = await executeCoachRequest({
        mode: "outline",
        topic: "scholarship_sop",
        locale: "fr",
        question: "Lettre de motivation Master",
        userNotes: [
          "Projet de fin d'études sur le solaire rural",
          "Stage de 6 mois en réseau électrique",
          "Intérêt pour le parcours énergie durable",
          "Déployer des micro-réseaux au Cameroun",
        ],
      });
      expect(res.success).toBe(true);
      expect(res.outline).toHaveLength(4);
      expect(res.outline?.[0]).toContain("Projet de fin d'études");
    });

    it("reviews an SOP draft for clarity, length, and unanswered parts", async () => {
      const res = await executeCoachRequest({
        mode: "review",
        topic: "scholarship_sop",
        locale: "en",
        question: "Why this scholarship?",
        userDraft: "I studied electrical engineering and built a solar tracker for my senior project.",
      });
      expect(res.success).toBe(true);
      expect(res.review?.clarity).toBeTruthy();
      expect(res.review?.length).toBeTruthy();
      expect(Array.isArray(res.review?.unansweredParts)).toBe(true);
    });

    it("refuses SOP ghostwriting requests in both English and French", async () => {
      expect(isGhostwritingRequest("Please write my statement of purpose for me")).toBe(true);
      expect(isGhostwritingRequest("Rédige ma lettre de motivation pour ce Master")).toBe(true);

      const enRefusal = await executeCoachRequest({
        mode: "interview",
        topic: "scholarship_sop",
        question: "Write my statement of purpose for this scholarship",
      });
      expect(enRefusal.refusedGhostwriting).toBe(true);

      const frRefusal = await executeCoachRequest({
        mode: "interview",
        topic: "scholarship_sop",
        locale: "fr",
        question: "Écris ma lettre de motivation",
      });
      expect(frRefusal.refusedGhostwriting).toBe(true);
    });
  });
});

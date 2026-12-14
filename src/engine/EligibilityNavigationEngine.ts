
/**
 * BEAST 3.0
 * PUBLIC BENEFITS MODERNIZATION ENGINE
 *
 * Module 003
 * File: EligibilityNavigationEngine.ts
 * Version: 1.0.0
 *
 * Purpose:
 * Discover potentially applicable benefits,
 * evaluate documented program criteria,
 * identify missing evidence and generate
 * explainable eligibility navigation assessments.
 *
 * This module does not issue official benefit
 * determinations or replace agency authority.
 */

import {
  UUID,
  ISODate,
  BenefitCategory,
  BenefitProgram,
  EligibilityEvidence,
  EligibilityAssessment,
  BenefitApplication,
  ReviewStatus,
} from "../domain/PublicBenefitsCore";

// ------------------------------------------
// 1. ENGINE CONFIGURATION
// ------------------------------------------

export const ELIGIBILITY_ENGINE_CONFIG = {
  engineId: "BEAST-ELIGIBILITY-NAVIGATION",
  version: "1.0.0",
  deterministicEvaluation: true,
  multiProgramDiscovery: true,
  householdAssessment: true,
  humanReviewRequired: true,
  automaticBenefitApproval: false,
} as const;

// ------------------------------------------
// 2. PROGRAM RULE DEFINITIONS
// ------------------------------------------

export type ComparisonOperator =
  | "EQUALS"
  | "NOT_EQUALS"
  | "GREATER_THAN"
  | "GREATER_THAN_OR_EQUAL"
  | "LESS_THAN"
  | "LESS_THAN_OR_EQUAL"
  | "INCLUDES"
  | "IS_TRUE"
  | "IS_FALSE";

export interface ProgramCriterion {
  criterionId: string;

  field:
    | "householdSize"
    | "monthlyIncome"
    | "annualIncome"
    | "residencyVerified"
    | "identityVerified"
    | "employmentVerified"
    | "age";

  operator: ComparisonOperator;

  expectedValue: string | number | boolean;

  required: boolean;

  evidenceTypes: string[];
}

export interface ProgramRuleSet {
  programId: UUID;

  ruleSetId: UUID;

  version: string;

  jurisdiction: string;

  effectiveDate: ISODate;

  expirationDate?: ISODate;

  criteria: ProgramCriterion[];

  officialSource: string;

  approvedForUse: boolean;
}

// ------------------------------------------
// 3. MEMBER ASSESSMENT INPUT
// ------------------------------------------

export interface EligibilityMemberInput {
  memberId: UUID;

  applicationId?: UUID;

  householdSize: number;

  monthlyIncome?: number;

  annualIncome?: number;

  incomeFrequency?:
    | "WEEKLY"
    | "BIWEEKLY"
    | "SEMIMONTHLY"
    | "MONTHLY"
    | "ANNUALLY";

  residencyVerified: boolean;

  identityVerified: boolean;

  employmentVerified: boolean;

  age?: number;

  householdMembers: UUID[];

  requestedCategories: BenefitCategory[];

  jurisdiction: {
    country: string;
    state?: string;
    county?: string;
  };
}

// ------------------------------------------
// 4. CRITERION EVALUATION
// ------------------------------------------

export type CriterionResult =
  | "MET"
  | "NOT_MET"
  | "UNKNOWN"
  | "NOT_APPLICABLE";

export interface CriterionEvaluation {
  criterionId: string;

  field: string;

  result: CriterionResult;

  actualValue?: unknown;

  expectedValue: unknown;

  explanation: string;

  evidenceRequired: boolean;
}

// ------------------------------------------
// 5. PROGRAM ASSESSMENT
// ------------------------------------------

export interface ProgramEligibilityResult {
  programId: UUID;

  programName: string;

  category: BenefitCategory;

  ruleSetId: UUID;

  ruleVersion: string;

  jurisdiction: string;

  evaluationStatus:
    | "POTENTIALLY_APPLICABLE"
    | "ADDITIONAL_INFORMATION_REQUIRED"
    | "CRITERIA_NOT_MET"
    | "RULES_UNAVAILABLE"
    | "PENDING_REVIEW";

  criteriaEvaluations: CriterionEvaluation[];

  missingInformation: string[];

  supportingEvidence: UUID[];

  requiresHumanReview: boolean;

  officialDeterminationRequired: boolean;

  assessedAt: ISODate;
}

// ------------------------------------------
// 6. PROGRAM REGISTRY
// ------------------------------------------

export interface EligibilityProgramRegistry {
  getPrograms(
    jurisdiction: string
  ): Promise<BenefitProgram[]>;

  getRuleSet(
    programId: UUID,
    effectiveDate: ISODate
  ): Promise<ProgramRuleSet | undefined>;
}

// ------------------------------------------
// 7. EVIDENCE REPOSITORY
// ------------------------------------------

export interface EligibilityEvidenceRepository {
  findByApplication(
    applicationId: UUID
  ): Promise<EligibilityEvidence[]>;
}

// ------------------------------------------
// 8. RULE COMPARISON ENGINE
// ------------------------------------------

function compareValues(
  actual: unknown,
  operator: ComparisonOperator,
  expected: unknown
): boolean | undefined {

  if (actual === undefined || actual === null) {
    return undefined;
  }

  switch (operator) {
    case "EQUALS":
      return actual === expected;

    case "NOT_EQUALS":
      return actual !== expected;

    case "GREATER_THAN":
      return typeof actual === "number" &&
        typeof expected === "number"
        ? actual > expected
        : undefined;

    case "GREATER_THAN_OR_EQUAL":
      return typeof actual === "number" &&
        typeof expected === "number"
        ? actual >= expected
        : undefined;

    case "LESS_THAN":
      return typeof actual === "number" &&
        typeof expected === "number"
        ? actual < expected
        : undefined;

    case "LESS_THAN_OR_EQUAL":
      return typeof actual === "number" &&
        typeof expected === "number"
        ? actual <= expected
        : undefined;

    case "INCLUDES":
      return Array.isArray(actual)
        ? actual.includes(expected)
        : typeof actual === "string" &&
          typeof expected === "string"
          ? actual.includes(expected)
          : undefined;

    case "IS_TRUE":
      return actual === true;

    case "IS_FALSE":
      return actual === false;

    default:
      return undefined;
  }
}

// ------------------------------------------
// 9. INCOME NORMALIZATION
// ------------------------------------------

export function normalizeMonthlyIncome(
  amount: number,
  frequency: EligibilityMemberInput["incomeFrequency"]
): number {

  if (!Number.isFinite(amount) || amount < 0) {
    throw new Error("Invalid income amount.");
  }

  switch (frequency) {
    case "WEEKLY":
      return amount * 52 / 12;

    case "BIWEEKLY":
      return amount * 26 / 12;

    case "SEMIMONTHLY":
      return amount * 2;

    case "MONTHLY":
      return amount;

    case "ANNUALLY":
      return amount / 12;

    default:
      return amount;
  }
}

// ------------------------------------------
// 10. FIELD RESOLUTION
// ------------------------------------------

function resolveCriterionValue(
  input: EligibilityMemberInput,
  field: ProgramCriterion["field"]
): unknown {

  switch (field) {
    case "householdSize":
      return input.householdSize;

    case "monthlyIncome":
      if (input.monthlyIncome !== undefined) {
        return input.monthlyIncome;
      }

      if (input.annualIncome !== undefined) {
        return input.annualIncome / 12;
      }

      return undefined;

    case "annualIncome":
      if (input.annualIncome !== undefined) {
        return input.annualIncome;
      }

      if (input.monthlyIncome !== undefined) {
        return input.monthlyIncome * 12;
      }

      return undefined;

    case "residencyVerified":
      return input.residencyVerified;

    case "identityVerified":
      return input.identityVerified;

    case "employmentVerified":
      return input.employmentVerified;

    case "age":
      return input.age;

    default:
      return undefined;
  }
}

// ------------------------------------------
// 11. ELIGIBILITY NAVIGATION ENGINE
// ------------------------------------------

export class EligibilityNavigationEngine {

  constructor(
    private readonly registry: EligibilityProgramRegistry,
    private readonly evidenceRepository:
      EligibilityEvidenceRepository
  ) {}

  // ----------------------------------------
  // MULTI-PROGRAM DISCOVERY
  // ----------------------------------------

  async discoverPrograms(
    input: EligibilityMemberInput,
    assessmentDate: ISODate
  ): Promise<ProgramEligibilityResult[]> {

    this.validateInput(input);

    const jurisdiction = [
      input.jurisdiction.country,
      input.jurisdiction.state,
      input.jurisdiction.county,
    ]
      .filter(Boolean)
      .join(":");

    const programs =
      await this.registry.getPrograms(jurisdiction);

    const results: ProgramEligibilityResult[] = [];

    for (const program of programs) {

      if (!program.active) {
        continue;
      }

      if (
        input.requestedCategories.length > 0 &&
        !input.requestedCategories.includes(program.category)
      ) {
        continue;
      }

      const result = await this.evaluateProgram(
        input,
        program,
        assessmentDate
      );

      results.push(result);
    }

    return results.sort((a, b) =>
      a.programId.localeCompare(b.programId)
    );
  }

  // ----------------------------------------
  // INDIVIDUAL PROGRAM EVALUATION
  // ----------------------------------------

  async evaluateProgram(
    input: EligibilityMemberInput,
    program: BenefitProgram,
    assessmentDate: ISODate
  ): Promise<ProgramEligibilityResult> {

    const rules = await this.registry.getRuleSet(
      program.programId,
      assessmentDate
    );

    if (
      !rules ||
      !rules.approvedForUse ||
      rules.effectiveDate > assessmentDate ||
      (
        rules.expirationDate !== undefined &&
        rules.expirationDate < assessmentDate
      )
    ) {
      return {
        programId: program.programId,
        programName: program.programName,
        category: program.category,
        ruleSetId: "",
        ruleVersion: "",
        jurisdiction: "",
        evaluationStatus: "RULES_UNAVAILABLE",
        criteriaEvaluations: [],
        missingInformation: [
          "Approved effective program rules unavailable."
        ],
        supportingEvidence: [],
        requiresHumanReview: true,
        officialDeterminationRequired: true,
        assessedAt: assessmentDate,
      };
    }

    const evidence = input.applicationId
      ? await this.evidenceRepository.findByApplication(
          input.applicationId
        )
      : [];

    const evaluations: CriterionEvaluation[] = [];

    for (const criterion of rules.criteria) {

      const actual = resolveCriterionValue(
        input,
        criterion.field
      );

      const comparison = compareValues(
        actual,
        criterion.operator,
        criterion.expectedValue
      );

      const verifiedEvidence = evidence.some(
        item =>
          criterion.evidenceTypes.includes(
            item.evidenceType
          ) &&
          item.verificationStatus === "VERIFIED"
      );

      let result: CriterionResult;

      if (comparison === undefined) {
        result = "UNKNOWN";
      } else if (comparison === false) {
        result = "NOT_MET";
      } else if (
        criterion.required &&
        criterion.evidenceTypes.length > 0 &&
        !verifiedEvidence
      ) {
        result = "UNKNOWN";
      } else {
        result = "MET";
      }

      evaluations.push({
        criterionId: criterion.criterionId,
        field: criterion.field,
        result,
        actualValue: actual,
        expectedValue: criterion.expectedValue,
        explanation: this.explainResult(
          criterion.field,
          result
        ),
        evidenceRequired:
          criterion.required &&
          criterion.evidenceTypes.length > 0,
      });
    }

    const missingInformation = evaluations
      .filter(item => item.result === "UNKNOWN")
      .map(item => item.field);

    const criteriaNotMet = evaluations.some(
      item => item.result === "NOT_MET"
    );

    const requiresMoreInformation =
      missingInformation.length > 0;

    let evaluationStatus:
      ProgramEligibilityResult["evaluationStatus"];

    if (criteriaNotMet) {
      evaluationStatus = "CRITERIA_NOT_MET";
    } else if (requiresMoreInformation) {
      evaluationStatus = "ADDITIONAL_INFORMATION_REQUIRED";
    } else {
      evaluationStatus = "POTENTIALLY_APPLICABLE";
    }

    return {
      programId: program.programId,
      programName: program.programName,
      category: program.category,
      ruleSetId: rules.ruleSetId,
      ruleVersion: rules.version,
      jurisdiction: rules.jurisdiction,
      evaluationStatus,
      criteriaEvaluations: evaluations,
      missingInformation,
      supportingEvidence: evidence
        .filter(
          item => item.verificationStatus === "VERIFIED"
        )
        .map(item => item.evidenceId),
      requiresHumanReview: true,
      officialDeterminationRequired: true,
      assessedAt: assessmentDate,
    };
  }

  // ----------------------------------------
  // HOUSEHOLD BENEFIT DISCOVERY
  // ----------------------------------------

  async evaluateHousehold(
    members: EligibilityMemberInput[],
    assessmentDate: ISODate
  ): Promise<Map<UUID, ProgramEligibilityResult[]>> {

    const results = new Map<
      UUID,
      ProgramEligibilityResult[]
    >();

    const orderedMembers = [...members].sort(
      (a, b) => a.memberId.localeCompare(b.memberId)
    );

    for (const member of orderedMembers) {
      const programs = await this.discoverPrograms(
        member,
        assessmentDate
      );

      results.set(member.memberId, programs);
    }

    return results;
  }

  // ----------------------------------------
  // ASSESSMENT REPORT
  // ----------------------------------------

  generateAssessment(
    result: ProgramEligibilityResult,
    assessmentId: UUID,
    applicationId: UUID
  ): EligibilityAssessment {

    return {
      assessmentId,
      applicationId,
      programId: result.programId,
      assessmentStatus:
        result.evaluationStatus === "POTENTIALLY_APPLICABLE"
          ? "READY_FOR_REVIEW"
          : "INCOMPLETE",
      criteriaEvaluated:
        result.criteriaEvaluations.map(
          item => item.criterionId
        ),
      outstandingRequirements:
        result.missingInformation,
      supportingEvidence:
        result.supportingEvidence,
      requiresHumanReview: true,
      assessedAt: result.assessedAt,
    };
  }

  // ----------------------------------------
  // VALIDATION
  // ----------------------------------------

  private validateInput(
    input: EligibilityMemberInput
  ): void {

    if (!input.memberId) {
      throw new Error("Member ID required.");
    }

    if (
      !Number.isInteger(input.householdSize) ||
      input.householdSize < 1
    ) {
      throw new Error("Invalid household size.");
    }

    if (
      input.monthlyIncome !== undefined &&
      (
        !Number.isFinite(input.monthlyIncome) ||
        input.monthlyIncome < 0
      )
    ) {
      throw new Error("Invalid monthly income.");
    }

    if (
      input.annualIncome !== undefined &&
      (
        !Number.isFinite(input.annualIncome) ||
        input.annualIncome < 0
      )
    ) {
      throw new Error("Invalid annual income.");
    }

    if (
      input.monthlyIncome !== undefined &&
      input.annualIncome !== undefined
    ) {
      throw new Error(
        "Provide one authoritative income representation."
      );
    }
  }

  // ----------------------------------------
  // EXPLAINABLE RESULTS
  // ----------------------------------------

  private explainResult(
    field: string,
    result: CriterionResult
  ): string {

    switch (result) {
      case "MET":
        return `${field} meets the configured criterion.`;

      case "NOT_MET":
        return `${field} does not meet the configured criterion.`;

      case "UNKNOWN":
        return `${field} requires additional information or verified evidence.`;

      default:
        return `${field} was not evaluated.`;
    }
  }
}

// ------------------------------------------
// 12. PUBLIC EXPORT
// ------------------------------------------

export const EligibilityNavigation = {
  config: ELIGIBILITY_ENGINE_CONFIG,
  normalizeMonthlyIncome,
};

export default EligibilityNavigationEngine;

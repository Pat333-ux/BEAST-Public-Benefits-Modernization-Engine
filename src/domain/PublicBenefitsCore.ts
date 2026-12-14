
/**
 * BEAST 3.0
 * PUBLIC BENEFITS MODERNIZATION ENGINE
 *
 * Module: Foundational Domain Architecture
 * File: PublicBenefitsCore.ts
 * Version: 1.0.0
 *
 * Purpose:
 * Establish standardized domain contracts for public-benefit
 * coordination, eligibility navigation, case management,
 * provider matching, resource allocation, governance,
 * and measurable member outcomes.
 *
 * IMPORTANT:
 * This module defines architecture and data contracts.
 * It does not independently determine legal eligibility,
 * authorize benefits, or replace agency decision-makers.
 */

export const PUBLIC_BENEFITS_ENGINE = {
  name: "BEAST Public Benefits Modernization Engine",
  version: "1.0.0",
  ecosystem: "BEAST 3.0",
  architecture: "Modular",
  processing: "Deterministic",
  governance: "Auditable",
  humanOversight: true,
} as const;

// ------------------------------------------
// 1. SHARED SYSTEM TYPES
// ------------------------------------------

export type UUID = string;
export type ISODate = string;
export type CurrencyCode = string;

export type ApplicationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "DOCUMENTATION_REQUIRED"
  | "PENDING_AGENCY_DECISION"
  | "APPROVED"
  | "DENIED"
  | "WITHDRAWN"
  | "CLOSED";

export type CaseStatus =
  | "OPEN"
  | "ACTIVE"
  | "PENDING"
  | "ESCALATED"
  | "RESOLVED"
  | "CLOSED";

export type ReviewStatus =
  | "NOT_REVIEWED"
  | "IN_REVIEW"
  | "VERIFIED"
  | "REJECTED"
  | "REQUIRES_CLARIFICATION";

// ------------------------------------------
// 2. MEMBER IDENTITY CONTRACT
// ------------------------------------------

export interface MemberProfile {
  memberId: UUID;

  identityReference: string;

  firstName: string;
  lastName: string;

  contact: {
    email?: string;
    phone?: string;
    preferredMethod?: "EMAIL" | "PHONE" | "MAIL";
  };

  householdId?: UUID;

  preferredLanguage?: string;

  accessibilityRequirements?: string[];

  consent: {
    dataProcessing: boolean;
    providerSharing: boolean;
    consentDate?: ISODate;
    consentVersion?: string;
  };

  createdAt: ISODate;
  updatedAt: ISODate;
}

// ------------------------------------------
// 3. BENEFIT PROGRAM DEFINITIONS
// ------------------------------------------

export type BenefitCategory =
  | "HEALTHCARE"
  | "FOOD_ASSISTANCE"
  | "HOUSING"
  | "CHILDCARE"
  | "EMPLOYMENT"
  | "EDUCATION"
  | "TRANSPORTATION"
  | "DISABILITY_SUPPORT"
  | "FAMILY_SUPPORT"
  | "EMERGENCY_ASSISTANCE"
  | "OTHER";

export interface BenefitProgram {
  programId: UUID;

  programName: string;

  category: BenefitCategory;

  administeringAgency: string;

  jurisdiction: {
    country: string;
    state?: string;
    county?: string;
  };

  description: string;

  eligibilityRulesReference: string;

  officialApplicationUrl?: string;

  active: boolean;

  effectiveDate: ISODate;

  expirationDate?: ISODate;
}

// ------------------------------------------
// 4. APPLICATION MANAGEMENT
// ------------------------------------------

export interface BenefitApplication {
  applicationId: UUID;

  memberId: UUID;

  programId: UUID;

  status: ApplicationStatus;

  submissionDate?: ISODate;

  householdInformation: {
    householdSize: number;
    householdIncome?: number;
    incomeFrequency?: string;
    householdMembers: UUID[];
  };

  submittedDocuments: UUID[];

  missingDocuments: string[];

  assignedCaseworkerId?: UUID;

  agencyReference?: string;

  createdAt: ISODate;
  updatedAt: ISODate;
}

// ------------------------------------------
// 5. ELIGIBILITY NAVIGATION
// ------------------------------------------

export interface EligibilityEvidence {
  evidenceId: UUID;

  applicationId: UUID;

  evidenceType:
    | "INCOME"
    | "RESIDENCY"
    | "HOUSEHOLD"
    | "EMPLOYMENT"
    | "IDENTITY"
    | "DISABILITY"
    | "OTHER";

  source: string;

  documentReference?: UUID;

  verificationStatus: ReviewStatus;

  verifiedBy?: UUID;

  verifiedAt?: ISODate;

  notes?: string;
}

export interface EligibilityAssessment {
  assessmentId: UUID;

  applicationId: UUID;

  programId: UUID;

  assessmentStatus:
    | "INFORMATIONAL"
    | "INCOMPLETE"
    | "READY_FOR_REVIEW"
    | "REFERRED_TO_AGENCY";

  criteriaEvaluated: string[];

  outstandingRequirements: string[];

  supportingEvidence: UUID[];

  requiresHumanReview: boolean;

  agencyDeterminationReference?: string;

  assessedAt: ISODate;
}

// ------------------------------------------
// 6. DOCUMENT VERIFICATION
// ------------------------------------------

export interface BenefitDocument {
  documentId: UUID;

  memberId: UUID;

  applicationId: UUID;

  documentType: string;

  storageReference: string;

  uploadedAt: ISODate;

  reviewStatus: ReviewStatus;

  reviewedBy?: UUID;

  reviewedAt?: ISODate;

  expirationDate?: ISODate;

  integrityHash?: string;
}

// ------------------------------------------
// 7. CASE MANAGEMENT
// ------------------------------------------

export interface BenefitCase {
  caseId: UUID;

  memberId: UUID;

  applicationIds: UUID[];

  status: CaseStatus;

  priority:
    | "LOW"
    | "NORMAL"
    | "HIGH"
    | "URGENT";

  assignedCaseworkerId?: UUID;

  caseNotes: CaseNote[];

  createdAt: ISODate;

  updatedAt: ISODate;

  resolvedAt?: ISODate;
}

export interface CaseNote {
  noteId: UUID;

  authorId: UUID;

  content: string;

  createdAt: ISODate;

  visibility:
    | "INTERNAL"
    | "MEMBER_VISIBLE";
}

// ------------------------------------------
// 8. PROVIDER NETWORK
// ------------------------------------------

export interface ServiceProvider {
  providerId: UUID;

  organizationName: string;

  serviceCategories: BenefitCategory[];

  jurisdiction: {
    state?: string;
    county?: string;
    serviceAreas: string[];
  };

  contact: {
    email?: string;
    phone?: string;
    website?: string;
  };

  services: ProviderService[];

  verificationStatus:
    | "PENDING"
    | "VERIFIED"
    | "SUSPENDED";

  active: boolean;
}

export interface ProviderService {
  serviceId: UUID;

  serviceName: string;

  category: BenefitCategory;

  availability: boolean;

  publishedCost?: number;

  currency?: CurrencyCode;

  acceptedPrograms: UUID[];
}

// ------------------------------------------
// 9. PROVIDER MATCHING
// ------------------------------------------

export interface ProviderMatch {
  matchId: UUID;

  memberId: UUID;

  providerId: UUID;

  serviceId: UUID;

  matchCriteria: {
    geographicCompatibility: boolean;
    serviceCompatibility: boolean;
    programCompatibility: boolean;
    affordabilityReviewed: boolean;
  };

  estimatedCost?: number;

  matchScore?: number;

  memberConsentRequired: boolean;

  matchedAt: ISODate;
}

// ------------------------------------------
// 10. RESOURCE ALLOCATION
// ------------------------------------------

export interface ResourceAllocation {
  allocationId: UUID;

  memberId: UUID;

  caseId: UUID;

  resourceCategory: BenefitCategory;

  resourceReference: UUID;

  requestedAmount?: number;

  approvedAmount?: number;

  currency?: CurrencyCode;

  allocationStatus:
    | "REQUESTED"
    | "UNDER_REVIEW"
    | "APPROVED"
    | "DENIED"
    | "DISTRIBUTED"
    | "CANCELLED";

  authorizationReference?: string;

  authorizedBy?: UUID;

  authorizedAt?: ISODate;
}

// ------------------------------------------
// 11. GOVERNANCE AND AUDIT
// ------------------------------------------

export interface GovernanceAuditEvent {
  eventId: UUID;

  eventType: string;

  entityType: string;

  entityId: UUID;

  actorId: UUID;

  timestamp: ISODate;

  action: string;

  outcome: "SUCCESS" | "FAILURE" | "PENDING";

  previousEventHash?: string;

  eventHash: string;

  correlationId: UUID;

  metadata?: Record<string, unknown>;
}

// ------------------------------------------
// 12. MEMBER OUTCOME MEASUREMENT
// ------------------------------------------

export interface MemberOutcome {
  outcomeId: UUID;

  memberId: UUID;

  caseId: UUID;

  outcomeCategory:
    | "HEALTHCARE_ACCESS"
    | "HOUSING_STABILITY"
    | "FOOD_SECURITY"
    | "EMPLOYMENT"
    | "FAMILY_STABILITY"
    | "EDUCATION"
    | "FINANCIAL_STABILITY"
    | "OTHER";

  baseline?: number;

  measuredValue?: number;

  measurementUnit?: string;

  measurementDate: ISODate;

  verified: boolean;

  evidenceReference?: UUID;
}

// ------------------------------------------
// 13. SYSTEM EVENT CONTRACT
// ------------------------------------------

export interface BenefitsEngineEvent {
  eventId: UUID;

  eventName: string;

  sourceModule: string;

  targetModule: string;

  entityId: UUID;

  correlationId: UUID;

  timestamp: ISODate;

  payload: Record<string, unknown>;
}

// ------------------------------------------
// 14. DOMAIN VALIDATION
// ------------------------------------------

export function validateMemberProfile(
  member: MemberProfile
): string[] {
  const errors: string[] = [];

  if (!member.memberId) {
    errors.push("Member ID is required.");
  }

  if (!member.firstName.trim()) {
    errors.push("First name is required.");
  }

  if (!member.lastName.trim()) {
    errors.push("Last name is required.");
  }

  if (!member.identityReference.trim()) {
    errors.push("Identity reference is required.");
  }

  if (!member.consent.dataProcessing) {
    errors.push("Data processing consent is required.");
  }

  return errors;
}

export function validateApplication(
  application: BenefitApplication
): string[] {
  const errors: string[] = [];

  if (!application.applicationId) {
    errors.push("Application ID is required.");
  }

  if (!application.memberId) {
    errors.push("Member reference is required.");
  }

  if (!application.programId) {
    errors.push("Benefit program reference is required.");
  }

  if (
    !Number.isInteger(
      application.householdInformation.householdSize
    ) ||
    application.householdInformation.householdSize < 1
  ) {
    errors.push("Valid household size is required.");
  }

  return errors;
}

// ------------------------------------------
// 15. DETERMINISTIC EVENT HASH INPUT
// ------------------------------------------

export function createAuditHashPayload(
  event: Omit<GovernanceAuditEvent, "eventHash">
): string {
  return JSON.stringify({
    eventId: event.eventId,
    eventType: event.eventType,
    entityType: event.entityType,
    entityId: event.entityId,
    actorId: event.actorId,
    timestamp: event.timestamp,
    action: event.action,
    outcome: event.outcome,
    previousEventHash: event.previousEventHash ?? null,
    correlationId: event.correlationId,
    metadata: event.metadata ?? {},
  });
}

// ------------------------------------------
// 16. ENGINE HEALTH CONTRACT
// ------------------------------------------

export interface BenefitsEngineHealth {
  engineId: string;

  operationalStatus:
    | "INITIALIZING"
    | "OPERATIONAL"
    | "DEGRADED"
    | "MAINTENANCE"
    | "OFFLINE";

  activeModules: string[];

  pendingApplications: number;

  activeCases: number;

  pendingReviews: number;

  lastHealthCheck: ISODate;

  version: string;
}

// ------------------------------------------
// 17. PUBLIC EXPORT
// ------------------------------------------

export const PublicBenefitsCore = {
  engine: PUBLIC_BENEFITS_ENGINE,

  validateMemberProfile,

  validateApplication,

  createAuditHashPayload,
};

export default PublicBenefitsCore;

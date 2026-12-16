
/**
 * BEAST Public Benefits Modernization Engine
 * Core Domain Contracts
 *
 * Defines shared data structures for resident services,
 * benefits navigation, case coordination, referrals,
 * resource allocation, and auditability.
 *
 * These contracts do not establish legal eligibility,
 * approve benefits, or authorize external disclosures.
 */

export type UUID = string;

export type ISODateTime = string;

export type ProgramCategory =
  | "SNAP"
  | "MEDICAID"
  | "TANF"
  | "LIHEAP"
  | "HOUSING"
  | "CHILDCARE"
  | "EMPLOYMENT"
  | "OTHER";

export type ApplicationStatus =
  | "DRAFT"
  | "SUBMITTED"
  | "UNDER_REVIEW"
  | "ACTION_REQUIRED"
  | "REFERRED"
  | "COMPLETED"
  | "WITHDRAWN"
  | "CLOSED";

export type CaseStatus =
  | "OPEN"
  | "ASSIGNED"
  | "IN_PROGRESS"
  | "WAITING_FOR_MEMBER"
  | "WAITING_FOR_PROVIDER"
  | "ESCALATED"
  | "RESOLVED"
  | "CLOSED";

export type TaskStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED";

export type DocumentStatus =
  | "RECEIVED"
  | "PENDING_REVIEW"
  | "VERIFIED"
  | "REJECTED"
  | "EXPIRED";

export type ReferralStatus =
  | "PENDING_CONSENT"
  | "AUTHORIZED"
  | "SENT"
  | "ACCEPTED"
  | "DECLINED"
  | "COMPLETED"
  | "REVOKED";

export type AuditEventType =
  | "RECORD_CREATED"
  | "RECORD_UPDATED"
  | "RECORD_ACCESSED"
  | "APPLICATION_SUBMITTED"
  | "STATUS_CHANGED"
  | "DOCUMENT_RECEIVED"
  | "CONSENT_GRANTED"
  | "CONSENT_REVOKED"
  | "REFERRAL_CREATED"
  | "RESOURCE_ALLOCATED"
  | "ADMINISTRATIVE_ACTION";

export interface Address {
  street?: string;
  unit?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface HouseholdMember {
  memberId: UUID;
  relationship: string;
  isPrimaryContact: boolean;
}

export interface Household {
  id: UUID;
  members: HouseholdMember[];
  mailingAddress?: Address;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface Member {
  id: UUID;
  externalReference?: string;
  displayName: string;
  preferredLanguage?: string;
  contactEmail?: string;
  contactPhone?: string;
  householdId?: UUID;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface BenefitProgram {
  id: UUID;
  name: string;
  category: ProgramCategory;
  jurisdiction: string;
  officialInformationUrl?: string;
  ruleVersion?: string;
  effectiveDate?: string;
  expirationDate?: string;
  active: boolean;
}

export interface ApplicationDocument {
  id: UUID;
  applicationId: UUID;
  documentType: string;
  storageReference: string;
  status: DocumentStatus;
  receivedAt: ISODateTime;
  reviewedAt?: ISODateTime;
  reviewerId?: UUID;
}

export interface BenefitsApplication {
  id: UUID;
  memberId: UUID;
  householdId?: UUID;
  programId: UUID;
  status: ApplicationStatus;
  submittedAt?: ISODateTime;
  lastUpdatedAt: ISODateTime;
  documentIds: UUID[];
  assignedWorkerId?: UUID;
  officialAgencyReference?: string;
}

export interface EligibilityAssessment {
  id: UUID;
  memberId: UUID;
  programId: UUID;
  ruleVersion: string;
  assessedAt: ISODateTime;
  result:
    | "POTENTIALLY_RELEVANT"
    | "MORE_INFORMATION_REQUIRED"
    | "NOT_IDENTIFIED";
  explanation: string[];
  disclaimer: string;
}

export interface CaseTask {
  id: UUID;
  caseId: UUID;
  title: string;
  description?: string;
  status: TaskStatus;
  dueAt?: ISODateTime;
  assignedTo?: UUID;
  completedAt?: ISODateTime;
}

export interface CaseNote {
  id: UUID;
  caseId: UUID;
  authorId: UUID;
  content: string;
  createdAt: ISODateTime;
}

export interface BenefitsCase {
  id: UUID;
  memberId: UUID;
  applicationIds: UUID[];
  status: CaseStatus;
  assignedWorkerId?: UUID;
  tasks: CaseTask[];
  notes: CaseNote[];
  openedAt: ISODateTime;
  updatedAt: ISODateTime;
  resolvedAt?: ISODateTime;
}

export interface ProviderService {
  id: UUID;
  providerId: UUID;
  category: string;
  description: string;
  serviceArea: string[];
  publishedPrice?: number;
  currency?: string;
  verified: boolean;
  availabilityStatus:
    | "AVAILABLE"
    | "LIMITED"
    | "UNAVAILABLE"
    | "UNKNOWN";
}

export interface Provider {
  id: UUID;
  name: string;
  address?: Address;
  website?: string;
  verificationStatus:
    | "PENDING"
    | "VERIFIED"
    | "UNVERIFIED"
    | "SUSPENDED";
  services: ProviderService[];
}

export interface ReferralConsent {
  id: UUID;
  memberId: UUID;
  providerId: UUID;
  purpose: string;
  grantedAt: ISODateTime;
  expiresAt?: ISODateTime;
  revokedAt?: ISODateTime;
  consentVersion: string;
}

export interface ProviderReferral {
  id: UUID;
  memberId: UUID;
  providerId: UUID;
  serviceId: UUID;
  consentId: UUID;
  status: ReferralStatus;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface ResourcePool {
  id: UUID;
  name: string;
  resourceCategory: string;
  totalCapacity: number;
  availableCapacity: number;
  unit: string;
  updatedAt: ISODateTime;
}

export interface ResourceAllocation {
  id: UUID;
  resourcePoolId: UUID;
  memberId: UUID;
  quantity: number;
  status: "PROPOSED" | "AUTHORIZED" | "FULFILLED" | "CANCELLED";
  authorizedBy?: UUID;
  createdAt: ISODateTime;
  updatedAt: ISODateTime;
}

export interface MemberOutcome {
  id: UUID;
  memberId: UUID;
  caseId?: UUID;
  outcomeCategory: string;
  description: string;
  status: "PLANNED" | "IN_PROGRESS" | "ACHIEVED" | "UNVERIFIED";
  recordedAt: ISODateTime;
  verifiedAt?: ISODateTime;
}

export interface AuditEvent {
  id: UUID;
  actorId: UUID;
  eventType: AuditEventType;
  resourceType: string;
  resourceId: UUID;
  occurredAt: ISODateTime;
  correlationId: string;
  outcome: "SUCCESS" | "DENIED" | "FAILURE";
  metadata?: Record<string, string>;
}

export interface ServiceResult<T> {
  success: boolean;
  data?: T;
  error?: {
    code: string;
    message: string;
  };
  correlationId: string;
}

export const ELIGIBILITY_DISCLAIMER =
  "This is preliminary informational navigation only. " +
  "It is not an official eligibility determination or " +
  "guarantee of benefits. Final decisions remain with " +
  "the legally authorized government agency.";

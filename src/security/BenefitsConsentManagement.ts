
/**
 * BEAST Public Benefits Modernization Engine
 *
 * File: src/security/BenefitsConsentManagement.ts
 *
 * Purpose:
 * Manage member consent for authorized information sharing,
 * provider referrals, and inter-organizational coordination.
 *
 * Design principles:
 * - Explicit, purpose-specific consent.
 * - Recipient-specific authorization.
 * - Minimum necessary disclosure.
 * - Expiration and revocation enforcement.
 * - Immutable consent history.
 * - Fail-closed verification.
 *
 * IMPORTANT:
 * Consent does not independently establish legal authority
 * to disclose information. Applicable laws, program rules,
 * and organizational policies must also be enforced.
 */

/* ============================================================
   1. DOMAIN TYPES
============================================================ */

export type ConsentId = string;
export type MemberId = string;
export type OrganizationId = string;
export type ConsentActorId = string;

export type ConsentStatus =
  | "PENDING"
  | "ACTIVE"
  | "EXPIRED"
  | "REVOKED"
  | "SUPERSEDED";

export type ConsentPurpose =
  | "HEALTHCARE_REFERRAL"
  | "HOUSING_ASSISTANCE"
  | "FOOD_ASSISTANCE"
  | "CHILDCARE_ASSISTANCE"
  | "EMPLOYMENT_SUPPORT"
  | "TRANSPORTATION_SUPPORT"
  | "BENEFITS_APPLICATION"
  | "CASE_COORDINATION"
  | "DOCUMENT_VERIFICATION"
  | "OTHER";

export type ConsentDataCategory =
  | "IDENTITY"
  | "CONTACT_INFORMATION"
  | "HOUSEHOLD_INFORMATION"
  | "INCOME_INFORMATION"
  | "EMPLOYMENT_INFORMATION"
  | "HOUSING_INFORMATION"
  | "HEALTH_INFORMATION"
  | "BENEFITS_INFORMATION"
  | "DOCUMENTS"
  | "CASE_NOTES"
  | "OTHER";

export interface ConsentRecipient {
  organizationId: OrganizationId;
  organizationName: string;

  recipientType:
    | "GOVERNMENT_AGENCY"
    | "HEALTHCARE_PROVIDER"
    | "COMMUNITY_PROVIDER"
    | "NONPROFIT"
    | "OTHER";

  authorizedContactId?: string;
}

export interface ConsentScope {
  purpose: ConsentPurpose;
  description: string;

  permittedDataCategories: ConsentDataCategory[];

  permittedActions: Array<
    | "VIEW"
    | "RECEIVE"
    | "PROCESS"
    | "CONTACT_MEMBER"
    | "COORDINATE_SERVICE"
  >;
}

export interface ConsentRecord {
  consentId: ConsentId;
  memberId: MemberId;

  recipient: ConsentRecipient;
  scope: ConsentScope;

  status: ConsentStatus;

  effectiveAt: string;
  expiresAt: string;

  grantedAt: string;
  grantedBy: ConsentActorId;

  revocationAt?: string;
  revokedBy?: ConsentActorId;
  revocationReason?: string;

  supersedesConsentId?: ConsentId;

  memberAcknowledgment: {
    method:
      | "ELECTRONIC_SIGNATURE"
      | "WRITTEN_SIGNATURE"
      | "RECORDED_VERBAL"
      | "AUTHORIZED_REPRESENTATIVE";

    acknowledgmentReference: string;
    acknowledgedAt: string;
  };

  createdAt: string;
  updatedAt: string;

  version: number;
}

export interface ConsentRequest {
  memberId: MemberId;
  recipient: ConsentRecipient;
  scope: ConsentScope;

  effectiveAt: string;
  expiresAt: string;

  grantedBy: ConsentActorId;

  memberAcknowledgment: ConsentRecord["memberAcknowledgment"];
}

export interface ConsentVerificationRequest {
  memberId: MemberId;
  organizationId: OrganizationId;

  purpose: ConsentPurpose;

  requestedDataCategories: ConsentDataCategory[];

  requestedActions: ConsentScope["permittedActions"];

  evaluatedAt?: string;
}

export interface ConsentVerificationResult {
  authorized: boolean;

  consentId?: ConsentId;

  reason:
    | "ACTIVE_CONSENT_FOUND"
    | "CONSENT_NOT_FOUND"
    | "CONSENT_REVOKED"
    | "CONSENT_EXPIRED"
    | "CONSENT_NOT_YET_EFFECTIVE"
    | "PURPOSE_MISMATCH"
    | "RECIPIENT_MISMATCH"
    | "DATA_SCOPE_EXCEEDED"
    | "ACTION_NOT_AUTHORIZED"
    | "CONSENT_RECORD_INVALID";

  authorizedDataCategories: ConsentDataCategory[];

  verifiedAt: string;
}

/* ============================================================
   2. REPOSITORY CONTRACTS
============================================================ */

export interface ConsentRepository {
  create(record: ConsentRecord): Promise<void>;

  findById(
    consentId: ConsentId
  ): Promise<ConsentRecord | null>;

  findByMember(
    memberId: MemberId
  ): Promise<ConsentRecord[]>;

  update(
    record: ConsentRecord,
    expectedVersion: number
  ): Promise<void>;

  findActiveByMemberAndRecipient(
    memberId: MemberId,
    organizationId: OrganizationId
  ): Promise<ConsentRecord[]>;
}

export interface ConsentHistoryRepository {
  append(event: ConsentHistoryEvent): Promise<void>;

  findByConsentId(
    consentId: ConsentId
  ): Promise<ConsentHistoryEvent[]>;
}

/* ============================================================
   3. CLOCK AND IDENTIFIER CONTRACTS
============================================================ */

export interface ConsentClock {
  now(): string;
}

export interface ConsentIdGenerator {
  generate(): string;
}

/* ============================================================
   4. AUDIT CONTRACTS
============================================================ */

export interface ConsentAuditWriter {
  record(event: ConsentAuditEvent): Promise<void>;
}

export interface ConsentAuditEvent {
  eventId: string;

  consentId?: ConsentId;
  memberId: MemberId;

  organizationId?: OrganizationId;

  eventType:
    | "CONSENT_CREATED"
    | "CONSENT_VERIFIED"
    | "CONSENT_REVOKED"
    | "CONSENT_EXPIRED"
    | "CONSENT_SUPERSEDED"
    | "CONSENT_DENIED";

  actorId: ConsentActorId;

  occurredAt: string;

  outcome: "SUCCESS" | "DENIED" | "FAILURE";

  reason?: string;
}

export interface ConsentHistoryEvent {
  historyId: string;
  consentId: ConsentId;
  memberId: MemberId;

  eventType:
    | "CREATED"
    | "ACTIVATED"
    | "REVOKED"
    | "EXPIRED"
    | "SUPERSEDED";

  actorId: ConsentActorId;
  occurredAt: string;

  previousStatus?: ConsentStatus;
  newStatus: ConsentStatus;

  reason?: string;
}

/* ============================================================
   5. CONSENT ERRORS
============================================================ */

export class ConsentManagementError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = "ConsentManagementError";
  }
}

/* ============================================================
   6. SERVICE INTERFACE
============================================================ */

export interface BenefitsConsentManagement {
  createConsent(
    request: ConsentRequest
  ): Promise<ConsentRecord>;

  verifyConsent(
    request: ConsentVerificationRequest
  ): Promise<ConsentVerificationResult>;

  revokeConsent(
    consentId: ConsentId,
    actorId: ConsentActorId,
    reason: string
  ): Promise<ConsentRecord>;

  expireConsent(
    consentId: ConsentId
  ): Promise<ConsentRecord>;

  getMemberConsents(
    memberId: MemberId
  ): Promise<ConsentRecord[]>;
}

/* ============================================================
   7. CONSENT MANAGEMENT ENGINE
============================================================ */

export class BenefitsConsentManagementEngine
  implements BenefitsConsentManagement {

  constructor(
    private readonly repository: ConsentRepository,
    private readonly history: ConsentHistoryRepository,
    private readonly audit: ConsentAuditWriter,
    private readonly clock: ConsentClock,
    private readonly ids: ConsentIdGenerator
  ) {}

  /* ----------------------------------------------------------
     CREATE CONSENT
  ---------------------------------------------------------- */

  async createConsent(
    request: ConsentRequest
  ): Promise<ConsentRecord> {
    this.validateRequest(request);

    const now = this.clock.now();

    const effectiveAt = Date.parse(request.effectiveAt);
    const expiresAt = Date.parse(request.expiresAt);
    const currentTime = Date.parse(now);

    if (
      !Number.isFinite(effectiveAt) ||
      !Number.isFinite(expiresAt) ||
      expiresAt <= effectiveAt
    ) {
      throw new ConsentManagementError(
        "Consent dates are invalid.",
        "INVALID_CONSENT_DATES"
      );
    }

    const status: ConsentStatus =
      effectiveAt > currentTime
        ? "PENDING"
        : "ACTIVE";

    const record: ConsentRecord = {
      consentId: this.ids.generate(),
      memberId: request.memberId,

      recipient: { ...request.recipient },

      scope: {
        ...request.scope,
        permittedDataCategories: [
          ...new Set(
            request.scope.permittedDataCategories
          )
        ],
        permittedActions: [
          ...new Set(request.scope.permittedActions)
        ]
      },

      status,

      effectiveAt: request.effectiveAt,
      expiresAt: request.expiresAt,

      grantedAt: now,
      grantedBy: request.grantedBy,

      memberAcknowledgment: {
        ...request.memberAcknowledgment
      },

      createdAt: now,
      updatedAt: now,

      version: 1
    };

    await this.repository.create(record);

    await this.history.append({
      historyId: this.ids.generate(),
      consentId: record.consentId,
      memberId: record.memberId,
      eventType: "CREATED",
      actorId: request.grantedBy,
      occurredAt: now,
      newStatus: status
    });

    if (status === "ACTIVE") {
      await this.history.append({
        historyId: this.ids.generate(),
        consentId: record.consentId,
        memberId: record.memberId,
        eventType: "ACTIVATED",
        actorId: request.grantedBy,
        occurredAt: now,
        previousStatus: "PENDING",
        newStatus: "ACTIVE"
      });
    }

    await this.writeAudit({
      eventId: this.ids.generate(),
      consentId: record.consentId,
      memberId: record.memberId,
      organizationId: record.recipient.organizationId,
      eventType: "CONSENT_CREATED",
      actorId: request.grantedBy,
      occurredAt: now,
      outcome: "SUCCESS"
    });

    return record;
  }

  /* ----------------------------------------------------------
     VERIFY CONSENT BEFORE DISCLOSURE
  ---------------------------------------------------------- */

  async verifyConsent(
    request: ConsentVerificationRequest
  ): Promise<ConsentVerificationResult> {
    this.validateVerificationRequest(request);

    const now = request.evaluatedAt ?? this.clock.now();

    const records =
      await this.repository.findActiveByMemberAndRecipient(
        request.memberId,
        request.organizationId
      );

    const result = this.evaluateRecords(
      records,
      request,
      now
    );

    await this.writeAudit({
      eventId: this.ids.generate(),
      consentId: result.consentId,
      memberId: request.memberId,
      organizationId: request.organizationId,
      eventType: result.authorized
        ? "CONSENT_VERIFIED"
        : "CONSENT_DENIED",
      actorId: "SYSTEM_CONSENT_VERIFIER",
      occurredAt: now,
      outcome: result.authorized
        ? "SUCCESS"
        : "DENIED",
      reason: result.reason
    });

    return result;
  }

  /* ----------------------------------------------------------
     EVALUATE MATCHING CONSENT RECORDS
  ---------------------------------------------------------- */

  private evaluateRecords(
    records: ConsentRecord[],
    request: ConsentVerificationRequest,
    now: string
  ): ConsentVerificationResult {
    const denied = (
      reason: ConsentVerificationResult["reason"]
    ): ConsentVerificationResult => ({
      authorized: false,
      reason,
      authorizedDataCategories: [],
      verifiedAt: now
    });

    if (records.length === 0) {
      return denied("CONSENT_NOT_FOUND");
    }

    const currentTime = Date.parse(now);

    if (!Number.isFinite(currentTime)) {
      return denied("CONSENT_RECORD_INVALID");
    }

    const sorted = [...records].sort(
      (a, b) =>
        Date.parse(b.createdAt) -
        Date.parse(a.createdAt)
    );

    let sawExpired = false;
    let sawNotYetEffective = false;
    let sawPurposeMismatch = false;
    let sawScopeMismatch = false;
    let sawActionMismatch = false;

    for (const record of sorted) {
      if (!this.isValidStoredRecord(record)) {
        continue;
      }

      if (record.status === "REVOKED") {
        continue;
      }

      if (record.status === "SUPERSEDED") {
        continue;
      }

      if (record.status === "EXPIRED") {
        sawExpired = true;
        continue;
      }

      if (record.status === "PENDING") {
        sawNotYetEffective = true;
        continue;
      }

      if (record.status !== "ACTIVE") {
        continue;
      }

      if (
        record.recipient.organizationId !==
        request.organizationId
      ) {
        continue;
      }

      const startsAt = Date.parse(record.effectiveAt);
      const endsAt = Date.parse(record.expiresAt);

      if (
        currentTime < startsAt
      ) {
        sawNotYetEffective = true;
        continue;
      }

      if (
        currentTime >= endsAt
      ) {
        sawExpired = true;
        continue;
      }

      if (
        record.scope.purpose !== request.purpose
      ) {
        sawPurposeMismatch = true;
        continue;
      }

      const categoriesAllowed =
        request.requestedDataCategories.every(
          category =>
            record.scope.permittedDataCategories.includes(
              category
            )
        );

      if (!categoriesAllowed) {
        sawScopeMismatch = true;
        continue;
      }

      const actionsAllowed =
        request.requestedActions.every(
          action =>
            record.scope.permittedActions.includes(
              action
            )
        );

      if (!actionsAllowed) {
        sawActionMismatch = true;
        continue;
      }

      return {
        authorized: true,
        consentId: record.consentId,
        reason: "ACTIVE_CONSENT_FOUND",
        authorizedDataCategories: [
          ...request.requestedDataCategories
        ],
        verifiedAt: now
      };
    }

    if (sawExpired) {
      return denied("CONSENT_EXPIRED");
    }

    if (sawNotYetEffective) {
      return denied("CONSENT_NOT_YET_EFFECTIVE");
    }

    if (sawPurposeMismatch) {
      return denied("PURPOSE_MISMATCH");
    }

    if (sawScopeMismatch) {
      return denied("DATA_SCOPE_EXCEEDED");
    }

    if (sawActionMismatch) {
      return denied("ACTION_NOT_AUTHORIZED");
    }

    return denied("CONSENT_NOT_FOUND");
  }

  /* ----------------------------------------------------------
     REVOKE CONSENT
  ---------------------------------------------------------- */

  async revokeConsent(
    consentId: ConsentId,
    actorId: ConsentActorId,
    reason: string
  ): Promise<ConsentRecord> {
    if (
      !consentId.trim() ||
      !actorId.trim() ||
      !reason.trim()
    ) {
      throw new ConsentManagementError(
        "Consent identifier, actor, and reason are required.",
        "INVALID_REVOCATION_REQUEST"
      );
    }

    const record = await this.repository.findById(
      consentId
    );

    if (!record) {
      throw new ConsentManagementError(
        "Consent record was not found.",
        "CONSENT_NOT_FOUND"
      );
    }

    if (
      record.status === "REVOKED" ||
      record.status === "SUPERSEDED"
    ) {
      throw new ConsentManagementError(
        "Consent cannot be revoked in its current state.",
        "INVALID_CONSENT_TRANSITION"
      );
    }

    const now = this.clock.now();

    const updated: ConsentRecord = {
      ...record,
      status: "REVOKED",
      revocationAt: now,
      revokedBy: actorId,
      revocationReason: reason,
      updatedAt: now,
      version: record.version + 1
    };

    await this.repository.update(
      updated,
      record.version
    );

    await this.history.append({
      historyId: this.ids.generate(),
      consentId,
      memberId: record.memberId,
      eventType: "REVOKED",
      actorId,
      occurredAt: now,
      previousStatus: record.status,
      newStatus: "REVOKED",
      reason
    });

    await this.writeAudit({
      eventId: this.ids.generate(),
      consentId,
      memberId: record.memberId,
      organizationId: record.recipient.organizationId,
      eventType: "CONSENT_REVOKED",
      actorId,
      occurredAt: now,
      outcome: "SUCCESS",
      reason
    });

    return updated;
  }

  /* ----------------------------------------------------------
     EXPIRE CONSENT
  ---------------------------------------------------------- */

  async expireConsent(
    consentId: ConsentId
  ): Promise<ConsentRecord> {
    const record = await this.repository.findById(
      consentId
    );

    if (!record) {
      throw new ConsentManagementError(
        "Consent record was not found.",
        "CONSENT_NOT_FOUND"
      );
    }

    const now = this.clock.now();

    if (Date.parse(now) < Date.parse(record.expiresAt)) {
      throw new ConsentManagementError(
        "Consent has not reached its expiration date.",
        "CONSENT_NOT_EXPIRED"
      );
    }

    if (
      record.status === "REVOKED" ||
      record.status === "SUPERSEDED"
    ) {
      throw new ConsentManagementError(
        "Revoked or superseded consent cannot be expired.",
        "INVALID_CONSENT_TRANSITION"
      );
    }

    if (record.status === "EXPIRED") {
      return record;
    }

    const updated: ConsentRecord = {
      ...record,
      status: "EXPIRED",
      updatedAt: now,
      version: record.version + 1
    };

    await this.repository.update(
      updated,
      record.version
    );

    await this.history.append({
      historyId: this.ids.generate(),
      consentId,
      memberId: record.memberId,
      eventType: "EXPIRED",
      actorId: "SYSTEM_CONSENT_EXPIRATION",
      occurredAt: now,
      previousStatus: record.status,
      newStatus: "EXPIRED"
    });

    await this.writeAudit({
      eventId: this.ids.generate(),
      consentId,
      memberId: record.memberId,
      organizationId: record.recipient.organizationId,
      eventType: "CONSENT_EXPIRED",
      actorId: "SYSTEM_CONSENT_EXPIRATION",
      occurredAt: now,
      outcome: "SUCCESS"
    });

    return updated;
  }

  /* ----------------------------------------------------------
     RETRIEVE MEMBER CONSENTS
  ---------------------------------------------------------- */

  async getMemberConsents(
    memberId: MemberId
  ): Promise<ConsentRecord[]> {
    if (!memberId.trim()) {
      throw new ConsentManagementError(
        "Member identifier is required.",
        "INVALID_MEMBER_ID"
      );
    }

    return this.repository.findByMember(memberId);
  }

  /* ----------------------------------------------------------
     REQUEST VALIDATION
  ---------------------------------------------------------- */

  private validateRequest(
    request: ConsentRequest
  ): void {
    if (
      !request.memberId?.trim() ||
      !request.grantedBy?.trim() ||
      !request.recipient?.organizationId?.trim() ||
      !request.recipient?.organizationName?.trim() ||
      !request.scope?.description?.trim() ||
      !request.memberAcknowledgment
        ?.acknowledgmentReference?.trim()
    ) {
      throw new ConsentManagementError(
        "Required consent information is missing.",
        "INVALID_CONSENT_REQUEST"
      );
    }

    if (
      request.scope.permittedDataCategories.length === 0 ||
      request.scope.permittedActions.length === 0
    ) {
      throw new ConsentManagementError(
        "Consent must identify permitted data and actions.",
        "EMPTY_CONSENT_SCOPE"
      );
    }

    if (
      !request.memberAcknowledgment.acknowledgedAt ||
      !Number.isFinite(
        Date.parse(
          request.memberAcknowledgment.acknowledgedAt
        )
      )
    ) {
      throw new ConsentManagementError(
        "A valid acknowledgment timestamp is required.",
        "INVALID_ACKNOWLEDGMENT"
      );
    }
  }

  private validateVerificationRequest(
    request: ConsentVerificationRequest
  ): void {
    if (
      !request.memberId?.trim() ||
      !request.organizationId?.trim() ||
      request.requestedDataCategories.length === 0 ||
      request.requestedActions.length === 0
    ) {
      throw new ConsentManagementError(
        "Consent verification request is incomplete.",
        "INVALID_VERIFICATION_REQUEST"
      );
    }
  }

  private isValidStoredRecord(
    record: ConsentRecord
  ): boolean {
    return Boolean(
      record.consentId &&
      record.memberId &&
      record.recipient?.organizationId &&
      record.scope?.purpose &&
      record.scope?.permittedDataCategories &&
      record.scope?.permittedActions &&
      record.effectiveAt &&
      record.expiresAt &&
      record.version > 0 &&
      Number.isFinite(Date.parse(record.effectiveAt)) &&
      Number.isFinite(Date.parse(record.expiresAt)) &&
      Date.parse(record.expiresAt) >
        Date.parse(record.effectiveAt)
    );
  }

  /* ----------------------------------------------------------
     AUDIT WRITER
  ---------------------------------------------------------- */

  private async writeAudit(
    event: ConsentAuditEvent
  ): Promise<void> {
    try {
      await this.audit.record(event);
    } catch {
      throw new ConsentManagementError(
        "Consent audit operation failed.",
        "CONSENT_AUDIT_FAILURE"
      );
    }
  }
}

/* ============================================================
   8. INTEGRATION REQUIREMENTS
============================================================ */

/**
 * Before a provider referral or protected disclosure:
 *
 * 1. Authenticate the requesting actor.
 * 2. Authorize the actor through BenefitsAccessControl.
 * 3. Verify the member's identity and authority to consent.
 * 4. Verify any legal representative's authority when applicable.
 * 5. Call verifyConsent with the exact recipient, purpose,
 *    data categories, and requested actions.
 * 6. Enforce any additional statutory or program requirements.
 * 7. Disclose only the specifically authorized information.
 * 8. Record the actual disclosure in the audit system.
 *
 * Production implementation must additionally provide:
 * - Atomic repository transactions.
 * - Optimistic concurrency enforcement.
 * - Authenticated actor and representative validation.
 * - Consent withdrawal propagation to downstream systems.
 * - Revocation checks immediately before each disclosure.
 * - Tests for concurrent revocation and disclosure attempts.
 */

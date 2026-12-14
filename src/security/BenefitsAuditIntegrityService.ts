
/**
 * BEAST Public Benefits Modernization Engine
 *
 * File: src/security/BenefitsAuditIntegrityService.ts
 *
 * Purpose:
 * Create, preserve, and verify a tamper-evident audit trail
 * across benefits operations and security-sensitive activity.
 *
 * Architecture:
 * - Append-only audit events.
 * - SHA-256 event hashes.
 * - Previous-event hash linkage.
 * - Strict sequence enforcement.
 * - Chain integrity verification.
 * - Periodic integrity checkpoints.
 *
 * IMPORTANT:
 * Hash chaining detects many forms of tampering but does not
 * independently guarantee immutability or non-repudiation.
 */

 /* ============================================================
    1. AUDIT DOMAIN TYPES
 ============================================================ */

export type AuditEventId = string;
export type AuditActorId = string;
export type AuditResourceId = string;

export type AuditCategory =
  | "MEMBER"
  | "APPLICATION"
  | "ELIGIBILITY"
  | "DOCUMENT"
  | "CASE"
  | "PROVIDER"
  | "CONSENT"
  | "RESOURCE"
  | "OUTCOME"
  | "SECURITY"
  | "ENCRYPTION"
  | "ADMINISTRATION"
  | "SYSTEM";

export type AuditOutcome =
  | "SUCCESS"
  | "DENIED"
  | "FAILURE"
  | "PENDING";

export interface AuditEventInput {
  actorId: AuditActorId;
  actorRole: string;

  category: AuditCategory;
  action: string;

  resourceType: string;
  resourceId: AuditResourceId;

  tenantId: string;

  outcome: AuditOutcome;

  purpose?: string;
  reasonCode?: string;

  correlationId?: string;
  sourceSystem?: string;

  occurredAt: string;

  /**
   * Metadata must contain only approved, non-sensitive
   * operational information.
   *
   * Never place passwords, tokens, raw documents,
   * decrypted member information, or encryption keys here.
   */
  metadata?: Record<string, string | number | boolean | null>;
}

export interface AuditEvent extends AuditEventInput {
  eventId: AuditEventId;

  sequenceNumber: number;

  previousHash: string;

  eventHash: string;

  recordedAt: string;

  hashAlgorithm: "SHA-256";

  formatVersion: 1;
}

export interface AuditChainHead {
  tenantId: string;
  sequenceNumber: number;
  eventHash: string;
  updatedAt: string;
}

export interface AuditCheckpoint {
  checkpointId: string;
  tenantId: string;

  sequenceNumber: number;
  eventHash: string;

  createdAt: string;

  hashAlgorithm: "SHA-256";
}

export interface AuditIntegrityReport {
  tenantId: string;

  verified: boolean;

  eventsChecked: number;

  firstSequenceNumber: number;
  lastSequenceNumber: number;

  verifiedAt: string;

  failure?: {
    sequenceNumber?: number;
    eventId?: string;

    reason:
      | "SEQUENCE_GAP"
      | "PREVIOUS_HASH_MISMATCH"
      | "EVENT_HASH_MISMATCH"
      | "INVALID_EVENT"
      | "CHECKPOINT_MISMATCH"
      | "STORAGE_READ_FAILURE";
  };
}

/* ============================================================
   2. DEPENDENCY CONTRACTS
============================================================ */

export interface AuditEventRepository {
  /**
   * Returns the current head for the specified tenant.
   */
  getChainHead(
    tenantId: string
  ): Promise<AuditChainHead | null>;

  /**
   * Atomically appends an event only when the stored
   * sequence and previous hash match the expected values.
   *
   * This operation must use a database transaction or
   * equivalent concurrency-control mechanism.
   */
  appendAtomically(
    event: AuditEvent,
    expectedPreviousSequence: number,
    expectedPreviousHash: string
  ): Promise<void>;

  /**
   * Returns events in ascending sequence order.
   */
  getEvents(
    tenantId: string,
    fromSequence: number,
    toSequence?: number
  ): Promise<AuditEvent[]>;

  /**
   * Returns the highest recorded sequence number.
   */
  getLatestSequence(
    tenantId: string
  ): Promise<number>;
}

export interface AuditCheckpointRepository {
  save(checkpoint: AuditCheckpoint): Promise<void>;

  getLatest(
    tenantId: string
  ): Promise<AuditCheckpoint | null>;
}

export interface AuditHashProvider {
  sha256(value: Uint8Array): Promise<string>;
}

export interface AuditCodec {
  /**
   * Must produce deterministic canonical bytes.
   */
  canonicalize(value: unknown): Uint8Array;
}

export interface AuditClock {
  now(): string;
}

export interface AuditIdGenerator {
  generate(): string;
}

/* ============================================================
   3. ERRORS
============================================================ */

export class AuditIntegrityError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = "AuditIntegrityError";
  }
}

/* ============================================================
   4. CONFIGURATION
============================================================ */

export interface AuditIntegrityConfiguration {
  genesisHash: string;

  maximumBatchSize: number;

  requireCheckpoint: boolean;

  checkpointInterval: number;
}

/* ============================================================
   5. SERVICE CONTRACT
============================================================ */

export interface BenefitsAuditIntegrityService {
  recordEvent(
    input: AuditEventInput
  ): Promise<AuditEvent>;

  verifyChain(
    tenantId: string,
    fromSequence?: number
  ): Promise<AuditIntegrityReport>;

  createCheckpoint(
    tenantId: string
  ): Promise<AuditCheckpoint>;

  getAuditEvents(
    tenantId: string,
    fromSequence: number,
    toSequence?: number
  ): Promise<AuditEvent[]>;
}

/* ============================================================
   6. AUDIT INTEGRITY ENGINE
============================================================ */

export class BenefitsAuditIntegrityEngine
  implements BenefitsAuditIntegrityService {

  constructor(
    private readonly repository: AuditEventRepository,
    private readonly checkpoints: AuditCheckpointRepository,
    private readonly hashProvider: AuditHashProvider,
    private readonly codec: AuditCodec,
    private readonly clock: AuditClock,
    private readonly ids: AuditIdGenerator,
    private readonly configuration: AuditIntegrityConfiguration
  ) {
    this.validateConfiguration();
  }

  /* ----------------------------------------------------------
     RECORD AUDIT EVENT
  ---------------------------------------------------------- */

  async recordEvent(
    input: AuditEventInput
  ): Promise<AuditEvent> {
    this.validateInput(input);

    const previousHead =
      await this.repository.getChainHead(input.tenantId);

    const previousSequence =
      previousHead?.sequenceNumber ?? 0;

    const previousHash =
      previousHead?.eventHash ??
      this.configuration.genesisHash;

    if (
      previousHead &&
      previousHead.sequenceNumber <= 0
    ) {
      throw new AuditIntegrityError(
        "Stored audit chain head is invalid.",
        "INVALID_CHAIN_HEAD"
      );
    }

    const event: AuditEvent = {
      ...input,

      eventId: this.ids.generate(),

      sequenceNumber: previousSequence + 1,

      previousHash,

      eventHash: "",

      recordedAt: this.clock.now(),

      hashAlgorithm: "SHA-256",

      formatVersion: 1
    };

    event.eventHash = await this.calculateEventHash(event);

    /**
     * Atomic append is essential.
     *
     * If another process appends an event first, the
     * repository must reject this stale sequence/hash.
     *
     * The caller can retry by re-reading the chain head
     * and creating a new event.
     */
    await this.repository.appendAtomically(
      event,
      previousSequence,
      previousHash
    );

    return event;
  }

  /* ----------------------------------------------------------
     CALCULATE EVENT HASH
  ---------------------------------------------------------- */

  private async calculateEventHash(
    event: AuditEvent
  ): Promise<string> {
    const hashPayload = {
      formatVersion: event.formatVersion,

      hashAlgorithm: event.hashAlgorithm,

      eventId: event.eventId,

      sequenceNumber: event.sequenceNumber,

      previousHash: event.previousHash,

      actorId: event.actorId,
      actorRole: event.actorRole,

      category: event.category,
      action: event.action,

      resourceType: event.resourceType,
      resourceId: event.resourceId,

      tenantId: event.tenantId,

      outcome: event.outcome,

      purpose: event.purpose ?? null,
      reasonCode: event.reasonCode ?? null,

      correlationId: event.correlationId ?? null,
      sourceSystem: event.sourceSystem ?? null,

      occurredAt: event.occurredAt,
      recordedAt: event.recordedAt,

      metadata: event.metadata ?? {}
    };

    const canonicalBytes =
      this.codec.canonicalize(hashPayload);

    return this.hashProvider.sha256(canonicalBytes);
  }

  /* ----------------------------------------------------------
     VERIFY AUDIT CHAIN
  ---------------------------------------------------------- */

  async verifyChain(
    tenantId: string,
    fromSequence = 1
  ): Promise<AuditIntegrityReport> {
    if (!tenantId.trim()) {
      throw new AuditIntegrityError(
        "Tenant identifier is required.",
        "INVALID_TENANT_ID"
      );
    }

    if (
      !Number.isInteger(fromSequence) ||
      fromSequence < 1
    ) {
      throw new AuditIntegrityError(
        "Starting sequence must be a positive integer.",
        "INVALID_SEQUENCE"
      );
    }

    const verifiedAt = this.clock.now();

    let events: AuditEvent[];

    let latestSequence: number;

    try {
      latestSequence =
        await this.repository.getLatestSequence(tenantId);

      if (fromSequence > latestSequence + 1) {
        throw new AuditIntegrityError(
          "Requested verification range exceeds the audit chain.",
          "INVALID_VERIFICATION_RANGE"
        );
      }

      events = await this.repository.getEvents(
        tenantId,
        fromSequence
      );
    } catch (error) {
      if (error instanceof AuditIntegrityError) {
        throw error;
      }

      return this.failedReport(
        tenantId,
        verifiedAt,
        "STORAGE_READ_FAILURE"
      );
    }

    if (events.length === 0) {
      return {
        tenantId,
        verified: latestSequence === 0,
        eventsChecked: 0,
        firstSequenceNumber: fromSequence,
        lastSequenceNumber: fromSequence - 1,
        verifiedAt,
        ...(latestSequence !== 0
          ? {
              failure: {
                reason: "SEQUENCE_GAP" as const,
                sequenceNumber: fromSequence
              }
            }
          : {})
      };
    }

    const checkpoint =
      await this.checkpoints.getLatest(tenantId);

    let expectedPreviousHash: string;
    let expectedSequence: number;

    if (fromSequence === 1) {
      expectedPreviousHash =
        this.configuration.genesisHash;

      expectedSequence = 1;
    } else {
      const precedingEvents =
        await this.repository.getEvents(
          tenantId,
          fromSequence - 1,
          fromSequence - 1
        );

      if (
        precedingEvents.length !== 1 ||
        precedingEvents[0].sequenceNumber !==
          fromSequence - 1
      ) {
        return this.failedReport(
          tenantId,
          verifiedAt,
          "SEQUENCE_GAP",
          fromSequence
        );
      }

      expectedPreviousHash =
        precedingEvents[0].eventHash;

      expectedSequence = fromSequence;
    }

    let checked = 0;

    for (const event of events) {
      if (
        event.sequenceNumber !== expectedSequence
      ) {
        return this.failedReport(
          tenantId,
          verifiedAt,
          "SEQUENCE_GAP",
          expectedSequence,
          event.eventId,
          checked
        );
      }

      if (
        event.tenantId !== tenantId ||
        event.formatVersion !== 1 ||
        event.hashAlgorithm !== "SHA-256"
      ) {
        return this.failedReport(
          tenantId,
          verifiedAt,
          "INVALID_EVENT",
          event.sequenceNumber,
          event.eventId,
          checked
        );
      }

      if (
        event.previousHash !== expectedPreviousHash
      ) {
        return this.failedReport(
          tenantId,
          verifiedAt,
          "PREVIOUS_HASH_MISMATCH",
          event.sequenceNumber,
          event.eventId,
          checked
        );
      }

      const calculatedHash =
        await this.calculateEventHash(event);

      if (calculatedHash !== event.eventHash) {
        return this.failedReport(
          tenantId,
          verifiedAt,
          "EVENT_HASH_MISMATCH",
          event.sequenceNumber,
          event.eventId,
          checked
        );
      }

      expectedPreviousHash = event.eventHash;

      expectedSequence++;

      checked++;
    }

    /**
     * If the latest checkpoint falls within the verified
     * range, compare it against the corresponding event.
     */
    if (
      checkpoint &&
      checkpoint.sequenceNumber >= fromSequence &&
      checkpoint.sequenceNumber <=
        events[events.length - 1].sequenceNumber
    ) {
      const checkpointEvent = events.find(
        event =>
          event.sequenceNumber ===
          checkpoint.sequenceNumber
      );

      if (
        !checkpointEvent ||
        checkpointEvent.eventHash !== checkpoint.eventHash
      ) {
        return this.failedReport(
          tenantId,
          verifiedAt,
          "CHECKPOINT_MISMATCH",
          checkpoint.sequenceNumber,
          checkpointEvent?.eventId,
          checked
        );
      }
    }

    return {
      tenantId,
      verified: true,
      eventsChecked: checked,
      firstSequenceNumber: events[0].sequenceNumber,
      lastSequenceNumber:
        events[events.length - 1].sequenceNumber,
      verifiedAt
    };
  }

  /* ----------------------------------------------------------
     CREATE INTEGRITY CHECKPOINT
  ---------------------------------------------------------- */

  async createCheckpoint(
    tenantId: string
  ): Promise<AuditCheckpoint> {
    if (!tenantId.trim()) {
      throw new AuditIntegrityError(
        "Tenant identifier is required.",
        "INVALID_TENANT_ID"
      );
    }

    /**
     * Verify the full chain before trusting its current head.
     */
    const report = await this.verifyChain(tenantId, 1);

    if (!report.verified) {
      throw new AuditIntegrityError(
        "Cannot checkpoint an unverified audit chain.",
        "AUDIT_CHAIN_VERIFICATION_FAILED"
      );
    }

    const head = await this.repository.getChainHead(
      tenantId
    );

    if (!head || head.sequenceNumber === 0) {
      throw new AuditIntegrityError(
        "No audit events are available for checkpointing.",
        "EMPTY_AUDIT_CHAIN"
      );
    }

    const checkpoint: AuditCheckpoint = {
      checkpointId: this.ids.generate(),

      tenantId,

      sequenceNumber: head.sequenceNumber,

      eventHash: head.eventHash,

      createdAt: this.clock.now(),

      hashAlgorithm: "SHA-256"
    };

    await this.checkpoints.save(checkpoint);

    return checkpoint;
  }

  /* ----------------------------------------------------------
     RETRIEVE AUDIT EVENTS
  ---------------------------------------------------------- */

  async getAuditEvents(
    tenantId: string,
    fromSequence: number,
    toSequence?: number
  ): Promise<AuditEvent[]> {
    if (
      !tenantId.trim() ||
      !Number.isInteger(fromSequence) ||
      fromSequence < 1
    ) {
      throw new AuditIntegrityError(
        "Invalid audit retrieval request.",
        "INVALID_AUDIT_QUERY"
      );
    }

    if (
      toSequence !== undefined &&
      (
        !Number.isInteger(toSequence) ||
        toSequence < fromSequence
      )
    ) {
      throw new AuditIntegrityError(
        "Audit query range is invalid.",
        "INVALID_AUDIT_RANGE"
      );
    }

    const events = await this.repository.getEvents(
      tenantId,
      fromSequence,
      toSequence
    );

    if (
      events.length >
      this.configuration.maximumBatchSize
    ) {
      throw new AuditIntegrityError(
        "Audit retrieval exceeds the configured batch limit.",
        "AUDIT_BATCH_LIMIT_EXCEEDED"
      );
    }

    return events;
  }

  /* ----------------------------------------------------------
     INPUT VALIDATION
  ---------------------------------------------------------- */

  private validateInput(
    input: AuditEventInput
  ): void {
    const required = [
      input.actorId,
      input.actorRole,
      input.action,
      input.resourceType,
      input.resourceId,
      input.tenantId,
      input.occurredAt
    ];

    if (
      required.some(
        value =>
          typeof value !== "string" ||
          value.trim().length === 0
      )
    ) {
      throw new AuditIntegrityError(
        "Required audit fields are missing.",
        "INVALID_AUDIT_EVENT"
      );
    }

    if (!Number.isFinite(Date.parse(input.occurredAt))) {
      throw new AuditIntegrityError(
        "Audit occurrence timestamp is invalid.",
        "INVALID_AUDIT_TIMESTAMP"
      );
    }

    if (
      input.metadata &&
      Object.values(input.metadata).some(
        value =>
          typeof value === "string" &&
          value.length > 1000
      )
    ) {
      throw new AuditIntegrityError(
        "Audit metadata exceeds the allowed value length.",
        "AUDIT_METADATA_LIMIT_EXCEEDED"
      );
    }
  }

  /* ----------------------------------------------------------
     FAILURE REPORT
  ---------------------------------------------------------- */

  private failedReport(
    tenantId: string,
    verifiedAt: string,
    reason: NonNullable<
      AuditIntegrityReport["failure"]
    >["reason"],
    sequenceNumber?: number,
    eventId?: string,
    eventsChecked = 0
  ): AuditIntegrityReport {
    return {
      tenantId,
      verified: false,
      eventsChecked,
      firstSequenceNumber: sequenceNumber ?? 0,
      lastSequenceNumber:
        sequenceNumber !== undefined
          ? sequenceNumber - 1
          : 0,
      verifiedAt,
      failure: {
        sequenceNumber,
        eventId,
        reason
      }
    };
  }

  /* ----------------------------------------------------------
     CONFIGURATION VALIDATION
  ---------------------------------------------------------- */

  private validateConfiguration(): void {
    if (
      !this.configuration.genesisHash.trim()
    ) {
      throw new AuditIntegrityError(
        "A genesis hash is required.",
        "MISSING_GENESIS_HASH"
      );
    }

    if (
      !Number.isInteger(
        this.configuration.maximumBatchSize
      ) ||
      this.configuration.maximumBatchSize <= 0
    ) {
      throw new AuditIntegrityError(
        "Maximum batch size must be positive.",
        "INVALID_BATCH_CONFIGURATION"
      );
    }

    if (
      !Number.isInteger(
        this.configuration.checkpointInterval
      ) ||
      this.configuration.checkpointInterval <= 0
    ) {
      throw new AuditIntegrityError(
        "Checkpoint interval must be positive.",
        "INVALID_CHECKPOINT_CONFIGURATION"
      );
    }
  }
}

/* ============================================================
   7. PRODUCTION IMPLEMENTATION REQUIREMENTS
============================================================ */

/**
 * REQUIRED BEFORE PRODUCTION:
 *
 * 1. Implement appendAtomically using database transactions,
 *    unique tenant/sequence constraints, and compare-and-swap.
 *
 * 2. Store audit events in append-only storage with restricted
 *    update and deletion permissions.
 *
 * 3. Protect checkpoints independently from the primary
 *    audit database.
 *
 * 4. Periodically export signed or independently anchored
 *    checkpoints to protected storage.
 *
 * 5. Use a vetted SHA-256 implementation.
 *
 * 6. Use deterministic canonical serialization.
 *
 * 7. Never place plaintext sensitive information in metadata.
 *
 * 8. Enforce authorization before allowing audit retrieval.
 *
 * 9. Monitor failed verification and storage errors.
 *
 * 10. Test concurrent writes, event deletion, event alteration,
 *     reordering, missing events, and checkpoint tampering.
 *
 * 11. Define retention and legal-hold policies.
 *
 * 12. Ensure audit records cannot be silently rewritten by
 *     ordinary application or administrative accounts.
 */

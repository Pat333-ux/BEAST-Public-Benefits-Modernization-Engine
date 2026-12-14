
/**
 * BEAST 3.0
 * PUBLIC BENEFITS MODERNIZATION ENGINE
 *
 * Module 004
 * File: DocumentVerificationEngine.ts
 * Version: 1.0.0
 *
 * Document intake, evidence verification,
 * cryptographic integrity, duplicate detection,
 * expiration tracking and review workflows.
 *
 * No document is automatically considered authentic
 * solely because its integrity hash is valid.
 */

import {
  UUID,
  ISODate,
  ReviewStatus,
  BenefitDocument,
  EligibilityEvidence,
  BenefitsEngineEvent,
} from "../domain/PublicBenefitsCore";

// ------------------------------------------
// 1. ENGINE CONFIGURATION
// ------------------------------------------

export const DOCUMENT_ENGINE_CONFIG = {
  engineId: "BEAST-DOCUMENT-VERIFICATION",
  version: "1.0.0",
  integrityHashing: true,
  duplicateDetection: true,
  expirationMonitoring: true,
  automaticAuthenticityDetermination: false,
  humanVerificationRequired: true,
} as const;

// ------------------------------------------
// 2. DOCUMENT CLASSIFICATION
// ------------------------------------------

export type DocumentCategory =
  | "IDENTITY"
  | "INCOME"
  | "RESIDENCY"
  | "HOUSEHOLD"
  | "EMPLOYMENT"
  | "DISABILITY"
  | "HEALTHCARE"
  | "EDUCATION"
  | "OTHER";

export interface DocumentTypeDefinition {
  documentType: string;

  category: DocumentCategory;

  acceptedMimeTypes: string[];

  maximumSizeBytes: number;

  expirationApplicable: boolean;

  verificationRequired: boolean;
}

// ------------------------------------------
// 3. DOCUMENT INTAKE
// ------------------------------------------

export interface DocumentIntakeRequest {
  memberId: UUID;

  applicationId: UUID;

  documentType: string;

  fileName: string;

  mimeType: string;

  sizeBytes: number;

  storageReference: string;

  contentHash: string;

  uploadedAt: ISODate;

  expirationDate?: ISODate;
}

export interface DocumentIntakeResult {
  accepted: boolean;

  documentId?: UUID;

  duplicateOf?: UUID;

  errors: string[];

  receivedAt: ISODate;
}

// ------------------------------------------
// 4. DOCUMENT REGISTRY
// ------------------------------------------

export interface DocumentRepository {
  findById(
    documentId: UUID
  ): Promise<BenefitDocument | undefined>;

  findByMember(
    memberId: UUID
  ): Promise<BenefitDocument[]>;

  findByHash(
    memberId: UUID,
    contentHash: string
  ): Promise<BenefitDocument | undefined>;

  save(
    document: BenefitDocument
  ): Promise<void>;
}

// ------------------------------------------
// 5. DOCUMENT TYPE REGISTRY
// ------------------------------------------

export interface DocumentTypeRegistry {
  findType(
    documentType: string
  ): Promise<DocumentTypeDefinition | undefined>;
}

// ------------------------------------------
// 6. EVIDENCE REPOSITORY
// ------------------------------------------

export interface DocumentEvidenceRepository {
  save(
    evidence: EligibilityEvidence
  ): Promise<void>;

  findByDocument(
    documentId: UUID
  ): Promise<EligibilityEvidence[]>;
}

// ------------------------------------------
// 7. AUDIT CONTRACT
// ------------------------------------------

export interface DocumentAuditRecord {
  auditId: UUID;

  documentId: UUID;

  actorId: UUID;

  action:
    | "UPLOADED"
    | "VERIFIED"
    | "REJECTED"
    | "REVIEW_REQUESTED"
    | "EXPIRED"
    | "REPLACED";

  previousStatus?: ReviewStatus;

  currentStatus: ReviewStatus;

  timestamp: ISODate;

  reason: string;

  integrityHash: string;
}

export interface DocumentAuditRepository {
  save(
    record: DocumentAuditRecord
  ): Promise<void>;
}

// ------------------------------------------
// 8. ENGINE DEPENDENCIES
// ------------------------------------------

export interface DocumentClock {
  now(): ISODate;
}

export interface DocumentIdGenerator {
  generate(): UUID;
}

export interface DocumentEventPublisher {
  publish(event: BenefitsEngineEvent): Promise<void>;
}

// ------------------------------------------
// 9. INTAKE ENGINE
// ------------------------------------------

export class DocumentVerificationEngine {

  constructor(
    private readonly documents: DocumentRepository,
    private readonly types: DocumentTypeRegistry,
    private readonly evidence: DocumentEvidenceRepository,
    private readonly audits: DocumentAuditRepository,
    private readonly events: DocumentEventPublisher,
    private readonly clock: DocumentClock,
    private readonly ids: DocumentIdGenerator
  ) {}

  // ----------------------------------------
  // DOCUMENT INTAKE
  // ----------------------------------------

  async receiveDocument(
    request: DocumentIntakeRequest
  ): Promise<DocumentIntakeResult> {

    const errors: string[] = [];

    const receivedAt = this.clock.now();

    if (!request.memberId) {
      errors.push("Member ID required.");
    }

    if (!request.applicationId) {
      errors.push("Application ID required.");
    }

    if (!request.fileName.trim()) {
      errors.push("File name required.");
    }

    if (!request.storageReference.trim()) {
      errors.push("Storage reference required.");
    }

    if (
      !/^[a-f0-9]{64}$/i.test(request.contentHash)
    ) {
      errors.push("Invalid SHA-256 fingerprint.");
    }

    if (
      !Number.isFinite(request.sizeBytes) ||
      request.sizeBytes <= 0
    ) {
      errors.push("Invalid document size.");
    }

    if (errors.length > 0) {
      return {
        accepted: false,
        errors,
        receivedAt,
      };
    }

    const definition = await this.types.findType(
      request.documentType
    );

    if (!definition) {
      return {
        accepted: false,
        errors: ["Unsupported document type."],
        receivedAt,
      };
    }

    if (
      !definition.acceptedMimeTypes.includes(
        request.mimeType
      )
    ) {
      return {
        accepted: false,
        errors: ["Unsupported document format."],
        receivedAt,
      };
    }

    if (
      request.sizeBytes >
      definition.maximumSizeBytes
    ) {
      return {
        accepted: false,
        errors: ["Document exceeds permitted size."],
        receivedAt,
      };
    }

    if (
      request.expirationDate &&
      request.expirationDate < receivedAt
    ) {
      return {
        accepted: false,
        errors: ["Expired documents require review."],
        receivedAt,
      };
    }

    // Duplicate detection is scoped to the member.

    const duplicate = await this.documents.findByHash(
      request.memberId,
      request.contentHash
    );

    if (duplicate) {
      return {
        accepted: false,
        duplicateOf: duplicate.documentId,
        errors: [
          "Identical document content already exists."
        ],
        receivedAt,
      };
    }

    const documentId = this.ids.generate();

    const document: BenefitDocument = {
      documentId,
      memberId: request.memberId,
      applicationId: request.applicationId,
      documentType: request.documentType,
      storageReference: request.storageReference,
      uploadedAt: receivedAt,
      reviewStatus: "NOT_REVIEWED",
      expirationDate: request.expirationDate,
      integrityHash: request.contentHash.toLowerCase(),
    };

    await this.documents.save(document);

    await this.recordAudit({
      documentId,
      actorId: "SYSTEM",
      action: "UPLOADED",
      currentStatus: "NOT_REVIEWED",
      reason: "Document received and registered.",
      integrityHash: document.integrityHash!,
    });

    await this.publishDocumentEvent(
      document,
      "DOCUMENT_RECEIVED"
    );

    return {
      accepted: true,
      documentId,
      errors: [],
      receivedAt,
    };
  }

  // ----------------------------------------
  // DOCUMENT VERIFICATION
  // ----------------------------------------

  async verifyDocument(
    documentId: UUID,
    reviewerId: UUID,
    verified: boolean,
    reason: string
  ): Promise<BenefitDocument> {

    const document = await this.documents.findById(
      documentId
    );

    if (!document) {
      throw new Error("Document not found.");
    }

    if (!reviewerId || !reason.trim()) {
      throw new Error(
        "Reviewer identity and review reason required."
      );
    }

    if (
      document.reviewStatus === "VERIFIED" ||
      document.reviewStatus === "REJECTED"
    ) {
      throw new Error(
        "Document already has a completed review."
      );
    }

    const previousStatus = document.reviewStatus;

    document.reviewStatus = verified
      ? "VERIFIED"
      : "REJECTED";

    document.reviewedBy = reviewerId;
    document.reviewedAt = this.clock.now();

    await this.documents.save(document);

    await this.recordAudit({
      documentId,
      actorId: reviewerId,
      action: verified ? "VERIFIED" : "REJECTED",
      previousStatus,
      currentStatus: document.reviewStatus,
      reason,
      integrityHash: document.integrityHash ?? "",
    });

    await this.publishDocumentEvent(
      document,
      verified
        ? "DOCUMENT_VERIFIED"
        : "DOCUMENT_REJECTED",
      reviewerId
    );

    return document;
  }

  // ----------------------------------------
  // EVIDENCE MAPPING
  // ----------------------------------------

  async createEligibilityEvidence(
    documentId: UUID,
    evidenceType: EligibilityEvidence["evidenceType"],
    reviewerId: UUID
  ): Promise<EligibilityEvidence> {

    const document = await this.documents.findById(
      documentId
    );

    if (!document) {
      throw new Error("Document not found.");
    }

    if (document.reviewStatus !== "VERIFIED") {
      throw new Error(
        "Only verified documents can support verified evidence."
      );
    }

    if (!document.reviewedAt || !document.reviewedBy) {
      throw new Error(
        "Verification audit information is incomplete."
      );
    }

    const record: EligibilityEvidence = {
      evidenceId: this.ids.generate(),
      applicationId: document.applicationId,
      evidenceType,
      source: "BEAST_DOCUMENT_VERIFICATION",
      documentReference: documentId,
      verificationStatus: "VERIFIED",
      verifiedBy: reviewerId,
      verifiedAt: this.clock.now(),
    };

    await this.evidence.save(record);

    return record;
  }

  // ----------------------------------------
  // REQUEST ADDITIONAL REVIEW
  // ----------------------------------------

  async requestReview(
    documentId: UUID,
    reviewerId: UUID,
    reason: string
  ): Promise<BenefitDocument> {

    const document = await this.documents.findById(
      documentId
    );

    if (!document) {
      throw new Error("Document not found.");
    }

    if (!reason.trim()) {
      throw new Error("Review reason required.");
    }

    const previousStatus = document.reviewStatus;

    document.reviewStatus = "REQUIRES_CLARIFICATION";

    await this.documents.save(document);

    await this.recordAudit({
      documentId,
      actorId: reviewerId,
      action: "REVIEW_REQUESTED",
      previousStatus,
      currentStatus: document.reviewStatus,
      reason,
      integrityHash: document.integrityHash ?? "",
    });

    return document;
  }

  // ----------------------------------------
  // EXPIRATION MONITORING
  // ----------------------------------------

  async findExpiredDocuments(): Promise<BenefitDocument[]> {

    const currentDate = this.clock.now();

    const expired: BenefitDocument[] = [];

    // Repository implementation must provide a complete
    // member/document inventory for production use.
    //
    // This method is expanded through the expiration
    // repository adapter in the infrastructure layer.

    return expired.filter(
      document =>
        document.expirationDate !== undefined &&
        document.expirationDate < currentDate
    );
  }

  // ----------------------------------------
  // DOCUMENT AUDIT
  // ----------------------------------------

  private async recordAudit(
    input: Omit<
      DocumentAuditRecord,
      "auditId" | "timestamp"
    >
  ): Promise<void> {

    await this.audits.save({
      ...input,
      auditId: this.ids.generate(),
      timestamp: this.clock.now(),
    });
  }

  // ----------------------------------------
  // EVENT GENERATION
  // ----------------------------------------

  private async publishDocumentEvent(
    document: BenefitDocument,
    eventName: string,
    actorId: UUID = "SYSTEM"
  ): Promise<void> {

    const event: BenefitsEngineEvent = {
      eventId: this.ids.generate(),
      eventName,
      sourceModule: DOCUMENT_ENGINE_CONFIG.engineId,
      targetModule: "BEAST-BENEFITS-WORKFLOW",
      entityId: document.documentId,
      correlationId: this.ids.generate(),
      timestamp: this.clock.now(),
      payload: {
        documentId: document.documentId,
        memberId: document.memberId,
        applicationId: document.applicationId,
        reviewStatus: document.reviewStatus,
        actorId,
      },
    };

    await this.events.publish(event);
  }
}

// ------------------------------------------
// 10. PUBLIC EXPORT
// ------------------------------------------

export const DocumentVerification = {
  config: DOCUMENT_ENGINE_CONFIG,
};

export default DocumentVerificationEngine;

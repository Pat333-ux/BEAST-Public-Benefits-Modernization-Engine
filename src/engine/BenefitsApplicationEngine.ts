
/**
 * BEAST 3.0
 * PUBLIC BENEFITS MODERNIZATION ENGINE
 *
 * Module 002
 * File: BenefitsApplicationEngine.ts
 * Version: 1.0.0
 *
 * Application intake, validation, lifecycle management,
 * document tracking, workflow routing and audit events.
 */

import {
  UUID,
  ISODate,
  ApplicationStatus,
  BenefitApplication,
  BenefitProgram,
  BenefitsEngineEvent,
  validateApplication,
} from "../domain/PublicBenefitsCore";

// ------------------------------------------
// 1. ENGINE CONFIGURATION
// ------------------------------------------

export const APPLICATION_ENGINE_CONFIG = {
  engineId: "BEAST-BENEFITS-APPLICATION-ENGINE",
  version: "1.0.0",
  duplicateDetection: true,
  documentTracking: true,
  automatedEligibilityDetermination: false,
  humanReviewRequired: true,
} as const;

// ------------------------------------------
// 2. ENGINE RESULT CONTRACT
// ------------------------------------------

export interface EngineResult<T> {
  success: boolean;
  data?: T;
  errors: string[];
  timestamp: ISODate;
  correlationId: UUID;
}

// ------------------------------------------
// 3. APPLICATION REQUIREMENTS
// ------------------------------------------

export interface ApplicationRequirements {
  programId: UUID;
  requiredDocuments: string[];
  minimumHouseholdSize: number;
  active: boolean;
}

export interface ApplicationSubmission {
  application: BenefitApplication;
  requirements: ApplicationRequirements;
}

// ------------------------------------------
// 4. APPLICATION PROCESSING RECORD
// ------------------------------------------

export interface ApplicationProcessingRecord {
  processingId: UUID;
  applicationId: UUID;
  previousStatus?: ApplicationStatus;
  currentStatus: ApplicationStatus;
  processingStage: string;
  processingNotes: string[];
  timestamp: ISODate;
  correlationId: UUID;
}

// ------------------------------------------
// 5. APPLICATION STORAGE CONTRACT
// ------------------------------------------

export interface ApplicationRepository {
  findById(
    applicationId: UUID
  ): Promise<BenefitApplication | undefined>;

  findByMemberAndProgram(
    memberId: UUID,
    programId: UUID
  ): Promise<BenefitApplication[]>;

  save(
    application: BenefitApplication
  ): Promise<void>;
}

// ------------------------------------------
// 6. PROGRAM REGISTRY CONTRACT
// ------------------------------------------

export interface ProgramRegistry {
  findProgram(
    programId: UUID
  ): Promise<BenefitProgram | undefined>;
}

// ------------------------------------------
// 7. EVENT PUBLISHER CONTRACT
// ------------------------------------------

export interface ApplicationEventPublisher {
  publish(
    event: BenefitsEngineEvent
  ): Promise<void>;
}

// ------------------------------------------
// 8. CLOCK AND ID PROVIDERS
// ------------------------------------------

export interface EngineClock {
  now(): ISODate;
}

export interface IdGenerator {
  generate(): UUID;
}

// ------------------------------------------
// 9. APPLICATION STATUS TRANSITIONS
// ------------------------------------------

const ALLOWED_TRANSITIONS: Record<
  ApplicationStatus,
  ApplicationStatus[]
> = {
  DRAFT: ["SUBMITTED", "WITHDRAWN"],
  SUBMITTED: [
    "UNDER_REVIEW",
    "DOCUMENTATION_REQUIRED",
    "WITHDRAWN",
  ],
  UNDER_REVIEW: [
    "DOCUMENTATION_REQUIRED",
    "PENDING_AGENCY_DECISION",
    "WITHDRAWN",
  ],
  DOCUMENTATION_REQUIRED: [
    "SUBMITTED",
    "UNDER_REVIEW",
    "WITHDRAWN",
  ],
  PENDING_AGENCY_DECISION: [
    "APPROVED",
    "DENIED",
    "DOCUMENTATION_REQUIRED",
  ],
  APPROVED: ["CLOSED"],
  DENIED: ["CLOSED"],
  WITHDRAWN: ["CLOSED"],
  CLOSED: [],
};

// ------------------------------------------
// 10. ENGINE IMPLEMENTATION
// ------------------------------------------

export class BenefitsApplicationEngine {
  constructor(
    private readonly repository: ApplicationRepository,
    private readonly programs: ProgramRegistry,
    private readonly events: ApplicationEventPublisher,
    private readonly clock: EngineClock,
    private readonly ids: IdGenerator
  ) {}

  // ----------------------------------------
  // APPLICATION INTAKE
  // ----------------------------------------

  async submitApplication(
    submission: ApplicationSubmission
  ): Promise<EngineResult<ApplicationProcessingRecord>> {

    const correlationId = this.ids.generate();
    const application = submission.application;
    const timestamp = this.clock.now();

    const errors = validateApplication(application);

    if (errors.length > 0) {
      return this.failure(
        errors,
        correlationId
      );
    }

    const program = await this.programs.findProgram(
      application.programId
    );

    if (!program || !program.active) {
      return this.failure(
        ["Benefit program is unavailable or inactive."],
        correlationId
      );
    }

    if (
      submission.requirements.programId !==
      application.programId
    ) {
      return this.failure(
        ["Program requirements do not match application."],
        correlationId
      );
    }

    if (!submission.requirements.active) {
      return this.failure(
        ["Application requirements are inactive."],
        correlationId
      );
    }

    if (
      application.householdInformation.householdSize <
      submission.requirements.minimumHouseholdSize
    ) {
      return this.failure(
        ["Household information requires correction."],
        correlationId
      );
    }

    // Prevent duplicate active submissions.

    if (APPLICATION_ENGINE_CONFIG.duplicateDetection) {
      const existing =
        await this.repository.findByMemberAndProgram(
          application.memberId,
          application.programId
        );

      const duplicate = existing.some(
        item =>
          item.applicationId !== application.applicationId &&
          !["DENIED", "WITHDRAWN", "CLOSED"].includes(
            item.status
          )
      );

      if (duplicate) {
        return this.failure(
          ["An active application already exists for this program."],
          correlationId
        );
      }
    }

    // Verify application identifier uniqueness.

    const existingApplication =
      await this.repository.findById(
        application.applicationId
      );

    if (existingApplication) {
      return this.failure(
        ["Application identifier already exists."],
        correlationId
      );
    }

    // Identify missing documentation.

    const missingDocuments =
      submission.requirements.requiredDocuments.filter(
        required =>
          !application.submittedDocuments.some(
            documentId => documentId === required
          )
      );

    application.missingDocuments = missingDocuments;

    application.status =
      missingDocuments.length > 0
        ? "DOCUMENTATION_REQUIRED"
        : "SUBMITTED";

    application.submissionDate = timestamp;
    application.updatedAt = timestamp;

    await this.repository.save(application);

    const record: ApplicationProcessingRecord = {
      processingId: this.ids.generate(),
      applicationId: application.applicationId,
      previousStatus: "DRAFT",
      currentStatus: application.status,
      processingStage: "APPLICATION_INTAKE",
      processingNotes: [
        "Application passed structural validation.",
        "Program availability verified.",
        missingDocuments.length > 0
          ? "Additional documentation required."
          : "Required document references present.",
      ],
      timestamp,
      correlationId,
    };

    await this.publishEvent(
      application,
      "APPLICATION_SUBMITTED",
      correlationId,
      timestamp
    );

    return {
      success: true,
      data: record,
      errors: [],
      timestamp,
      correlationId,
    };
  }

  // ----------------------------------------
  // STATUS TRANSITION
  // ----------------------------------------

  async transitionApplication(
    applicationId: UUID,
    nextStatus: ApplicationStatus,
    actorId: UUID,
    reason: string
  ): Promise<EngineResult<ApplicationProcessingRecord>> {

    const correlationId = this.ids.generate();
    const timestamp = this.clock.now();

    const application =
      await this.repository.findById(applicationId);

    if (!application) {
      return this.failure(
        ["Application not found."],
        correlationId
      );
    }

    const previousStatus = application.status;

    const allowed =
      ALLOWED_TRANSITIONS[previousStatus];

    if (!allowed.includes(nextStatus)) {
      return this.failure(
        [
          `Invalid transition: ${previousStatus} -> ${nextStatus}`,
        ],
        correlationId
      );
    }

    // Agency determinations require an authorized
    // decision record, not an ordinary workflow update.

    if (
      ["APPROVED", "DENIED"].includes(nextStatus)
    ) {
      return this.failure(
        [
          "Final benefit determinations must be recorded through the authorized agency decision integration.",
        ],
        correlationId
      );
    }

    if (
      nextStatus === "PENDING_AGENCY_DECISION" &&
      application.missingDocuments.length > 0
    ) {
      return this.failure(
        ["Outstanding documents prevent agency routing."],
        correlationId
      );
    }

    application.status = nextStatus;
    application.updatedAt = timestamp;

    await this.repository.save(application);

    const record: ApplicationProcessingRecord = {
      processingId: this.ids.generate(),
      applicationId,
      previousStatus,
      currentStatus: nextStatus,
      processingStage: "LIFECYCLE_TRANSITION",
      processingNotes: [reason],
      timestamp,
      correlationId,
    };

    await this.publishEvent(
      application,
      "APPLICATION_STATUS_CHANGED",
      correlationId,
      timestamp,
      actorId
    );

    return {
      success: true,
      data: record,
      errors: [],
      timestamp,
      correlationId,
    };
  }

  // ----------------------------------------
  // DOCUMENT COMPLETION
  // ----------------------------------------

  async updateMissingDocuments(
    applicationId: UUID,
    missingDocuments: string[]
  ): Promise<EngineResult<BenefitApplication>> {

    const correlationId = this.ids.generate();
    const timestamp = this.clock.now();

    const application =
      await this.repository.findById(applicationId);

    if (!application) {
      return this.failure(
        ["Application not found."],
        correlationId
      );
    }

    application.missingDocuments = [
      ...new Set(missingDocuments),
    ];

    application.updatedAt = timestamp;

    if (
      application.status === "DOCUMENTATION_REQUIRED" &&
      application.missingDocuments.length === 0
    ) {
      application.status = "SUBMITTED";
    }

    await this.repository.save(application);

    return {
      success: true,
      data: application,
      errors: [],
      timestamp,
      correlationId,
    };
  }

  // ----------------------------------------
  // EVENT GENERATION
  // ----------------------------------------

  private async publishEvent(
    application: BenefitApplication,
    eventName: string,
    correlationId: UUID,
    timestamp: ISODate,
    actorId: UUID = "SYSTEM"
  ): Promise<void> {

    const event: BenefitsEngineEvent = {
      eventId: this.ids.generate(),
      eventName,
      sourceModule: APPLICATION_ENGINE_CONFIG.engineId,
      targetModule: "BEAST-BENEFITS-WORKFLOW",
      entityId: application.applicationId,
      correlationId,
      timestamp,
      payload: {
        applicationId: application.applicationId,
        memberId: application.memberId,
        programId: application.programId,
        status: application.status,
        actorId,
      },
    };

    await this.events.publish(event);
  }

  // ----------------------------------------
  // STANDARDIZED FAILURE RESPONSE
  // ----------------------------------------

  private failure<T>(
    errors: string[],
    correlationId: UUID
  ): EngineResult<T> {

    return {
      success: false,
      errors,
      timestamp: this.clock.now(),
      correlationId,
    };
  }
}

// ------------------------------------------
// 11. PUBLIC EXPORTS
// ------------------------------------------

export {
  ALLOWED_TRANSITIONS,
};

export default BenefitsApplicationEngine;

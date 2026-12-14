
import {
  UUID,
  ISODate,
  BenefitCategory
} from "../domain/PublicBenefitsCore";

/* =========================================================
   BENEFITS OUTCOME MEASUREMENT ENGINE
   ========================================================= */

export type OutcomeStatus =
  | "IDENTIFIED"
  | "IN_PROGRESS"
  | "SERVICE_CONNECTED"
  | "SERVICE_DELIVERED"
  | "OUTCOME_REPORTED"
  | "OUTCOME_VERIFIED"
  | "UNABLE_TO_VERIFY"
  | "CLOSED";

export type OutcomeType =
  | "HOUSING_STABILITY"
  | "FOOD_SECURITY"
  | "HEALTHCARE_ACCESS"
  | "TRANSPORTATION_ACCESS"
  | "EMPLOYMENT"
  | "EDUCATION"
  | "CHILDCARE_ACCESS"
  | "INCOME_STABILITY"
  | "CASE_RESOLUTION"
  | "OTHER";

export type VerificationMethod =
  | "AUTHORIZED_PROVIDER_CONFIRMATION"
  | "AUTHORIZED_AGENCY_RECORD"
  | "MEMBER_CONFIRMATION"
  | "DOCUMENT_REVIEW"
  | "AUTHORIZED_SYSTEM_INTEGRATION"
  | "OTHER";

export interface OutcomeIndicator {
  indicatorId: UUID;
  name: string;
  description: string;
  outcomeType: OutcomeType;
  unit: string;
  higherIsBetter: boolean;
  targetValue?: number;
}

export interface MemberOutcomeRecord {
  outcomeId: UUID;
  memberId: UUID;
  caseId?: UUID;
  allocationId?: UUID;
  referralId?: UUID;
  category: BenefitCategory;
  outcomeType: OutcomeType;
  indicatorId: UUID;
  baselineValue?: number;
  measuredValue?: number;
  targetValue?: number;
  unit: string;
  status: OutcomeStatus;
  identifiedAt: ISODate;
  reportedAt?: ISODate;
  verifiedAt?: ISODate;
  verificationMethod?: VerificationMethod;
  verificationReference?: string;
  measurementNotes?: string;
  nextReviewAt?: ISODate;
}

export interface OutcomeEvidence {
  evidenceId: UUID;
  outcomeId: UUID;
  submittedBy: UUID;
  verificationMethod: VerificationMethod;
  reference: string;
  verified: boolean;
  reviewedBy?: UUID;
  reviewedAt?: ISODate;
  createdAt: ISODate;
}

export interface OutcomeMeasurementEvent {
  eventId: UUID;
  outcomeId: UUID;
  memberId: UUID;
  previousStatus?: OutcomeStatus;
  newStatus: OutcomeStatus;
  actorId: UUID;
  timestamp: ISODate;
  explanation: string;
}

export interface OutcomeAggregate {
  outcomeType: OutcomeType;
  totalRecords: number;
  verifiedOutcomes: number;
  reportedOutcomes: number;
  unableToVerify: number;
  verificationRate: number;
  averageBaseline?: number;
  averageMeasuredValue?: number;
  averageChange?: number;
  reportingPeriod: {
    from: ISODate;
    to: ISODate;
  };
}

export interface OutcomeRepository {
  findById(outcomeId: UUID): Promise<MemberOutcomeRecord | null>;
  findByMemberId(memberId: UUID): Promise<MemberOutcomeRecord[]>;
  findByPeriod(
    from: ISODate,
    to: ISODate
  ): Promise<MemberOutcomeRecord[]>;
  save(outcome: MemberOutcomeRecord): Promise<void>;
}

export interface OutcomeEvidenceRepository {
  findByOutcomeId(outcomeId: UUID): Promise<OutcomeEvidence[]>;
  save(evidence: OutcomeEvidence): Promise<void>;
}

export interface OutcomeEventRepository {
  save(event: OutcomeMeasurementEvent): Promise<void>;
}

export interface OutcomeClock {
  now(): ISODate;
}

export interface OutcomeIdGenerator {
  generate(): UUID;
}

export interface OutcomeDependencies {
  outcomes: OutcomeRepository;
  evidence: OutcomeEvidenceRepository;
  events: OutcomeEventRepository;
  clock: OutcomeClock;
  ids: OutcomeIdGenerator;
}

/* =========================================================
   VALIDATION AND STATUS TRANSITIONS
   ========================================================= */

const ALLOWED_TRANSITIONS: Record<
  OutcomeStatus,
  OutcomeStatus[]
> = {
  IDENTIFIED: [
    "IN_PROGRESS",
    "CLOSED"
  ],
  IN_PROGRESS: [
    "SERVICE_CONNECTED",
    "UNABLE_TO_VERIFY",
    "CLOSED"
  ],
  SERVICE_CONNECTED: [
    "SERVICE_DELIVERED",
    "UNABLE_TO_VERIFY",
    "CLOSED"
  ],
  SERVICE_DELIVERED: [
    "OUTCOME_REPORTED",
    "UNABLE_TO_VERIFY",
    "CLOSED"
  ],
  OUTCOME_REPORTED: [
    "OUTCOME_VERIFIED",
    "UNABLE_TO_VERIFY",
    "CLOSED"
  ],
  OUTCOME_VERIFIED: [
    "IN_PROGRESS",
    "CLOSED"
  ],
  UNABLE_TO_VERIFY: [
    "IN_PROGRESS",
    "CLOSED"
  ],
  CLOSED: []
};

function validMeasurement(
  value: number | undefined
): boolean {
  return (
    value === undefined ||
    Number.isFinite(value)
  );
}

function validatePeriod(
  from: ISODate,
  to: ISODate
): void {
  const start = Date.parse(from);
  const end = Date.parse(to);

  if (
    !Number.isFinite(start) ||
    !Number.isFinite(end) ||
    start > end
  ) {
    throw new Error("Invalid reporting period.");
  }
}

/* =========================================================
   ENGINE
   ========================================================= */

export class BenefitsOutcomeMeasurementEngine {
  constructor(
    private readonly dependencies: OutcomeDependencies
  ) {}

  async createOutcome(
    input: Omit<
      MemberOutcomeRecord,
      | "outcomeId"
      | "status"
      | "identifiedAt"
      | "reportedAt"
      | "verifiedAt"
      | "verificationMethod"
      | "verificationReference"
    >,
    actorId: UUID
  ): Promise<MemberOutcomeRecord> {
    if (!input.memberId || !input.indicatorId) {
      throw new Error(
        "Member and outcome indicator are required."
      );
    }

    if (
      !validMeasurement(input.baselineValue) ||
      !validMeasurement(input.measuredValue) ||
      !validMeasurement(input.targetValue)
    ) {
      throw new Error(
        "Outcome measurements must be finite numbers."
      );
    }

    if (!input.unit.trim()) {
      throw new Error("Measurement unit is required.");
    }

    const now = this.dependencies.clock.now();

    const outcome: MemberOutcomeRecord = {
      ...input,
      outcomeId: this.dependencies.ids.generate(),
      status: "IDENTIFIED",
      identifiedAt: now
    };

    await this.dependencies.outcomes.save(outcome);

    await this.recordEvent(
      outcome,
      undefined,
      "IDENTIFIED",
      actorId,
      "Outcome record created."
    );

    return outcome;
  }

  async updateStatus(
    outcomeId: UUID,
    nextStatus: OutcomeStatus,
    actorId: UUID,
    explanation: string
  ): Promise<MemberOutcomeRecord> {
    const outcome =
      await this.dependencies.outcomes.findById(
        outcomeId
      );

    if (!outcome) {
      throw new Error("Outcome record not found.");
    }

    const allowed =
      ALLOWED_TRANSITIONS[outcome.status];

    if (!allowed.includes(nextStatus)) {
      throw new Error(
        `Invalid outcome transition: ${outcome.status} -> ${nextStatus}.`
      );
    }

    if (!explanation.trim()) {
      throw new Error(
        "A documented explanation is required."
      );
    }

    if (
      nextStatus === "OUTCOME_VERIFIED"
    ) {
      throw new Error(
        "Verified status requires the dedicated evidence verification process."
      );
    }

    const previousStatus = outcome.status;
    const now = this.dependencies.clock.now();

    outcome.status = nextStatus;

    if (nextStatus === "OUTCOME_REPORTED") {
      outcome.reportedAt = now;
    }

    await this.dependencies.outcomes.save(outcome);

    await this.recordEvent(
      outcome,
      previousStatus,
      nextStatus,
      actorId,
      explanation
    );

    return outcome;
  }

  /* =======================================================
     EVIDENCE SUBMISSION
     ======================================================= */

  async submitEvidence(
    input: Omit<
      OutcomeEvidence,
      "evidenceId" | "createdAt" | "verified"
    >
  ): Promise<OutcomeEvidence> {
    const outcome =
      await this.dependencies.outcomes.findById(
        input.outcomeId
      );

    if (!outcome) {
      throw new Error("Outcome record not found.");
    }

    if (outcome.status !== "OUTCOME_REPORTED") {
      throw new Error(
        "Evidence can only be submitted for a reported outcome."
      );
    }

    if (
      !input.submittedBy ||
      !input.reference.trim()
    ) {
      throw new Error(
        "Evidence submitter and reference are required."
      );
    }

    const evidence: OutcomeEvidence = {
      ...input,
      evidenceId: this.dependencies.ids.generate(),
      verified: false,
      createdAt: this.dependencies.clock.now()
    };

    await this.dependencies.evidence.save(evidence);

    return evidence;
  }

  /* =======================================================
     EVIDENCE VERIFICATION
     ======================================================= */

  async verifyOutcome(
    outcomeId: UUID,
    evidenceId: UUID,
    reviewerId: UUID,
    verificationReference: string
  ): Promise<MemberOutcomeRecord> {
    const outcome =
      await this.dependencies.outcomes.findById(
        outcomeId
      );

    if (!outcome) {
      throw new Error("Outcome record not found.");
    }

    if (outcome.status !== "OUTCOME_REPORTED") {
      throw new Error(
        "Only reported outcomes can be verified."
      );
    }

    if (!verificationReference.trim()) {
      throw new Error(
        "A verification reference is required."
      );
    }

    const evidenceRecords =
      await this.dependencies.evidence.findByOutcomeId(
        outcomeId
      );

    const evidence = evidenceRecords.find(
      (record) => record.evidenceId === evidenceId
    );

    if (!evidence) {
      throw new Error(
        "Evidence does not belong to this outcome."
      );
    }

    if (evidence.verified) {
      throw new Error(
        "Evidence has already been verified."
      );
    }

    const now = this.dependencies.clock.now();

    evidence.verified = true;
    evidence.reviewedBy = reviewerId;
    evidence.reviewedAt = now;

    await this.dependencies.evidence.save(evidence);

    const previousStatus = outcome.status;

    outcome.status = "OUTCOME_VERIFIED";
    outcome.verifiedAt = now;
    outcome.verificationMethod =
      evidence.verificationMethod;
    outcome.verificationReference =
      verificationReference;

    await this.dependencies.outcomes.save(outcome);

    await this.recordEvent(
      outcome,
      previousStatus,
      "OUTCOME_VERIFIED",
      reviewerId,
      "Outcome verified through the designated evidence review process."
    );

    return outcome;
  }

  /* =======================================================
     MEMBER OUTCOME HISTORY
     ======================================================= */

  async getMemberOutcomes(
    memberId: UUID
  ): Promise<MemberOutcomeRecord[]> {
    if (!memberId) {
      throw new Error("Member ID is required.");
    }

    return this.dependencies.outcomes.findByMemberId(
      memberId
    );
  }

  /* =======================================================
     AGGREGATE PERFORMANCE REPORTING
     ======================================================= */

  async generateAggregateReport(
    from: ISODate,
    to: ISODate
  ): Promise<OutcomeAggregate[]> {
    validatePeriod(from, to);

    const records =
      await this.dependencies.outcomes.findByPeriod(
        from,
        to
      );

    const grouped = new Map<
      OutcomeType,
      MemberOutcomeRecord[]
    >();

    for (const record of records) {
      const group =
        grouped.get(record.outcomeType) ?? [];

      group.push(record);

      grouped.set(record.outcomeType, group);
    }

    const report: OutcomeAggregate[] = [];

    for (const [outcomeType, group] of grouped) {
      const verified = group.filter(
        (record) =>
          record.status === "OUTCOME_VERIFIED"
      );

      const reported = group.filter(
        (record) =>
          record.status === "OUTCOME_REPORTED"
      );

      const unableToVerify = group.filter(
        (record) =>
          record.status === "UNABLE_TO_VERIFY"
      );

      const measured = verified.filter(
        (record) =>
          record.measuredValue !== undefined
      );

      const baselineValues = measured
        .filter(
          (record) =>
            record.baselineValue !== undefined
        )
        .map((record) => record.baselineValue!);

      const measuredValues = measured.map(
        (record) => record.measuredValue!
      );

      const changes = measured
        .filter(
          (record) =>
            record.baselineValue !== undefined
        )
        .map(
          (record) =>
            record.measuredValue! -
            record.baselineValue!
        );

      const average = (values: number[]) =>
        values.length > 0
          ? values.reduce(
              (sum, value) => sum + value,
              0
            ) / values.length
          : undefined;

      report.push({
        outcomeType,
        totalRecords: group.length,
        verifiedOutcomes: verified.length,
        reportedOutcomes: reported.length,
        unableToVerify: unableToVerify.length,
        verificationRate:
          group.length > 0
            ? verified.length / group.length
            : 0,
        averageBaseline: average(baselineValues),
        averageMeasuredValue: average(measuredValues),
        averageChange: average(changes),
        reportingPeriod: {
          from,
          to
        }
      });
    }

    return report.sort(
      (a, b) =>
        a.outcomeType.localeCompare(b.outcomeType)
    );
  }

  /* =======================================================
     EVENT RECORDING
     ======================================================= */

  private async recordEvent(
    outcome: MemberOutcomeRecord,
    previousStatus: OutcomeStatus | undefined,
    newStatus: OutcomeStatus,
    actorId: UUID,
    explanation: string
  ): Promise<void> {
    const event: OutcomeMeasurementEvent = {
      eventId: this.dependencies.ids.generate(),
      outcomeId: outcome.outcomeId,
      memberId: outcome.memberId,
      previousStatus,
      newStatus,
      actorId,
      timestamp: this.dependencies.clock.now(),
      explanation
    };

    await this.dependencies.events.save(event);
  }
}

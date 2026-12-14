
/**
 * BEAST 3.0
 * PUBLIC BENEFITS MODERNIZATION ENGINE
 *
 * Module 005
 * File: BenefitsCaseManagementEngine.ts
 * Version: 1.0.0
 *
 * Centralized member-centered case management.
 *
 * Responsibilities:
 * - Case creation and coordination
 * - Caseworker assignment
 * - Priority management
 * - Task and follow-up tracking
 * - Escalation workflows
 * - Service referral coordination
 * - Case history and audit events
 *
 * Official benefit determinations remain with
 * authorized administering agencies.
 */

import {
  UUID,
  ISODate,
  CaseStatus,
  BenefitCategory,
  BenefitApplication,
  EligibilityAssessment,
  BenefitCase,
  CaseNote,
  BenefitsEngineEvent,
} from "../domain/PublicBenefitsCore";

// ------------------------------------------
// 1. ENGINE CONFIGURATION
// ------------------------------------------

export const CASE_ENGINE_CONFIG = {
  engineId: "BEAST-BENEFITS-CASE-MANAGEMENT",
  version: "1.0.0",
  multiProgramCoordination: true,
  centralizedCaseHistory: true,
  automatedPriorityClassification: true,
  humanOversight: true,
  automaticCaseClosure: false,
} as const;

// ------------------------------------------
// 2. CASE PRIORITY
// ------------------------------------------

export type CasePriority =
  | "LOW"
  | "NORMAL"
  | "HIGH"
  | "URGENT";

export interface CasePriorityAssessment {
  priority: CasePriority;

  indicators: string[];

  assessedAt: ISODate;

  requiresHumanReview: boolean;
}

// ------------------------------------------
// 3. CASE TASK MANAGEMENT
// ------------------------------------------

export type CaseTaskStatus =
  | "PENDING"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "CANCELLED"
  | "OVERDUE";

export interface CaseTask {
  taskId: UUID;

  caseId: UUID;

  title: string;

  description: string;

  assignedTo?: UUID;

  dueDate?: ISODate;

  status: CaseTaskStatus;

  createdAt: ISODate;

  completedAt?: ISODate;

  completionNotes?: string;
}

// ------------------------------------------
// 4. CASEWORKER CONTRACT
// ------------------------------------------

export interface Caseworker {
  workerId: UUID;

  displayName: string;

  active: boolean;

  authorizedCategories: BenefitCategory[];

  jurisdictions: string[];

  maximumActiveCases: number;
}

export interface CaseworkerWorkload {
  workerId: UUID;

  activeCaseCount: number;

  maximumActiveCases: number;

  availableCapacity: number;

  workloadStatus:
    | "AVAILABLE"
    | "AT_CAPACITY"
    | "UNAVAILABLE";
}

// ------------------------------------------
// 5. CASE REPOSITORY
// ------------------------------------------

export interface CaseRepository {
  findById(
    caseId: UUID
  ): Promise<BenefitCase | undefined>;

  findByMember(
    memberId: UUID
  ): Promise<BenefitCase[]>;

  save(
    benefitCase: BenefitCase
  ): Promise<void>;
}

// ------------------------------------------
// 6. CASE TASK REPOSITORY
// ------------------------------------------

export interface CaseTaskRepository {
  save(task: CaseTask): Promise<void>;

  findByCase(
    caseId: UUID
  ): Promise<CaseTask[]>;
}

// ------------------------------------------
// 7. CASEWORKER DIRECTORY
// ------------------------------------------

export interface CaseworkerDirectory {
  findById(
    workerId: UUID
  ): Promise<Caseworker | undefined>;

  findEligibleWorkers(
    category: BenefitCategory,
    jurisdiction: string
  ): Promise<Caseworker[]>;

  getActiveCaseCount(
    workerId: UUID
  ): Promise<number>;
}

// ------------------------------------------
// 8. ENGINE DEPENDENCIES
// ------------------------------------------

export interface CaseClock {
  now(): ISODate;
}

export interface CaseIdGenerator {
  generate(): UUID;
}

export interface CaseEventPublisher {
  publish(event: BenefitsEngineEvent): Promise<void>;
}

// ------------------------------------------
// 9. CASE CREATION INPUT
// ------------------------------------------

export interface CreateCaseRequest {
  memberId: UUID;

  applicationIds: UUID[];

  initialPriority: CasePriority;

  category: BenefitCategory;

  jurisdiction: string;

  assignedCaseworkerId?: UUID;
}

// ------------------------------------------
// 10. CASE MANAGEMENT ENGINE
// ------------------------------------------

export class BenefitsCaseManagementEngine {

  constructor(
    private readonly cases: CaseRepository,
    private readonly tasks: CaseTaskRepository,
    private readonly workers: CaseworkerDirectory,
    private readonly events: CaseEventPublisher,
    private readonly clock: CaseClock,
    private readonly ids: CaseIdGenerator
  ) {}

  // ----------------------------------------
  // CREATE MEMBER CASE
  // ----------------------------------------

  async createCase(
    request: CreateCaseRequest
  ): Promise<BenefitCase> {

    if (!request.memberId) {
      throw new Error("Member ID required.");
    }

    if (request.applicationIds.length === 0) {
      throw new Error(
        "At least one application is required."
      );
    }

    const existingCases = await this.cases.findByMember(
      request.memberId
    );

    // Reuse an existing active case for the member
    // to support coordinated assistance.

    const existing = existingCases.find(
      item =>
        item.status !== "RESOLVED" &&
        item.status !== "CLOSED"
    );

    if (existing) {

      const updated: BenefitCase = {
        ...existing,
        applicationIds: [
          ...new Set([
            ...existing.applicationIds,
            ...request.applicationIds,
          ]),
        ],
        updatedAt: this.clock.now(),
      };

      await this.cases.save(updated);

      return updated;
    }

    const benefitCase: BenefitCase = {
      caseId: this.ids.generate(),
      memberId: request.memberId,
      applicationIds: [
        ...new Set(request.applicationIds),
      ],
      status: "OPEN",
      priority: request.initialPriority,
      assignedCaseworkerId:
        request.assignedCaseworkerId,
      caseNotes: [],
      createdAt: this.clock.now(),
      updatedAt: this.clock.now(),
    };

    await this.cases.save(benefitCase);

    await this.publishEvent(
      benefitCase,
      "BENEFITS_CASE_CREATED"
    );

    return benefitCase;
  }

  // ----------------------------------------
  // CASEWORKER ASSIGNMENT
  // ----------------------------------------

  async assignCaseworker(
    caseId: UUID,
    workerId: UUID
  ): Promise<BenefitCase> {

    const benefitCase = await this.requireCase(caseId);

    const worker = await this.workers.findById(workerId);

    if (!worker || !worker.active) {
      throw new Error(
        "Caseworker is unavailable."
      );
    }

    const activeCount =
      await this.workers.getActiveCaseCount(workerId);

    if (
      activeCount >= worker.maximumActiveCases
    ) {
      throw new Error(
        "Caseworker has reached maximum capacity."
      );
    }

    benefitCase.assignedCaseworkerId = workerId;

    benefitCase.status = "ACTIVE";

    benefitCase.updatedAt = this.clock.now();

    await this.cases.save(benefitCase);

    await this.publishEvent(
      benefitCase,
      "CASEWORKER_ASSIGNED",
      workerId
    );

    return benefitCase;
  }

  // ----------------------------------------
  // AUTOMATED WORKLOAD DISCOVERY
  // ----------------------------------------

  async findAvailableCaseworkers(
    category: BenefitCategory,
    jurisdiction: string
  ): Promise<CaseworkerWorkload[]> {

    const eligible =
      await this.workers.findEligibleWorkers(
        category,
        jurisdiction
      );

    const results: CaseworkerWorkload[] = [];

    for (const worker of eligible) {

      if (!worker.active) {
        continue;
      }

      const count =
        await this.workers.getActiveCaseCount(
          worker.workerId
        );

      const availableCapacity = Math.max(
        0,
        worker.maximumActiveCases - count
      );

      results.push({
        workerId: worker.workerId,
        activeCaseCount: count,
        maximumActiveCases:
          worker.maximumActiveCases,
        availableCapacity,
        workloadStatus:
          availableCapacity === 0
            ? "AT_CAPACITY"
            : "AVAILABLE",
      });
    }

    return results.sort(
      (a, b) =>
        b.availableCapacity - a.availableCapacity
    );
  }

  // ----------------------------------------
  // PRIORITY CLASSIFICATION
  // ----------------------------------------

  assessPriority(
    indicators: {
      housingCrisis?: boolean;
      foodEmergency?: boolean;
      healthcareInterruption?: boolean;
      imminentDeadline?: boolean;
      familySafetyConcern?: boolean;
    }
  ): CasePriorityAssessment {

    const reasons: string[] = [];

    if (indicators.familySafetyConcern) {
      reasons.push("Family safety concern reported.");
    }

    if (indicators.housingCrisis) {
      reasons.push("Housing crisis reported.");
    }

    if (indicators.foodEmergency) {
      reasons.push("Food emergency reported.");
    }

    if (indicators.healthcareInterruption) {
      reasons.push("Healthcare interruption reported.");
    }

    if (indicators.imminentDeadline) {
      reasons.push("Imminent benefit deadline reported.");
    }

    let priority: CasePriority = "NORMAL";

    if (
      indicators.familySafetyConcern ||
      indicators.housingCrisis ||
      indicators.foodEmergency ||
      indicators.healthcareInterruption
    ) {
      priority = "URGENT";
    } else if (indicators.imminentDeadline) {
      priority = "HIGH";
    }

    return {
      priority,
      indicators: reasons,
      assessedAt: this.clock.now(),
      requiresHumanReview: true,
    };
  }

  // ----------------------------------------
  // CREATE CASE TASK
  // ----------------------------------------

  async createTask(
    caseId: UUID,
    title: string,
    description: string,
    dueDate?: ISODate,
    assignedTo?: UUID
  ): Promise<CaseTask> {

    await this.requireCase(caseId);

    if (!title.trim()) {
      throw new Error("Task title required.");
    }

    const task: CaseTask = {
      taskId: this.ids.generate(),
      caseId,
      title,
      description,
      assignedTo,
      dueDate,
      status: "PENDING",
      createdAt: this.clock.now(),
    };

    await this.tasks.save(task);

    return task;
  }

  // ----------------------------------------
  // UPDATE TASK STATUS
  // ----------------------------------------

  async updateTaskStatus(
    taskId: UUID,
    task: CaseTask,
    status: CaseTaskStatus,
    completionNotes?: string
  ): Promise<CaseTask> {

    if (task.taskId !== taskId) {
      throw new Error("Task identifier mismatch.");
    }

    if (
      task.status === "COMPLETED" ||
      task.status === "CANCELLED"
    ) {
      throw new Error(
        "Completed or cancelled tasks cannot be reopened."
      );
    }

    const updated: CaseTask = {
      ...task,
      status,
      completedAt:
        status === "COMPLETED"
          ? this.clock.now()
          : undefined,
      completionNotes,
    };

    await this.tasks.save(updated);

    return updated;
  }

  // ----------------------------------------
  // CASE NOTES
  // ----------------------------------------

  async addCaseNote(
    caseId: UUID,
    authorId: UUID,
    content: string,
    visibility: CaseNote["visibility"]
  ): Promise<BenefitCase> {

    const benefitCase = await this.requireCase(caseId);

    if (!content.trim() || !authorId) {
      throw new Error(
        "Author and note content required."
      );
    }

    const note: CaseNote = {
      noteId: this.ids.generate(),
      authorId,
      content,
      createdAt: this.clock.now(),
      visibility,
    };

    benefitCase.caseNotes = [
      ...benefitCase.caseNotes,
      note,
    ];

    benefitCase.updatedAt = this.clock.now();

    await this.cases.save(benefitCase);

    return benefitCase;
  }

  // ----------------------------------------
  // CASE ESCALATION
  // ----------------------------------------

  async escalateCase(
    caseId: UUID,
    reason: string,
    actorId: UUID
  ): Promise<BenefitCase> {

    const benefitCase = await this.requireCase(caseId);

    if (!reason.trim() || !actorId) {
      throw new Error(
        "Escalation reason and actor required."
      );
    }

    if (
      benefitCase.status === "RESOLVED" ||
      benefitCase.status === "CLOSED"
    ) {
      throw new Error(
        "Resolved cases cannot be escalated."
      );
    }

    benefitCase.status = "ESCALATED";

    benefitCase.priority = "URGENT";

    benefitCase.updatedAt = this.clock.now();

    benefitCase.caseNotes.push({
      noteId: this.ids.generate(),
      authorId: actorId,
      content: `CASE ESCALATION: ${reason}`,
      createdAt: this.clock.now(),
      visibility: "INTERNAL",
    });

    await this.cases.save(benefitCase);

    await this.publishEvent(
      benefitCase,
      "BENEFITS_CASE_ESCALATED",
      actorId
    );

    return benefitCase;
  }

  // ----------------------------------------
  // CASE RESOLUTION
  // ----------------------------------------

  async resolveCase(
    caseId: UUID,
    actorId: UUID,
    resolutionNotes: string
  ): Promise<BenefitCase> {

    const benefitCase = await this.requireCase(caseId);

    if (
      benefitCase.status === "CLOSED" ||
      benefitCase.status === "RESOLVED"
    ) {
      throw new Error("Case already resolved.");
    }

    if (!actorId || !resolutionNotes.trim()) {
      throw new Error(
        "Resolution authorization and notes required."
      );
    }

    benefitCase.status = "RESOLVED";

    benefitCase.resolvedAt = this.clock.now();

    benefitCase.updatedAt = this.clock.now();

    benefitCase.caseNotes.push({
      noteId: this.ids.generate(),
      authorId: actorId,
      content: resolutionNotes,
      createdAt: this.clock.now(),
      visibility: "INTERNAL",
    });

    await this.cases.save(benefitCase);

    await this.publishEvent(
      benefitCase,
      "BENEFITS_CASE_RESOLVED",
      actorId
    );

    return benefitCase;
  }

  // ----------------------------------------
  // CASE STATUS MANAGEMENT
  // ----------------------------------------

  async updateCaseStatus(
    caseId: UUID,
    status: CaseStatus
  ): Promise<BenefitCase> {

    const benefitCase = await this.requireCase(caseId);

    const transitions: Record<
      CaseStatus,
      CaseStatus[]
    > = {
      OPEN: ["ACTIVE", "PENDING", "ESCALATED"],
      ACTIVE: ["PENDING", "ESCALATED", "RESOLVED"],
      PENDING: ["ACTIVE", "ESCALATED", "RESOLVED"],
      ESCALATED: ["ACTIVE", "PENDING", "RESOLVED"],
      RESOLVED: ["CLOSED"],
      CLOSED: [],
    };

    if (!transitions[benefitCase.status].includes(status)) {
      throw new Error(
        `Invalid case transition: ${benefitCase.status} -> ${status}`
      );
    }

    benefitCase.status = status;

    benefitCase.updatedAt = this.clock.now();

    if (status === "RESOLVED") {
      benefitCase.resolvedAt = this.clock.now();
    }

    await this.cases.save(benefitCase);

    return benefitCase;
  }

  // ----------------------------------------
  // CASE HISTORY
  // ----------------------------------------

  async getCaseHistory(
    caseId: UUID
  ): Promise<{
    benefitCase: BenefitCase;
    tasks: CaseTask[];
  }> {

    const benefitCase = await this.requireCase(caseId);

    const tasks = await this.tasks.findByCase(caseId);

    return {
      benefitCase,
      tasks: tasks.sort(
        (a, b) =>
          a.createdAt.localeCompare(b.createdAt)
      ),
    };
  }

  // ----------------------------------------
  // INTERNAL CASE LOOKUP
  // ----------------------------------------

  private async requireCase(
    caseId: UUID
  ): Promise<BenefitCase> {

    const benefitCase = await this.cases.findById(caseId);

    if (!benefitCase) {
      throw new Error("Case not found.");
    }

    return benefitCase;
  }

  // ----------------------------------------
  // EVENT PUBLISHING
  // ----------------------------------------

  private async publishEvent(
    benefitCase: BenefitCase,
    eventName: string,
    actorId: UUID = "SYSTEM"
  ): Promise<void> {

    await this.events.publish({
      eventId: this.ids.generate(),
      eventName,
      sourceModule: CASE_ENGINE_CONFIG.engineId,
      targetModule: "BEAST-BENEFITS-WORKFLOW",
      entityId: benefitCase.caseId,
      correlationId: this.ids.generate(),
      timestamp: this.clock.now(),
      payload: {
        caseId: benefitCase.caseId,
        memberId: benefitCase.memberId,
        status: benefitCase.status,
        priority: benefitCase.priority,
        assignedCaseworkerId:
          benefitCase.assignedCaseworkerId,
        actorId,
      },
    });
  }
}

// ------------------------------------------
// 11. PUBLIC EXPORT
// ------------------------------------------

export const BenefitsCaseManagement = {
  config: CASE_ENGINE_CONFIG,
};

export default BenefitsCaseManagementEngine;

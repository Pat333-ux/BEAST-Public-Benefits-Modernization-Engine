
/**
 * BEAST Public Benefits Modernization Engine
 *
 * File: src/engine/BenefitsWorkflowOrchestrator.ts
 *
 * Purpose:
 * Coordinate the public benefits workflow across specialized
 * BEAST engines through explicit, observable workflow stages.
 *
 * Design:
 * - Dependency injection.
 * - Explicit workflow states.
 * - Idempotency support.
 * - Retryable stage execution.
 * - Human/agency decision boundaries.
 * - Consent-controlled disclosures.
 * - Audit integration.
 *
 * IMPORTANT:
 * This orchestrator coordinates services. It does not replace
 * official agency determinations or legal requirements.
 */

/* ============================================================
   1. WORKFLOW TYPES
============================================================ */

export type WorkflowId = string;
export type WorkflowMemberId = string;
export type WorkflowApplicationId = string;
export type WorkflowCaseId = string;

export type WorkflowStatus =
  | "CREATED"
  | "INTAKE"
  | "ELIGIBILITY_REVIEW"
  | "DOCUMENT_REVIEW"
  | "CASE_COORDINATION"
  | "SERVICE_MATCHING"
  | "RESOURCE_REVIEW"
  | "OUTCOME_TRACKING"
  | "AWAITING_AGENCY_DECISION"
  | "COMPLETED"
  | "PAUSED"
  | "FAILED"
  | "CANCELLED";

export type WorkflowStage =
  | "INTAKE"
  | "ELIGIBILITY"
  | "DOCUMENTS"
  | "CASE"
  | "PROVIDER_MATCHING"
  | "CONSENT"
  | "RESOURCE_ALLOCATION"
  | "OUTCOME"
  | "AGENCY_DECISION";

export type WorkflowStageStatus =
  | "NOT_STARTED"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "BLOCKED"
  | "FAILED"
  | "SKIPPED";

export interface WorkflowStageRecord {
  stage: WorkflowStage;
  status: WorkflowStageStatus;

  startedAt?: string;
  completedAt?: string;

  attemptCount: number;

  resultReference?: string;
  errorCode?: string;
}

export interface BenefitsWorkflow {
  workflowId: WorkflowId;

  memberId: WorkflowMemberId;

  applicationId?: WorkflowApplicationId;

  caseId?: WorkflowCaseId;

  status: WorkflowStatus;

  stages: WorkflowStageRecord[];

  createdAt: string;
  updatedAt: string;

  version: number;

  correlationId: string;

  idempotencyKey: string;

  failureReason?: string;
}

export interface WorkflowStartRequest {
  memberId: WorkflowMemberId;

  applicationId: WorkflowApplicationId;

  correlationId: string;

  idempotencyKey: string;
}

export interface WorkflowExecutionResult {
  workflowId: WorkflowId;

  status: WorkflowStatus;

  completedStages: WorkflowStage[];

  pendingStages: WorkflowStage[];

  blockedStages: WorkflowStage[];

  agencyDecisionRequired: boolean;

  message: string;
}

/* ============================================================
   2. WORKFLOW REPOSITORY
============================================================ */

export interface BenefitsWorkflowRepository {
  create(workflow: BenefitsWorkflow): Promise<void>;

  findById(
    workflowId: WorkflowId
  ): Promise<BenefitsWorkflow | null>;

  findByIdempotencyKey(
    idempotencyKey: string
  ): Promise<BenefitsWorkflow | null>;

  update(
    workflow: BenefitsWorkflow,
    expectedVersion: number
  ): Promise<void>;
}

/* ============================================================
   3. SERVICE CONTRACTS
============================================================ */

export interface WorkflowApplicationService {
  validateApplication(
    applicationId: string,
    memberId: string
  ): Promise<{
    valid: boolean;
    reason?: string;
  }>;
}

export interface WorkflowEligibilityService {
  evaluate(
    memberId: string,
    applicationId: string
  ): Promise<{
    assessmentId: string;
    status:
      | "POTENTIALLY_ELIGIBLE"
      | "MORE_INFORMATION_REQUIRED"
      | "POTENTIALLY_INELIGIBLE"
      | "NOT_EVALUATED";
  }>;
}

export interface WorkflowDocumentService {
  assessRequiredDocuments(
    memberId: string,
    applicationId: string
  ): Promise<{
    complete: boolean;
    pendingDocumentCount: number;
    assessmentReference: string;
  }>;
}

export interface WorkflowCaseService {
  ensureCase(
    memberId: string,
    applicationId: string
  ): Promise<{
    caseId: string;
  }>;
}

export interface WorkflowProviderService {
  discoverMatches(
    memberId: string,
    caseId: string
  ): Promise<{
    matchCount: number;
    matchReference: string;
  }>;
}

export interface WorkflowConsentService {
  verifyCoordinationConsent(
    memberId: string
  ): Promise<{
    authorized: boolean;
    consentReference?: string;
  }>;
}

export interface WorkflowResourceService {
  generateRecommendations(
    memberId: string,
    caseId: string
  ): Promise<{
    recommendationCount: number;
    recommendationReference: string;
  }>;
}

export interface WorkflowOutcomeService {
  initializeTracking(
    memberId: string,
    caseId: string
  ): Promise<{
    trackingReference: string;
  }>;
}

export interface WorkflowAuditService {
  recordEvent(input: {
    actorId: string;
    actorRole: string;
    category: "APPLICATION" | "ELIGIBILITY" |
      "DOCUMENT" | "CASE" | "PROVIDER" |
      "CONSENT" | "RESOURCE" | "OUTCOME" | "SYSTEM";
    action: string;
    resourceType: string;
    resourceId: string;
    tenantId: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE" | "PENDING";
    correlationId?: string;
    occurredAt: string;
    metadata?: Record<string, string | number | boolean | null>;
  }): Promise<unknown>;
}

export interface WorkflowClock {
  now(): string;
}

export interface WorkflowIdGenerator {
  generate(): string;
}

/* ============================================================
   4. DEPENDENCY BUNDLE
============================================================ */

export interface BenefitsWorkflowDependencies {
  repository: BenefitsWorkflowRepository;

  applications: WorkflowApplicationService;
  eligibility: WorkflowEligibilityService;
  documents: WorkflowDocumentService;
  cases: WorkflowCaseService;
  providers: WorkflowProviderService;
  consent: WorkflowConsentService;
  resources: WorkflowResourceService;
  outcomes: WorkflowOutcomeService;

  audit: WorkflowAuditService;

  clock: WorkflowClock;
  ids: WorkflowIdGenerator;
}

/* ============================================================
   5. WORKFLOW ERRORS
============================================================ */

export class WorkflowOrchestrationError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = "WorkflowOrchestrationError";
  }
}

/* ============================================================
   6. WORKFLOW ENGINE
============================================================ */

export class BenefitsWorkflowOrchestrator {
  private readonly dependencies: BenefitsWorkflowDependencies;

  constructor(
    dependencies: BenefitsWorkflowDependencies
  ) {
    this.dependencies = dependencies;
  }

  /* ----------------------------------------------------------
     START WORKFLOW
  ---------------------------------------------------------- */

  async startWorkflow(
    request: WorkflowStartRequest
  ): Promise<BenefitsWorkflow> {
    this.validateStartRequest(request);

    const existing =
      await this.dependencies.repository
        .findByIdempotencyKey(request.idempotencyKey);

    if (existing) {
      if (
        existing.memberId !== request.memberId ||
        existing.applicationId !== request.applicationId
      ) {
        throw new WorkflowOrchestrationError(
          "Idempotency key is already associated with another request.",
          "IDEMPOTENCY_KEY_CONFLICT"
        );
      }

      return existing;
    }

    const now = this.dependencies.clock.now();

    const workflow: BenefitsWorkflow = {
      workflowId: this.dependencies.ids.generate(),

      memberId: request.memberId,

      applicationId: request.applicationId,

      status: "CREATED",

      stages: [
        "INTAKE",
        "ELIGIBILITY",
        "DOCUMENTS",
        "CASE",
        "PROVIDER_MATCHING",
        "CONSENT",
        "RESOURCE_ALLOCATION",
        "OUTCOME",
        "AGENCY_DECISION"
      ].map(stage => ({
        stage: stage as WorkflowStage,
        status: "NOT_STARTED",
        attemptCount: 0
      })),

      createdAt: now,
      updatedAt: now,

      version: 1,

      correlationId: request.correlationId,

      idempotencyKey: request.idempotencyKey
    };

    await this.dependencies.repository.create(workflow);

    await this.recordAudit(
      workflow,
      "WORKFLOW_CREATED",
      "SUCCESS"
    );

    return workflow;
  }

  /* ----------------------------------------------------------
     EXECUTE WORKFLOW
  ---------------------------------------------------------- */

  async executeWorkflow(
    workflowId: WorkflowId
  ): Promise<WorkflowExecutionResult> {
    let workflow = await this.requireWorkflow(workflowId);

    if (
      workflow.status === "COMPLETED" ||
      workflow.status === "CANCELLED"
    ) {
      return this.buildResult(workflow);
    }

    if (workflow.status === "FAILED") {
      throw new WorkflowOrchestrationError(
        "Failed workflow requires authorized recovery.",
        "WORKFLOW_RECOVERY_REQUIRED"
      );
    }

    if (workflow.status === "PAUSED") {
      throw new WorkflowOrchestrationError(
        "Workflow is paused.",
        "WORKFLOW_PAUSED"
      );
    }

    try {
      workflow = await this.runIntake(workflow);

      workflow = await this.runEligibility(workflow);

      workflow = await this.runDocuments(workflow);

      workflow = await this.runCase(workflow);

      workflow = await this.runConsent(workflow);

      workflow = await this.runProviderMatching(workflow);

      workflow = await this.runResourceAllocation(workflow);

      workflow = await this.runOutcomeTracking(workflow);

      workflow = await this.markAwaitingAgencyDecision(
        workflow
      );

      return this.buildResult(workflow);
    } catch (error) {
      const latest = await this.requireWorkflow(workflowId);

      const failed = {
        ...latest,
        status: "FAILED" as const,
        failureReason:
          error instanceof Error
            ? error.message
            : "Unknown workflow failure",
        updatedAt: this.dependencies.clock.now(),
        version: latest.version + 1
      };

      await this.dependencies.repository.update(
        failed,
        latest.version
      );

      await this.recordAudit(
        failed,
        "WORKFLOW_FAILED",
        "FAILURE"
      );

      throw new WorkflowOrchestrationError(
        "Workflow execution failed.",
        "WORKFLOW_EXECUTION_FAILED"
      );
    }
  }

  /* ----------------------------------------------------------
     STAGE: INTAKE
  ---------------------------------------------------------- */

  private async runIntake(
    workflow: BenefitsWorkflow
  ): Promise<BenefitsWorkflow> {
    if (this.isCompleted(workflow, "INTAKE")) {
      return workflow;
    }

    let current = await this.beginStage(
      workflow,
      "INTAKE",
      "INTAKE"
    );

    const validation =
      await this.dependencies.applications.validateApplication(
        current.applicationId!,
        current.memberId
      );

    if (!validation.valid) {
      throw new WorkflowOrchestrationError(
        validation.reason ?? "Application validation failed.",
        "APPLICATION_VALIDATION_FAILED"
      );
    }

    return this.completeStage(
      current,
      "INTAKE",
      current.applicationId!
    );
  }

  /* ----------------------------------------------------------
     STAGE: ELIGIBILITY NAVIGATION
  ---------------------------------------------------------- */

  private async runEligibility(
    workflow: BenefitsWorkflow
  ): Promise<BenefitsWorkflow> {
    if (this.isCompleted(workflow, "ELIGIBILITY")) {
      return workflow;
    }

    const current = await this.beginStage(
      workflow,
      "ELIGIBILITY",
      "ELIGIBILITY_REVIEW"
    );

    const assessment =
      await this.dependencies.eligibility.evaluate(
        current.memberId,
        current.applicationId!
      );

    /**
     * Preliminary eligibility is navigation support.
     * It is not an official agency determination.
     */
    return this.completeStage(
      current,
      "ELIGIBILITY",
      assessment.assessmentId
    );
  }

  /* ----------------------------------------------------------
     STAGE: DOCUMENTS
  ---------------------------------------------------------- */

  private async runDocuments(
    workflow: BenefitsWorkflow
  ): Promise<BenefitsWorkflow> {
    if (this.isCompleted(workflow, "DOCUMENTS")) {
      return workflow;
    }

    const current = await this.beginStage(
      workflow,
      "DOCUMENTS",
      "DOCUMENT_REVIEW"
    );

    const assessment =
      await this.dependencies.documents.assessRequiredDocuments(
        current.memberId,
        current.applicationId!
      );

    if (!assessment.complete) {
      const blocked = await this.blockStage(
        current,
        "DOCUMENTS",
        "REQUIRED_DOCUMENTS_PENDING"
      );

      return {
        ...blocked,
        status: "PAUSED"
      };
    }

    return this.completeStage(
      current,
      "DOCUMENTS",
      assessment.assessmentReference
    );
  }

  /* ----------------------------------------------------------
     STAGE: CASE COORDINATION
  ---------------------------------------------------------- */

  private async runCase(
    workflow: BenefitsWorkflow
  ): Promise<BenefitsWorkflow> {
    if (this.isCompleted(workflow, "CASE")) {
      return workflow;
    }

    const current = await this.beginStage(
      workflow,
      "CASE",
      "CASE_COORDINATION"
    );

    const result =
      await this.dependencies.cases.ensureCase(
        current.memberId,
        current.applicationId!
      );

    const updated = {
      ...current,
      caseId: result.caseId
    };

    return this.completeStage(
      updated,
      "CASE",
      result.caseId
    );
  }

  /* ----------------------------------------------------------
     STAGE: MEMBER CONSENT
  ---------------------------------------------------------- */

  private async runConsent(
    workflow: BenefitsWorkflow
  ): Promise<BenefitsWorkflow> {
    if (this.isCompleted(workflow, "CONSENT")) {
      return workflow;
    }

    const current = await this.beginStage(
      workflow,
      "CONSENT",
      "SERVICE_MATCHING"
    );

    const consent =
      await this.dependencies.consent
        .verifyCoordinationConsent(current.memberId);

    if (!consent.authorized) {
      return this.blockStage(
        current,
        "CONSENT",
        "COORDINATION_CONSENT_REQUIRED"
      );
    }

    return this.completeStage(
      current,
      "CONSENT",
      consent.consentReference ?? "CONSENT_VERIFIED"
    );
  }

  /* ----------------------------------------------------------
     STAGE: PROVIDER MATCHING
  ---------------------------------------------------------- */

  private async runProviderMatching(
    workflow: BenefitsWorkflow
  ): Promise<BenefitsWorkflow> {
    if (this.isCompleted(workflow, "PROVIDER_MATCHING")) {
      return workflow;
    }

    const current = await this.beginStage(
      workflow,
      "PROVIDER_MATCHING",
      "SERVICE_MATCHING"
    );

    const result =
      await this.dependencies.providers.discoverMatches(
        current.memberId,
        current.caseId!
      );

    return this.completeStage(
      current,
      "PROVIDER_MATCHING",
      result.matchReference
    );
  }

  /* ----------------------------------------------------------
     STAGE: RESOURCE ALLOCATION
  ---------------------------------------------------------- */

  private async runResourceAllocation(
    workflow: BenefitsWorkflow
  ): Promise<BenefitsWorkflow> {
    if (this.isCompleted(workflow, "RESOURCE_ALLOCATION")) {
      return workflow;
    }

    const current = await this.beginStage(
      workflow,
      "RESOURCE_ALLOCATION",
      "RESOURCE_REVIEW"
    );

    const result =
      await this.dependencies.resources
        .generateRecommendations(
          current.memberId,
          current.caseId!
        );

    /**
     * Recommendations do not reserve, distribute,
     * or authorize benefits.
     */
    return this.completeStage(
      current,
      "RESOURCE_ALLOCATION",
      result.recommendationReference
    );
  }

  /* ----------------------------------------------------------
     STAGE: OUTCOME TRACKING
  ---------------------------------------------------------- */

  private async runOutcomeTracking(
    workflow: BenefitsWorkflow
  ): Promise<BenefitsWorkflow> {
    if (this.isCompleted(workflow, "OUTCOME")) {
      return workflow;
    }

    const current = await this.beginStage(
      workflow,
      "OUTCOME",
      "OUTCOME_TRACKING"
    );

    const result =
      await this.dependencies.outcomes.initializeTracking(
        current.memberId,
        current.caseId!
      );

    return this.completeStage(
      current,
      "OUTCOME",
      result.trackingReference
    );
  }

  /* ----------------------------------------------------------
     STAGE: AGENCY DECISION
  ---------------------------------------------------------- */

  private async markAwaitingAgencyDecision(
    workflow: BenefitsWorkflow
  ): Promise<BenefitsWorkflow> {
    const current = await this.beginStage(
      workflow,
      "AGENCY_DECISION",
      "AWAITING_AGENCY_DECISION"
    );

    const completed = await this.completeStage(
      current,
      "AGENCY_DECISION",
      "AUTHORIZED_AGENCY_DETERMINATION_REQUIRED"
    );

    const updated: BenefitsWorkflow = {
      ...completed,
      status: "AWAITING_AGENCY_DECISION",
      updatedAt: this.dependencies.clock.now(),
      version: completed.version + 1
    };

    await this.dependencies.repository.update(
      updated,
      completed.version
    );

    return updated;
  }

  /* ----------------------------------------------------------
     STAGE STATE MANAGEMENT
  ---------------------------------------------------------- */

  private async beginStage(
    workflow: BenefitsWorkflow,
    stage: WorkflowStage,
    status: WorkflowStatus
  ): Promise<BenefitsWorkflow> {
    const existing = workflow.stages.find(
      item => item.stage === stage
    );

    if (!existing) {
      throw new WorkflowOrchestrationError(
        "Workflow stage does not exist.",
        "WORKFLOW_STAGE_NOT_FOUND"
      );
    }

    const now = this.dependencies.clock.now();

    const stages = workflow.stages.map(item =>
      item.stage === stage
        ? {
            ...item,
            status: "IN_PROGRESS" as const,
            startedAt: item.startedAt ?? now,
            attemptCount: item.attemptCount + 1,
            errorCode: undefined
          }
        : item
    );

    const updated: BenefitsWorkflow = {
      ...workflow,
      status,
      stages,
      updatedAt: now,
      version: workflow.version + 1
    };

    await this.dependencies.repository.update(
      updated,
      workflow.version
    );

    return updated;
  }

  private async completeStage(
    workflow: BenefitsWorkflow,
    stage: WorkflowStage,
    reference: string
  ): Promise<BenefitsWorkflow> {
    const now = this.dependencies.clock.now();

    const stages = workflow.stages.map(item =>
      item.stage === stage
        ? {
            ...item,
            status: "COMPLETED" as const,
            completedAt: now,
            resultReference: reference
          }
        : item
    );

    const updated: BenefitsWorkflow = {
      ...workflow,
      stages,
      updatedAt: now,
      version: workflow.version + 1
    };

    await this.dependencies.repository.update(
      updated,
      workflow.version
    );

    await this.recordAudit(
      updated,
      `STAGE_${stage}_COMPLETED`,
      "SUCCESS"
    );

    return updated;
  }

  private async blockStage(
    workflow: BenefitsWorkflow,
    stage: WorkflowStage,
    errorCode: string
  ): Promise<BenefitsWorkflow> {
    const stages = workflow.stages.map(item =>
      item.stage === stage
        ? {
            ...item,
            status: "BLOCKED" as const,
            errorCode
          }
        : item
    );

    const updated: BenefitsWorkflow = {
      ...workflow,
      status: "PAUSED",
      stages,
      updatedAt: this.dependencies.clock.now(),
      version: workflow.version + 1
    };

    await this.dependencies.repository.update(
      updated,
      workflow.version
    );

    await this.recordAudit(
      updated,
      `STAGE_${stage}_BLOCKED`,
      "PENDING"
    );

    return updated;
  }

  /* ----------------------------------------------------------
     WORKFLOW CONTROL
  ---------------------------------------------------------- */

  async resumeWorkflow(
    workflowId: WorkflowId
  ): Promise<BenefitsWorkflow> {
    const workflow = await this.requireWorkflow(workflowId);

    if (workflow.status !== "PAUSED") {
      throw new WorkflowOrchestrationError(
        "Only paused workflows can be resumed.",
        "WORKFLOW_NOT_PAUSED"
      );
    }

    const updated: BenefitsWorkflow = {
      ...workflow,
      status: "CREATED",
      updatedAt: this.dependencies.clock.now(),
      version: workflow.version + 1
    };

    await this.dependencies.repository.update(
      updated,
      workflow.version
    );

    return updated;
  }

  async cancelWorkflow(
    workflowId: WorkflowId,
    reason: string
  ): Promise<BenefitsWorkflow> {
    const workflow = await this.requireWorkflow(workflowId);

    if (!reason.trim()) {
      throw new WorkflowOrchestrationError(
        "Cancellation reason is required.",
        "CANCELLATION_REASON_REQUIRED"
      );
    }

    if (
      workflow.status === "COMPLETED" ||
      workflow.status === "CANCELLED"
    ) {
      throw new WorkflowOrchestrationError(
        "Workflow cannot be cancelled in its current state.",
        "INVALID_CANCELLATION_TRANSITION"
      );
    }

    const updated: BenefitsWorkflow = {
      ...workflow,
      status: "CANCELLED",
      failureReason: reason,
      updatedAt: this.dependencies.clock.now(),
      version: workflow.version + 1
    };

    await this.dependencies.repository.update(
      updated,
      workflow.version
    );

    await this.recordAudit(
      updated,
      "WORKFLOW_CANCELLED",
      "SUCCESS"
    );

    return updated;
  }

  /* ----------------------------------------------------------
     HELPERS
  ---------------------------------------------------------- */

  private async requireWorkflow(
    workflowId: WorkflowId
  ): Promise<BenefitsWorkflow> {
    const workflow =
      await this.dependencies.repository.findById(workflowId);

    if (!workflow) {
      throw new WorkflowOrchestrationError(
        "Workflow was not found.",
        "WORKFLOW_NOT_FOUND"
      );
    }

    return workflow;
  }

  private isCompleted(
    workflow: BenefitsWorkflow,
    stage: WorkflowStage
  ): boolean {
    return workflow.stages.some(
      item =>
        item.stage === stage &&
        item.status === "COMPLETED"
    );
  }

  private validateStartRequest(
    request: WorkflowStartRequest
  ): void {
    if (
      !request.memberId?.trim() ||
      !request.applicationId?.trim() ||
      !request.correlationId?.trim() ||
      !request.idempotencyKey?.trim()
    ) {
      throw new WorkflowOrchestrationError(
        "Workflow start request is incomplete.",
        "INVALID_WORKFLOW_REQUEST"
      );
    }
  }

  private buildResult(
    workflow: BenefitsWorkflow
  ): WorkflowExecutionResult {
    return {
      workflowId: workflow.workflowId,

      status: workflow.status,

      completedStages: workflow.stages
        .filter(stage => stage.status === "COMPLETED")
        .map(stage => stage.stage),

      pendingStages: workflow.stages
        .filter(stage =>
          stage.status === "NOT_STARTED" ||
          stage.status === "IN_PROGRESS"
        )
        .map(stage => stage.stage),

      blockedStages: workflow.stages
        .filter(stage => stage.status === "BLOCKED")
        .map(stage => stage.stage),

      agencyDecisionRequired:
        workflow.status === "AWAITING_AGENCY_DECISION",

      message: this.getStatusMessage(workflow.status)
    };
  }

  private getStatusMessage(
    status: WorkflowStatus
  ): string {
    const messages: Record<WorkflowStatus, string> = {
      CREATED: "Workflow created and ready for execution.",
      INTAKE: "Application intake is being validated.",
      ELIGIBILITY_REVIEW: "Preliminary eligibility navigation is underway.",
      DOCUMENT_REVIEW: "Required documents are being reviewed.",
      CASE_COORDINATION: "Case coordination is underway.",
      SERVICE_MATCHING: "Potential service providers are being identified.",
      RESOURCE_REVIEW: "Resource recommendations are being prepared.",
      OUTCOME_TRACKING: "Member outcome tracking is being initialized.",
      AWAITING_AGENCY_DECISION:
        "Workflow coordination is complete; an authorized agency decision remains necessary.",
      COMPLETED: "Workflow completed.",
      PAUSED: "Workflow is paused pending additional action.",
      FAILED: "Workflow execution failed and requires review.",
      CANCELLED: "Workflow was cancelled."
    };

    return messages[status];
  }

  private async recordAudit(
    workflow: BenefitsWorkflow,
    action: string,
    outcome: "SUCCESS" | "DENIED" | "FAILURE" | "PENDING"
  ): Promise<void> {
    await this.dependencies.audit.recordEvent({
      actorId: "SYSTEM_WORKFLOW_ORCHESTRATOR",
      actorRole: "SYSTEM_SERVICE",
      category: "SYSTEM",
      action,
      resourceType: "BENEFITS_WORKFLOW",
      resourceId: workflow.workflowId,
      tenantId: workflow.memberId,
      outcome,
      correlationId: workflow.correlationId,
      occurredAt: this.dependencies.clock.now(),
      metadata: {
        workflowStatus: workflow.status,
        workflowVersion: workflow.version
      }
    });
  }
}

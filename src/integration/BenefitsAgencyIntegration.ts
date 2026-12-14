
/**
 * BEAST Public Benefits Modernization Engine
 *
 * File: src/integration/BenefitsAgencyIntegration.ts
 *
 * Purpose:
 * Establish secure and auditable communication boundaries
 * between BEAST and external public benefits agencies.
 *
 * IMPORTANT:
 * BEAST does not become an agency decision authority through
 * this integration. Official determinations remain with the
 * authorized agency and its designated systems.
 */

/* ============================================================
   1. INTEGRATION DOMAIN TYPES
============================================================ */

export type AgencyId = string;
export type AgencyRequestId = string;
export type AgencyApplicationId = string;
export type AgencyExternalReference = string;

export type AgencyType =
  | "FEDERAL"
  | "STATE"
  | "COUNTY"
  | "MUNICIPAL"
  | "TRIBAL"
  | "OTHER";

export type AgencyIntegrationStatus =
  | "ACTIVE"
  | "INACTIVE"
  | "SUSPENDED"
  | "PENDING_APPROVAL";

export type AgencyRequestType =
  | "APPLICATION_SUBMISSION"
  | "DOCUMENT_REFERENCE"
  | "APPLICATION_STATUS"
  | "DECISION_NOTIFICATION"
  | "CASE_UPDATE";

export type AgencyDecision =
  | "APPROVED"
  | "DENIED"
  | "PARTIALLY_APPROVED"
  | "PENDING"
  | "WITHDRAWN"
  | "NOT_DETERMINED";

export interface AgencyEndpoint {
  endpointId: string;
  operation: AgencyRequestType;
  path: string;
  enabled: boolean;
}

export interface AgencyConfiguration {
  agencyId: AgencyId;

  agencyName: string;
  agencyType: AgencyType;

  jurisdiction: {
    country: string;
    state?: string;
    county?: string;
  };

  integrationStatus: AgencyIntegrationStatus;

  endpoints: AgencyEndpoint[];

  supportedPrograms: string[];

  authenticationProfileId: string;

  timeoutMilliseconds: number;

  maximumRetries: number;

  createdAt: string;
  updatedAt: string;
}

/* ============================================================
   2. EXCHANGE TYPES
============================================================ */

export interface AgencyApplicationSubmission {
  submissionId: string;

  memberReference: string;

  programId: string;

  applicationReference: string;

  submittedAt: string;

  /**
   * References to securely stored documents.
   * Never transmit unrestricted file paths.
   */
  documentReferences: string[];

  /**
   * Only fields explicitly authorized for disclosure
   * should be included in this payload.
   */
  authorizedData: Record<
    string,
    string | number | boolean | null
  >;

  consentReference?: string;

  correlationId: string;
}

export interface AgencySubmissionResponse {
  accepted: boolean;

  agencyApplicationId?: AgencyApplicationId;

  externalReference?: AgencyExternalReference;

  receivedAt: string;

  status:
    | "RECEIVED"
    | "REJECTED"
    | "PROCESSING";

  rejectionCode?: string;

  message?: string;
}

export interface AgencyApplicationStatusResponse {
  agencyApplicationId: AgencyApplicationId;

  status:
    | "RECEIVED"
    | "UNDER_REVIEW"
    | "ADDITIONAL_INFORMATION_REQUIRED"
    | "DECIDED"
    | "CLOSED";

  lastUpdatedAt: string;

  additionalInformationRequired?: string[];

  externalReference?: string;
}

export interface AgencyDecisionNotification {
  notificationId: string;

  agencyId: AgencyId;

  agencyApplicationId: AgencyApplicationId;

  decision: AgencyDecision;

  decisionDate: string;

  effectiveDate?: string;

  officialDecisionReference: string;

  reasonCodes: string[];

  receivedAt: string;
}

/* ============================================================
   3. REQUEST TRACKING
============================================================ */

export interface AgencyIntegrationRequest {
  requestId: AgencyRequestId;

  agencyId: AgencyId;

  requestType: AgencyRequestType;

  idempotencyKey: string;

  correlationId: string;

  payloadHash: string;

  createdAt: string;

  status:
    | "CREATED"
    | "SENT"
    | "ACKNOWLEDGED"
    | "FAILED";
}

export interface AgencyIntegrationResponse {
  requestId: AgencyRequestId;

  agencyId: AgencyId;

  success: boolean;

  httpStatus?: number;

  receivedAt: string;

  externalReference?: string;

  errorCode?: string;
}

/* ============================================================
   4. REPOSITORY CONTRACTS
============================================================ */

export interface AgencyConfigurationRepository {
  findById(
    agencyId: AgencyId
  ): Promise<AgencyConfiguration | null>;
}

export interface AgencyRequestRepository {
  create(
    request: AgencyIntegrationRequest
  ): Promise<void>;

  findByIdempotencyKey(
    key: string
  ): Promise<AgencyIntegrationRequest | null>;

  update(
    request: AgencyIntegrationRequest
  ): Promise<void>;
}

export interface AgencyResponseRepository {
  save(
    response: AgencyIntegrationResponse
  ): Promise<void>;
}

export interface AgencyDecisionRepository {
  save(
    decision: AgencyDecisionNotification
  ): Promise<void>;

  findByNotificationId(
    notificationId: string
  ): Promise<AgencyDecisionNotification | null>;
}

/* ============================================================
   5. TRANSPORT AND SECURITY CONTRACTS
============================================================ */

export interface AgencyTransportRequest {
  endpoint: string;

  method: "POST" | "GET";

  headers: Record<string, string>;

  body?: unknown;

  timeoutMilliseconds: number;
}

export interface AgencyTransportResponse {
  statusCode: number;

  body: unknown;

  receivedAt: string;
}

export interface AgencyTransport {
  send(
    request: AgencyTransportRequest
  ): Promise<AgencyTransportResponse>;
}

export interface AgencyCredentialProvider {
  /**
   * Credentials must be obtained from a secure secret
   * manager or approved identity provider.
   */
  getAuthorizationHeaders(
    authenticationProfileId: string
  ): Promise<Record<string, string>>;
}

export interface AgencyPayloadHasher {
  hash(payload: unknown): Promise<string>;
}

export interface AgencyClock {
  now(): string;
}

export interface AgencyIdGenerator {
  generate(): string;
}

/* ============================================================
   6. CONSENT AND AUTHORIZATION CONTRACTS
============================================================ */

export interface AgencyDisclosureAuthorization {
  verifyDisclosure(input: {
    memberId: string;
    agencyId: string;
    purpose: string;
    dataCategories: string[];
    consentReference?: string;
  }): Promise<{
    authorized: boolean;
    reason?: string;
  }>;
}

export interface AgencyIntegrationAuthorizer {
  authorize(input: {
    actorId: string;
    agencyId: string;
    operation: AgencyRequestType;
  }): Promise<boolean>;
}

/* ============================================================
   7. AUDIT CONTRACT
============================================================ */

export interface AgencyIntegrationAudit {
  recordEvent(input: {
    actorId: string;
    actorRole: string;
    category: "APPLICATION" | "SYSTEM" | "SECURITY";
    action: string;
    resourceType: string;
    resourceId: string;
    tenantId: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE" | "PENDING";
    occurredAt: string;
    correlationId?: string;
    metadata?: Record<string, string | number | boolean | null>;
  }): Promise<unknown>;
}

/* ============================================================
   8. ERRORS
============================================================ */

export class AgencyIntegrationError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = "AgencyIntegrationError";
  }
}

/* ============================================================
   9. ENGINE DEPENDENCIES
============================================================ */

export interface BenefitsAgencyIntegrationDependencies {
  configurations: AgencyConfigurationRepository;

  requests: AgencyRequestRepository;

  responses: AgencyResponseRepository;

  decisions: AgencyDecisionRepository;

  transport: AgencyTransport;

  credentials: AgencyCredentialProvider;

  payloadHasher: AgencyPayloadHasher;

  disclosureAuthorization: AgencyDisclosureAuthorization;

  integrationAuthorizer: AgencyIntegrationAuthorizer;

  audit: AgencyIntegrationAudit;

  clock: AgencyClock;

  ids: AgencyIdGenerator;
}

/* ============================================================
   10. AGENCY INTEGRATION ENGINE
============================================================ */

export class BenefitsAgencyIntegrationEngine {
  constructor(
    private readonly dependencies:
      BenefitsAgencyIntegrationDependencies
  ) {}

  /* ----------------------------------------------------------
     SUBMIT APPLICATION TO AGENCY
  ---------------------------------------------------------- */

  async submitApplication(input: {
    actorId: string;
    memberId: string;
    agencyId: AgencyId;
    submission: AgencyApplicationSubmission;
    idempotencyKey: string;
  }): Promise<AgencySubmissionResponse> {
    this.validateSubmission(input.submission);

    const configuration =
      await this.requireActiveAgency(
        input.agencyId,
        "APPLICATION_SUBMISSION"
      );

    const authorized =
      await this.dependencies.integrationAuthorizer.authorize({
        actorId: input.actorId,
        agencyId: input.agencyId,
        operation: "APPLICATION_SUBMISSION"
      });

    if (!authorized) {
      throw new AgencyIntegrationError(
        "Actor is not authorized to submit agency applications.",
        "AGENCY_SUBMISSION_NOT_AUTHORIZED"
      );
    }

    const disclosure =
      await this.dependencies.disclosureAuthorization
        .verifyDisclosure({
          memberId: input.memberId,
          agencyId: input.agencyId,
          purpose: "BENEFITS_APPLICATION",
          dataCategories: Object.keys(
            input.submission.authorizedData
          ),
          consentReference:
            input.submission.consentReference
        });

    if (!disclosure.authorized) {
      throw new AgencyIntegrationError(
        "Required disclosure authorization was not established.",
        "DISCLOSURE_NOT_AUTHORIZED"
      );
    }

    const existing =
      await this.dependencies.requests
        .findByIdempotencyKey(input.idempotencyKey);

    if (existing) {
      throw new AgencyIntegrationError(
        "This idempotency key has already been processed. Retrieve the original result.",
        "DUPLICATE_AGENCY_REQUEST"
      );
    }

    const endpoint = this.requireEndpoint(
      configuration,
      "APPLICATION_SUBMISSION"
    );

    const requestId = this.dependencies.ids.generate();

    const payloadHash =
      await this.dependencies.payloadHasher.hash(
        input.submission
      );

    const request: AgencyIntegrationRequest = {
      requestId,
      agencyId: input.agencyId,
      requestType: "APPLICATION_SUBMISSION",
      idempotencyKey: input.idempotencyKey,
      correlationId: input.submission.correlationId,
      payloadHash,
      createdAt: this.dependencies.clock.now(),
      status: "CREATED"
    };

    await this.dependencies.requests.create(request);

    try {
      const headers =
        await this.dependencies.credentials
          .getAuthorizationHeaders(
            configuration.authenticationProfileId
          );

      const response =
        await this.dependencies.transport.send({
          endpoint: endpoint.path,
          method: "POST",
          headers: {
            ...headers,
            "Content-Type": "application/json",
            "Idempotency-Key": input.idempotencyKey,
            "X-Correlation-ID":
              input.submission.correlationId
          },
          body: input.submission,
          timeoutMilliseconds:
            configuration.timeoutMilliseconds
        });

      const parsed = this.parseSubmissionResponse(
        response
      );

      await this.dependencies.requests.update({
        ...request,
        status: parsed.accepted
          ? "ACKNOWLEDGED"
          : "FAILED"
      });

      await this.dependencies.responses.save({
        requestId,
        agencyId: input.agencyId,
        success: parsed.accepted,
        httpStatus: response.statusCode,
        receivedAt: response.receivedAt,
        externalReference: parsed.externalReference,
        errorCode: parsed.rejectionCode
      });

      await this.recordAudit(
        input.actorId,
        input.agencyId,
        requestId,
        "AGENCY_APPLICATION_SUBMITTED",
        parsed.accepted ? "SUCCESS" : "FAILURE",
        input.submission.correlationId
      );

      return parsed;
    } catch {
      /**
       * A timeout does not prove the agency failed to receive
       * the request. Production adapters must reconcile using
       * the same idempotency key before retrying.
       */
      await this.dependencies.requests.update({
        ...request,
        status: "FAILED"
      });

      await this.recordAudit(
        input.actorId,
        input.agencyId,
        requestId,
        "AGENCY_SUBMISSION_FAILED_OR_UNCONFIRMED",
        "FAILURE",
        input.submission.correlationId
      );

      throw new AgencyIntegrationError(
        "Agency submission failed or its result could not be confirmed.",
        "AGENCY_SUBMISSION_UNCONFIRMED"
      );
    }
  }

  /* ----------------------------------------------------------
     CHECK AGENCY APPLICATION STATUS
  ---------------------------------------------------------- */

  async getApplicationStatus(input: {
    actorId: string;
    agencyId: AgencyId;
    agencyApplicationId: string;
  }): Promise<AgencyApplicationStatusResponse> {
    const configuration =
      await this.requireActiveAgency(
        input.agencyId,
        "APPLICATION_STATUS"
      );

    const authorized =
      await this.dependencies.integrationAuthorizer.authorize({
        actorId: input.actorId,
        agencyId: input.agencyId,
        operation: "APPLICATION_STATUS"
      });

    if (!authorized) {
      throw new AgencyIntegrationError(
        "Actor cannot access agency application status.",
        "AGENCY_STATUS_ACCESS_DENIED"
      );
    }

    const endpoint = this.requireEndpoint(
      configuration,
      "APPLICATION_STATUS"
    );

    const headers =
      await this.dependencies.credentials
        .getAuthorizationHeaders(
          configuration.authenticationProfileId
        );

    const response =
      await this.dependencies.transport.send({
        endpoint:
          `${endpoint.path}/${encodeURIComponent(
            input.agencyApplicationId
          )}`,
        method: "GET",
        headers,
        timeoutMilliseconds:
          configuration.timeoutMilliseconds
      });

    if (
      response.statusCode < 200 ||
      response.statusCode >= 300
    ) {
      throw new AgencyIntegrationError(
        "Agency status request was unsuccessful.",
        "AGENCY_STATUS_REQUEST_FAILED"
      );
    }

    return this.parseStatusResponse(response);
  }

  /* ----------------------------------------------------------
     RECEIVE OFFICIAL AGENCY DECISION
  ---------------------------------------------------------- */

  async receiveAgencyDecision(input: {
    actorId: string;
    agencyId: AgencyId;
    notification: AgencyDecisionNotification;
  }): Promise<AgencyDecisionNotification> {
    const configuration =
      await this.requireActiveAgency(
        input.agencyId,
        "DECISION_NOTIFICATION"
      );

    const authorized =
      await this.dependencies.integrationAuthorizer.authorize({
        actorId: input.actorId,
        agencyId: input.agencyId,
        operation: "DECISION_NOTIFICATION"
      });

    if (!authorized) {
      throw new AgencyIntegrationError(
        "Decision notification is not authorized.",
        "AGENCY_DECISION_ACCESS_DENIED"
      );
    }

    const decision = input.notification;

    if (
      decision.agencyId !== input.agencyId ||
      !decision.officialDecisionReference?.trim() ||
      !decision.agencyApplicationId?.trim() ||
      !Number.isFinite(Date.parse(decision.decisionDate))
    ) {
      throw new AgencyIntegrationError(
        "Agency decision notification is invalid.",
        "INVALID_AGENCY_DECISION"
      );
    }

    if (
      !configuration.supportedPrograms.length
    ) {
      throw new AgencyIntegrationError(
        "Agency has no registered supported programs.",
        "AGENCY_PROGRAM_CONFIGURATION_MISSING"
      );
    }

    const existing =
      await this.dependencies.decisions
        .findByNotificationId(decision.notificationId);

    if (existing) {
      return existing;
    }

    /**
     * Production implementations must additionally verify
     * the authenticity of the source, signature or message
     * authentication, agency application linkage, and
     * authoritative decision reference.
     */
    await this.dependencies.decisions.save(decision);

    await this.recordAudit(
      input.actorId,
      input.agencyId,
      decision.notificationId,
      "OFFICIAL_AGENCY_DECISION_RECEIVED",
      "SUCCESS"
    );

    return decision;
  }

  /* ----------------------------------------------------------
     AGENCY CONFIGURATION
  ---------------------------------------------------------- */

  private async requireActiveAgency(
    agencyId: AgencyId,
    operation: AgencyRequestType
  ): Promise<AgencyConfiguration> {
    const configuration =
      await this.dependencies.configurations.findById(
        agencyId
      );

    if (!configuration) {
      throw new AgencyIntegrationError(
        "Agency configuration was not found.",
        "AGENCY_NOT_REGISTERED"
      );
    }

    if (configuration.integrationStatus !== "ACTIVE") {
      throw new AgencyIntegrationError(
        "Agency integration is not active.",
        "AGENCY_INTEGRATION_INACTIVE"
      );
    }

    if (
      !Number.isInteger(configuration.timeoutMilliseconds) ||
      configuration.timeoutMilliseconds <= 0 ||
      !Number.isInteger(configuration.maximumRetries) ||
      configuration.maximumRetries < 0
    ) {
      throw new AgencyIntegrationError(
        "Agency integration settings are invalid.",
        "INVALID_AGENCY_CONFIGURATION"
      );
    }

    this.requireEndpoint(configuration, operation);

    return configuration;
  }

  private requireEndpoint(
    configuration: AgencyConfiguration,
    operation: AgencyRequestType
  ): AgencyEndpoint {
    const endpoint = configuration.endpoints.find(
      item =>
        item.operation === operation &&
        item.enabled
    );

    if (!endpoint) {
      throw new AgencyIntegrationError(
        `Agency operation ${operation} is not configured.`,
        "AGENCY_ENDPOINT_UNAVAILABLE"
      );
    }

    if (
      !endpoint.path.startsWith("https://")
    ) {
      throw new AgencyIntegrationError(
        "Agency endpoints must use HTTPS.",
        "INSECURE_AGENCY_ENDPOINT"
      );
    }

    return endpoint;
  }

  /* ----------------------------------------------------------
     RESPONSE PARSERS
  ---------------------------------------------------------- */

  private parseSubmissionResponse(
    response: AgencyTransportResponse
  ): AgencySubmissionResponse {
    if (
      response.statusCode < 200 ||
      response.statusCode >= 300
    ) {
      return {
        accepted: false,
        receivedAt: response.receivedAt,
        status: "REJECTED",
        rejectionCode: `HTTP_${response.statusCode}`
      };
    }

    const body = response.body as Record<string, unknown>;

    if (
      !body ||
      typeof body !== "object" ||
      typeof body.accepted !== "boolean"
    ) {
      throw new AgencyIntegrationError(
        "Agency returned an invalid submission response.",
        "INVALID_AGENCY_RESPONSE"
      );
    }

    return {
      accepted: body.accepted,

      agencyApplicationId:
        typeof body.agencyApplicationId === "string"
          ? body.agencyApplicationId
          : undefined,

      externalReference:
        typeof body.externalReference === "string"
          ? body.externalReference
          : undefined,

      receivedAt: response.receivedAt,

      status: body.accepted
        ? "RECEIVED"
        : "REJECTED",

      rejectionCode:
        typeof body.rejectionCode === "string"
          ? body.rejectionCode
          : undefined,

      message:
        typeof body.message === "string"
          ? body.message
          : undefined
    };
  }

  private parseStatusResponse(
    response: AgencyTransportResponse
  ): AgencyApplicationStatusResponse {
    const body = response.body as Record<string, unknown>;

    const allowedStatuses = [
      "RECEIVED",
      "UNDER_REVIEW",
      "ADDITIONAL_INFORMATION_REQUIRED",
      "DECIDED",
      "CLOSED"
    ];

    if (
      !body ||
      typeof body !== "object" ||
      typeof body.agencyApplicationId !== "string" ||
      typeof body.status !== "string" ||
      !allowedStatuses.includes(body.status) ||
      typeof body.lastUpdatedAt !== "string" ||
      !Number.isFinite(Date.parse(body.lastUpdatedAt))
    ) {
      throw new AgencyIntegrationError(
        "Agency returned an invalid status response.",
        "INVALID_AGENCY_STATUS_RESPONSE"
      );
    }

    return {
      agencyApplicationId: body.agencyApplicationId,

      status:
        body.status as AgencyApplicationStatusResponse["status"],

      lastUpdatedAt: body.lastUpdatedAt,

      additionalInformationRequired:
        Array.isArray(body.additionalInformationRequired) &&
        body.additionalInformationRequired.every(
          item => typeof item === "string"
        )
          ? body.additionalInformationRequired
          : undefined,

      externalReference:
        typeof body.externalReference === "string"
          ? body.externalReference
          : undefined
    };
  }

  /* ----------------------------------------------------------
     VALIDATION
  ---------------------------------------------------------- */

  private validateSubmission(
    submission: AgencyApplicationSubmission
  ): void {
    if (
      !submission.submissionId?.trim() ||
      !submission.memberReference?.trim() ||
      !submission.programId?.trim() ||
      !submission.applicationReference?.trim() ||
      !submission.correlationId?.trim() ||
      !Number.isFinite(Date.parse(submission.submittedAt))
    ) {
      throw new AgencyIntegrationError(
        "Agency application submission is incomplete.",
        "INVALID_AGENCY_SUBMISSION"
      );
    }

    if (
      !Array.isArray(submission.documentReferences) ||
      !submission.authorizedData ||
      typeof submission.authorizedData !== "object"
    ) {
      throw new AgencyIntegrationError(
        "Agency submission payload is invalid.",
        "INVALID_AGENCY_PAYLOAD"
      );
    }

    if (
      Object.values(submission.authorizedData).some(
        value =>
          !(
            value === null ||
            typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean"
          )
      )
    ) {
      throw new AgencyIntegrationError(
        "Agency payload contains unsupported values.",
        "UNSUPPORTED_AGENCY_DATA"
      );
    }
  }

  /* ----------------------------------------------------------
     AUDIT
  ---------------------------------------------------------- */

  private async recordAudit(
    actorId: string,
    agencyId: string,
    resourceId: string,
    action: string,
    outcome: "SUCCESS" | "DENIED" | "FAILURE" | "PENDING",
    correlationId?: string
  ): Promise<void> {
    await this.dependencies.audit.recordEvent({
      actorId,
      actorRole: "AGENCY_INTEGRATION",
      category: "SYSTEM",
      action,
      resourceType: "AGENCY_INTEGRATION",
      resourceId,
      tenantId: agencyId,
      outcome,
      occurredAt: this.dependencies.clock.now(),
      correlationId,
      metadata: {
        agencyId
      }
    });
  }
}

/* ============================================================
   11. PRODUCTION INTEGRATION REQUIREMENTS
============================================================ */

/**
 * Before connecting a real government agency:
 *
 * - Obtain agency authorization and integration approval.
 * - Implement the agency's documented API or approved protocol.
 * - Configure mutual TLS or the agency-approved authentication.
 * - Validate inbound message signatures and source identity.
 * - Enforce member consent and applicable legal authority.
 * - Implement secure document transfer.
 * - Add retry, reconciliation, and dead-letter handling.
 * - Protect idempotency keys and request records.
 * - Encrypt data in transit and at rest.
 * - Implement API rate limits and monitoring.
 * - Test against an agency sandbox before live access.
 *
 * No live agency connection is created by this module alone.
 */

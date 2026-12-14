
/**
 * BEAST Public Benefits Modernization Engine
 *
 * File: src/api/BenefitsApiController.ts
 *
 * Purpose:
 * Framework-neutral API controller for the public benefits
 * modernization platform.
 *
 * Security:
 * - Authentication is supplied by a trusted middleware adapter.
 * - Authorization is checked for each operation.
 * - Member data is not returned without resource authorization.
 * - Input is validated before engine invocation.
 * - Responses avoid exposing internal exception details.
 *
 * Important:
 * Eligibility navigation is preliminary.
 * Official benefit determinations remain with authorized agencies.
 */

import type {
  UUID
} from "../domain/PublicBenefitsCore";

/* ============================================================
   1. API CONTRACTS
============================================================ */

export type ApiHttpMethod =
  | "GET"
  | "POST"
  | "PATCH"
  | "DELETE";

export type ApiRole =
  | "MEMBER"
  | "CASEWORKER"
  | "SUPERVISOR"
  | "PROGRAM_ADMINISTRATOR"
  | "GOVERNANCE_OFFICER"
  | "AUDITOR"
  | "SYSTEM_SERVICE";

export interface ApiPrincipal {
  actorId: string;

  roles: ApiRole[];

  authenticated: boolean;

  sessionId: string;

  authenticatedAt: string;

  memberId?: string;

  active: boolean;
}

export interface ApiRequest {
  method: ApiHttpMethod;

  path: string;

  params: Record<string, string>;

  query: Record<string, string | undefined>;

  body?: unknown;

  principal?: ApiPrincipal;

  headers: Record<string, string | undefined>;

  correlationId?: string;
}

export interface ApiResponse<T = unknown> {
  statusCode: number;

  headers: Record<string, string>;

  body: {
    success: boolean;
    data?: T;
    error?: {
      code: string;
      message: string;
      correlationId: string;
    };
    metadata: {
      correlationId: string;
      timestamp: string;
      version: string;
    };
  };
}

export interface ApiClock {
  now(): string;
}

export interface ApiIdGenerator {
  generate(): string;
}

/* ============================================================
   2. AUTHORIZATION
============================================================ */

export interface ApiAuthorizationService {
  authorize(input: {
    principal: ApiPrincipal;
    permission: string;
    resourceId?: string;
    purpose: string;
  }): Promise<{
    allowed: boolean;
    reason?: string;
  }>;
}

/* ============================================================
   3. AUDIT
============================================================ */

export interface ApiAuditService {
  record(input: {
    actorId: string;
    action: string;
    resourceType: string;
    resourceId?: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    correlationId: string;
    timestamp: string;
  }): Promise<void>;
}

/* ============================================================
   4. ENGINE SERVICE CONTRACTS
============================================================ */

export interface ApplicationApiService {
  submit(input: {
    memberId: UUID;
    programId: UUID;
    submittedBy: string;
    payload: Record<string, unknown>;
    idempotencyKey: string;
  }): Promise<unknown>;

  getById(
    applicationId: UUID
  ): Promise<unknown | null>;

  getForMember(
    memberId: UUID
  ): Promise<unknown[]>;
}

export interface EligibilityApiService {
  evaluate(input: {
    memberId: UUID;
    programIds: UUID[];
    requestedAt: string;
  }): Promise<unknown>;
}

export interface CaseApiService {
  getById(
    caseId: UUID
  ): Promise<unknown | null>;

  getForMember(
    memberId: UUID
  ): Promise<unknown[]>;
}

export interface ProviderReferralApiService {
  submit(input: {
    actorId: string;
    memberId: UUID;
    providerId: UUID;
    serviceId: UUID;
    consentReference: string;
    idempotencyKey: string;
    purpose: string;
  }): Promise<unknown>;
}

export interface WorkflowApiService {
  start(input: {
    actorId: string;
    memberId: UUID;
    requestId: string;
    idempotencyKey: string;
  }): Promise<unknown>;

  getStatus(
    requestId: string
  ): Promise<unknown | null>;
}

/* ============================================================
   5. DEPENDENCIES
============================================================ */

export interface BenefitsApiDependencies {
  authorization: ApiAuthorizationService;

  audit: ApiAuditService;

  applications: ApplicationApiService;

  eligibility: EligibilityApiService;

  cases: CaseApiService;

  referrals: ProviderReferralApiService;

  workflows: WorkflowApiService;

  clock: ApiClock;

  ids: ApiIdGenerator;
}

/* ============================================================
   6. API ERROR
============================================================ */

export class BenefitsApiError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly statusCode: number
  ) {
    super(message);
    this.name = "BenefitsApiError";
  }
}

/* ============================================================
   7. CONTROLLER
============================================================ */

export class BenefitsApiController {
  private readonly apiVersion = "1.0.0";

  constructor(
    private readonly dependencies: BenefitsApiDependencies
  ) {}

  /* ----------------------------------------------------------
     ROUTE DISPATCH
  ---------------------------------------------------------- */

  async handle(
    request: ApiRequest
  ): Promise<ApiResponse> {
    const correlationId =
      request.correlationId?.trim() ||
      this.dependencies.ids.generate();

    try {
      const principal = this.requirePrincipal(request);

      const normalizedPath = this.normalizePath(
        request.path
      );

      const method = request.method;

      if (
        method === "POST" &&
        normalizedPath === "/api/v1/applications"
      ) {
        return await this.submitApplication(
          request,
          principal,
          correlationId
        );
      }

      if (
        method === "GET" &&
        normalizedPath === "/api/v1/applications"
      ) {
        return await this.listApplications(
          request,
          principal,
          correlationId
        );
      }

      if (
        method === "GET" &&
        normalizedPath.startsWith(
          "/api/v1/applications/"
        )
      ) {
        return await this.getApplication(
          request,
          principal,
          correlationId
        );
      }

      if (
        method === "POST" &&
        normalizedPath === "/api/v1/eligibility/evaluate"
      ) {
        return await this.evaluateEligibility(
          request,
          principal,
          correlationId
        );
      }

      if (
        method === "GET" &&
        normalizedPath === "/api/v1/cases"
      ) {
        return await this.listCases(
          request,
          principal,
          correlationId
        );
      }

      if (
        method === "GET" &&
        normalizedPath.startsWith("/api/v1/cases/")
      ) {
        return await this.getCase(
          request,
          principal,
          correlationId
        );
      }

      if (
        method === "POST" &&
        normalizedPath === "/api/v1/provider-referrals"
      ) {
        return await this.submitProviderReferral(
          request,
          principal,
          correlationId
        );
      }

      if (
        method === "POST" &&
        normalizedPath === "/api/v1/workflows"
      ) {
        return await this.startWorkflow(
          request,
          principal,
          correlationId
        );
      }

      if (
        method === "GET" &&
        normalizedPath.startsWith("/api/v1/workflows/")
      ) {
        return await this.getWorkflowStatus(
          request,
          principal,
          correlationId
        );
      }

      return this.errorResponse(
        404,
        "ROUTE_NOT_FOUND",
        "The requested API route was not found.",
        correlationId
      );
    } catch (error) {
      if (error instanceof BenefitsApiError) {
        return this.errorResponse(
          error.statusCode,
          error.code,
          error.message,
          correlationId
        );
      }

      return this.errorResponse(
        500,
        "INTERNAL_SERVER_ERROR",
        "The request could not be completed.",
        correlationId
      );
    }
  }

  /* ----------------------------------------------------------
     APPLICATION SUBMISSION
  ---------------------------------------------------------- */

  private async submitApplication(
    request: ApiRequest,
    principal: ApiPrincipal,
    correlationId: string
  ): Promise<ApiResponse> {
    const body = this.requireObject(request.body);

    const memberId = this.requireString(
      body.memberId,
      "memberId"
    );

    const programId = this.requireString(
      body.programId,
      "programId"
    );

    const idempotencyKey = this.requireIdempotencyKey(
      request
    );

    await this.requireAuthorization(
      principal,
      "application:create",
      memberId,
      "APPLICATION_SUBMISSION"
    );

    if (
      principal.roles.includes("MEMBER") &&
      principal.memberId !== memberId
    ) {
      throw new BenefitsApiError(
        "Members may only submit applications for themselves.",
        "MEMBER_RESOURCE_ACCESS_DENIED",
        403
      );
    }

    const result =
      await this.dependencies.applications.submit({
        memberId,
        programId,
        submittedBy: principal.actorId,
        payload: this.requireObject(body.payload),
        idempotencyKey
      });

    await this.recordAudit({
      principal,
      action: "APPLICATION_SUBMITTED",
      resourceType: "APPLICATION",
      outcome: "SUCCESS",
      correlationId
    });

    return this.successResponse(
      201,
      result,
      correlationId
    );
  }

  /* ----------------------------------------------------------
     APPLICATION LIST
  ---------------------------------------------------------- */

  private async listApplications(
    request: ApiRequest,
    principal: ApiPrincipal,
    correlationId: string
  ): Promise<ApiResponse> {
    const requestedMemberId =
      request.query.memberId;

    const memberId =
      requestedMemberId ||
      principal.memberId;

    if (!memberId) {
      throw new BenefitsApiError(
        "A member identifier is required.",
        "MEMBER_ID_REQUIRED",
        400
      );
    }

    await this.requireAuthorization(
      principal,
      "application:read",
      memberId,
      "APPLICATION_LIST"
    );

    if (
      principal.roles.includes("MEMBER") &&
      principal.memberId !== memberId
    ) {
      throw new BenefitsApiError(
        "Member access is restricted to their own records.",
        "MEMBER_RESOURCE_ACCESS_DENIED",
        403
      );
    }

    const result =
      await this.dependencies.applications.getForMember(
        memberId
      );

    return this.successResponse(
      200,
      result,
      correlationId
    );
  }

  /* ----------------------------------------------------------
     APPLICATION DETAIL
  ---------------------------------------------------------- */

  private async getApplication(
    request: ApiRequest,
    principal: ApiPrincipal,
    correlationId: string
  ): Promise<ApiResponse> {
    const applicationId = this.pathIdentifier(
      request.path,
      "applications"
    );

    await this.requireAuthorization(
      principal,
      "application:read",
      applicationId,
      "APPLICATION_DETAIL"
    );

    const result =
      await this.dependencies.applications.getById(
        applicationId
      );

    if (!result) {
      throw new BenefitsApiError(
        "Application was not found.",
        "APPLICATION_NOT_FOUND",
        404
      );
    }

    return this.successResponse(
      200,
      result,
      correlationId
    );
  }

  /* ----------------------------------------------------------
     ELIGIBILITY NAVIGATION
  ---------------------------------------------------------- */

  private async evaluateEligibility(
    request: ApiRequest,
    principal: ApiPrincipal,
    correlationId: string
  ): Promise<ApiResponse> {
    const body = this.requireObject(request.body);

    const memberId = this.requireString(
      body.memberId,
      "memberId"
    );

    const programIds = this.requireStringArray(
      body.programIds,
      "programIds"
    );

    await this.requireAuthorization(
      principal,
      "eligibility:evaluate",
      memberId,
      "PRELIMINARY_ELIGIBILITY_NAVIGATION"
    );

    if (
      principal.roles.includes("MEMBER") &&
      principal.memberId !== memberId
    ) {
      throw new BenefitsApiError(
        "Member access is restricted to their own records.",
        "MEMBER_RESOURCE_ACCESS_DENIED",
        403
      );
    }

    const result =
      await this.dependencies.eligibility.evaluate({
        memberId,
        programIds,
        requestedAt: this.dependencies.clock.now()
      });

    return this.successResponse(
      200,
      {
        classification: "PRELIMINARY_NAVIGATION",
        officialDetermination: false,
        result
      },
      correlationId
    );
  }

  /* ----------------------------------------------------------
     CASE LIST
  ---------------------------------------------------------- */

  private async listCases(
    request: ApiRequest,
    principal: ApiPrincipal,
    correlationId: string
  ): Promise<ApiResponse> {
    const memberId =
      request.query.memberId ||
      principal.memberId;

    if (!memberId) {
      throw new BenefitsApiError(
        "A member identifier is required.",
        "MEMBER_ID_REQUIRED",
        400
      );
    }

    await this.requireAuthorization(
      principal,
      "case:read",
      memberId,
      "CASE_LIST"
    );

    if (
      principal.roles.includes("MEMBER") &&
      principal.memberId !== memberId
    ) {
      throw new BenefitsApiError(
        "Member access is restricted to their own cases.",
        "MEMBER_RESOURCE_ACCESS_DENIED",
        403
      );
    }

    const result =
      await this.dependencies.cases.getForMember(
        memberId
      );

    return this.successResponse(
      200,
      result,
      correlationId
    );
  }

  /* ----------------------------------------------------------
     CASE DETAIL
  ---------------------------------------------------------- */

  private async getCase(
    request: ApiRequest,
    principal: ApiPrincipal,
    correlationId: string
  ): Promise<ApiResponse> {
    const caseId = this.pathIdentifier(
      request.path,
      "cases"
    );

    await this.requireAuthorization(
      principal,
      "case:read",
      caseId,
      "CASE_DETAIL"
    );

    const result =
      await this.dependencies.cases.getById(caseId);

    if (!result) {
      throw new BenefitsApiError(
        "Case was not found.",
        "CASE_NOT_FOUND",
        404
      );
    }

    return this.successResponse(
      200,
      result,
      correlationId
    );
  }

  /* ----------------------------------------------------------
     PROVIDER REFERRAL
  ---------------------------------------------------------- */

  private async submitProviderReferral(
    request: ApiRequest,
    principal: ApiPrincipal,
    correlationId: string
  ): Promise<ApiResponse> {
    const body = this.requireObject(request.body);

    const memberId = this.requireString(
      body.memberId,
      "memberId"
    );

    const providerId = this.requireString(
      body.providerId,
      "providerId"
    );

    const serviceId = this.requireString(
      body.serviceId,
      "serviceId"
    );

    const consentReference = this.requireString(
      body.consentReference,
      "consentReference"
    );

    const purpose = this.requireString(
      body.purpose,
      "purpose"
    );

    const idempotencyKey =
      this.requireIdempotencyKey(request);

    await this.requireAuthorization(
      principal,
      "referral:create",
      memberId,
      "PROVIDER_REFERRAL"
    );

    if (
      principal.roles.includes("MEMBER") &&
      principal.memberId !== memberId
    ) {
      throw new BenefitsApiError(
        "Members may only request referrals for themselves.",
        "MEMBER_RESOURCE_ACCESS_DENIED",
        403
      );
    }

    const result =
      await this.dependencies.referrals.submit({
        actorId: principal.actorId,
        memberId,
        providerId,
        serviceId,
        consentReference,
        idempotencyKey,
        purpose
      });

    await this.recordAudit({
      principal,
      action: "PROVIDER_REFERRAL_REQUESTED",
      resourceType: "PROVIDER_REFERRAL",
      outcome: "SUCCESS",
      correlationId
    });

    return this.successResponse(
      202,
      {
        referral: result,
        serviceDeliveryGuaranteed: false
      },
      correlationId
    );
  }

  /* ----------------------------------------------------------
     WORKFLOW START
  ---------------------------------------------------------- */

  private async startWorkflow(
    request: ApiRequest,
    principal: ApiPrincipal,
    correlationId: string
  ): Promise<ApiResponse> {
    const body = this.requireObject(request.body);

    const memberId = this.requireString(
      body.memberId,
      "memberId"
    );

    const requestId = this.requireString(
      body.requestId,
      "requestId"
    );

    const idempotencyKey =
      this.requireIdempotencyKey(request);

    await this.requireAuthorization(
      principal,
      "workflow:create",
      memberId,
      "BENEFITS_WORKFLOW"
    );

    if (
      principal.roles.includes("MEMBER") &&
      principal.memberId !== memberId
    ) {
      throw new BenefitsApiError(
        "Members may only start workflows for themselves.",
        "MEMBER_RESOURCE_ACCESS_DENIED",
        403
      );
    }

    const result =
      await this.dependencies.workflows.start({
        actorId: principal.actorId,
        memberId,
        requestId,
        idempotencyKey
      });

    await this.recordAudit({
      principal,
      action: "BENEFITS_WORKFLOW_STARTED",
      resourceType: "WORKFLOW",
      resourceId: requestId,
      outcome: "SUCCESS",
      correlationId
    });

    return this.successResponse(
      202,
      result,
      correlationId
    );
  }

  /* ----------------------------------------------------------
     WORKFLOW STATUS
  ---------------------------------------------------------- */

  private async getWorkflowStatus(
    request: ApiRequest,
    principal: ApiPrincipal,
    correlationId: string
  ): Promise<ApiResponse> {
    const requestId = this.pathIdentifier(
      request.path,
      "workflows"
    );

    await this.requireAuthorization(
      principal,
      "workflow:read",
      requestId,
      "WORKFLOW_STATUS"
    );

    const result =
      await this.dependencies.workflows.getStatus(
        requestId
      );

    if (!result) {
      throw new BenefitsApiError(
        "Workflow was not found.",
        "WORKFLOW_NOT_FOUND",
        404
      );
    }

    return this.successResponse(
      200,
      result,
      correlationId
    );
  }

  /* ==========================================================
     8. SHARED SECURITY HELPERS
  ========================================================== */

  private requirePrincipal(
    request: ApiRequest
  ): ApiPrincipal {
    const principal = request.principal;

    if (
      !principal ||
      !principal.authenticated ||
      !principal.active ||
      !principal.actorId ||
      !principal.sessionId ||
      !Number.isFinite(
        Date.parse(principal.authenticatedAt)
      )
    ) {
      throw new BenefitsApiError(
        "Authentication is required.",
        "UNAUTHENTICATED",
        401
      );
    }

    return principal;
  }

  private async requireAuthorization(
    principal: ApiPrincipal,
    permission: string,
    resourceId: string,
    purpose: string
  ): Promise<void> {
    const result =
      await this.dependencies.authorization.authorize({
        principal,
        permission,
        resourceId,
        purpose
      });

    if (!result.allowed) {
      await this.recordAudit({
        principal,
        action: permission,
        resourceType: "API_RESOURCE",
        resourceId,
        outcome: "DENIED",
        correlationId: "authorization-denied"
      });

      throw new BenefitsApiError(
        "Access to this resource is not authorized.",
        "ACCESS_DENIED",
        403
      );
    }
  }

  private async recordAudit(input: {
    principal: ApiPrincipal;
    action: string;
    resourceType: string;
    resourceId?: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    correlationId: string;
  }): Promise<void> {
    await this.dependencies.audit.record({
      actorId: input.principal.actorId,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      outcome: input.outcome,
      correlationId: input.correlationId,
      timestamp: this.dependencies.clock.now()
    });
  }

  /* ==========================================================
     9. VALIDATION HELPERS
  ========================================================== */

  private requireObject(
    value: unknown
  ): Record<string, unknown> {
    if (
      !value ||
      typeof value !== "object" ||
      Array.isArray(value)
    ) {
      throw new BenefitsApiError(
        "A valid JSON object is required.",
        "INVALID_REQUEST_BODY",
        400
      );
    }

    return value as Record<string, unknown>;
  }

  private requireString(
    value: unknown,
    field: string
  ): string {
    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.length > 512
    ) {
      throw new BenefitsApiError(
        `Invalid or missing ${field}.`,
        "INVALID_REQUEST_FIELD",
        400
      );
    }

    return value.trim();
  }

  private requireStringArray(
    value: unknown,
    field: string
  ): string[] {
    if (
      !Array.isArray(value) ||
      value.length === 0 ||
      value.length > 100 ||
      !value.every(
        item =>
          typeof item === "string" &&
          item.trim().length > 0 &&
          item.length <= 512
      )
    ) {
      throw new BenefitsApiError(
        `Invalid ${field} array.`,
        "INVALID_REQUEST_FIELD",
        400
      );
    }

    return [...new Set(
      value.map(item => item.trim())
    )];
  }

  private requireIdempotencyKey(
    request: ApiRequest
  ): string {
    const key =
      request.headers["idempotency-key"];

    if (
      !key ||
      key.length < 16 ||
      key.length > 128 ||
      !/^[A-Za-z0-9._:-]+$/.test(key)
    ) {
      throw new BenefitsApiError(
        "A valid Idempotency-Key header is required.",
        "INVALID_IDEMPOTENCY_KEY",
        400
      );
    }

    return key;
  }

  private pathIdentifier(
    path: string,
    collection: string
  ): string {
    const normalized = this.normalizePath(path);

    const prefix = `/api/v1/${collection}/`;

    if (!normalized.startsWith(prefix)) {
      throw new BenefitsApiError(
        "Resource identifier is invalid.",
        "INVALID_RESOURCE_IDENTIFIER",
        400
      );
    }

    const identifier = normalized
      .slice(prefix.length)
      .split("/")[0];

    if (
      !identifier ||
      identifier.length > 128 ||
      !/^[A-Za-z0-9_-]+$/.test(identifier)
    ) {
      throw new BenefitsApiError(
        "Resource identifier is invalid.",
        "INVALID_RESOURCE_IDENTIFIER",
        400
      );
    }

    return identifier;
  }

  private normalizePath(path: string): string {
    const withoutQuery = path.split("?")[0];

    return (
      "/" +
      withoutQuery
        .split("/")
        .filter(Boolean)
        .join("/")
    );
  }

  /* ==========================================================
     10. RESPONSE HELPERS
  ========================================================== */

  private successResponse<T>(
    statusCode: number,
    data: T,
    correlationId: string
  ): ApiResponse<T> {
    return {
      statusCode,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      },
      body: {
        success: true,
        data,
        metadata: {
          correlationId,
          timestamp: this.dependencies.clock.now(),
          version: this.apiVersion
        }
      }
    };
  }

  private errorResponse(
    statusCode: number,
    code: string,
    message: string,
    correlationId: string
  ): ApiResponse {
    return {
      statusCode,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff"
      },
      body: {
        success: false,
        error: {
          code,
          message,
          correlationId
        },
        metadata: {
          correlationId,
          timestamp: this.dependencies.clock.now(),
          version: this.apiVersion
        }
      }
    };
  }
}

/* ============================================================
   11. API SECURITY REQUIREMENTS
============================================================ */

/**
 * Production deployment requirements:
 *
 * 1. Place the controller behind TLS and trusted authentication.
 *
 * 2. Validate session expiration and revocation in middleware.
 *
 * 3. Implement resource-level authorization using actual records.
 *
 * 4. Enforce request-size limits and rate limits.
 *
 * 5. Validate request bodies against versioned schemas.
 *
 * 6. Use database-backed idempotency with unique constraints.
 *
 * 7. Redact personal information from logs and error messages.
 *
 * 8. Protect audit records against unauthorized alteration.
 *
 * 9. Apply CSRF protections where cookie-based authentication
 *    is used.
 *
 * 10. Add pagination and bounded query limits to collection APIs.
 *
 * 11. Use strict CORS allowlists.
 *
 * 12. Conduct penetration testing and independent security review.
 *
 * 13. Never expose agency decision authority through ordinary
 *     member-facing endpoints.
 */

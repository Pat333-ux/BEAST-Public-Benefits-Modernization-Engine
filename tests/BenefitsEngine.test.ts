
/**
 * BEAST Public Benefits Modernization Engine
 *
 * File: tests/BenefitsEngine.test.ts
 *
 * Purpose:
 * Automated regression tests for core benefits engine
 * security, API behavior, provider matching, and pricing.
 *
 * Test framework:
 * Node.js built-in node:test and node:assert/strict.
 *
 * These tests use controlled mocks. They do not establish
 * production readiness or replace integration, security,
 * database, and end-to-end testing.
 */

import test from "node:test";
import assert from "node:assert/strict";

import {
  validateProviderMatchForReferral,
  BenefitsProviderIntegrationEngine
} from "../src/integration/BenefitsProviderIntegration";

import {
  BenefitsApiController,
  type BenefitsApiDependencies,
  type ApiPrincipal,
  type ApiRequest
} from "../src/api/BenefitsApiController";

import type {
  ProviderMatch
} from "../src/domain/PublicBenefitsCore";

/* ============================================================
   1. TEST UTILITIES
============================================================ */

const FIXED_TIME = "2026-12-14T12:00:00.000Z";

function createIdGenerator() {
  let counter = 0;

  return {
    generate(): string {
      counter += 1;
      return `test-id-${counter}`;
    }
  };
}

function createPrincipal(
  overrides: Partial<ApiPrincipal> = {}
): ApiPrincipal {
  return {
    actorId: "test-member-001",
    roles: ["MEMBER"],
    authenticated: true,
    sessionId: "test-session-001",
    authenticatedAt: FIXED_TIME,
    memberId: "member-001",
    active: true,
    ...overrides
  };
}

function createRequest(
  overrides: Partial<ApiRequest> = {}
): ApiRequest {
  return {
    method: "GET",
    path: "/api/v1/unknown",
    params: {},
    query: {},
    headers: {},
    principal: createPrincipal(),
    correlationId: "test-correlation-001",
    ...overrides
  };
}

function createApiDependencies(
  overrides: Partial<BenefitsApiDependencies> = {}
): BenefitsApiDependencies {
  return {
    authorization: {
      authorize: async () => ({
        allowed: true
      })
    },

    audit: {
      record: async () => undefined
    },

    applications: {
      submit: async input => ({
        applicationId: "application-001",
        memberId: input.memberId,
        programId: input.programId,
        status: "SUBMITTED"
      }),

      getById: async () => null,

      getForMember: async () => []
    },

    eligibility: {
      evaluate: async () => ({
        preliminaryStatus: "POTENTIALLY_ELIGIBLE",
        missingEvidence: []
      })
    },

    cases: {
      getById: async () => null,
      getForMember: async () => []
    },

    referrals: {
      submit: async input => ({
        referralId: "referral-001",
        memberId: input.memberId,
        providerId: input.providerId,
        status: "SUBMITTED"
      })
    },

    workflows: {
      start: async () => ({
        workflowId: "workflow-001",
        status: "CREATED"
      }),

      getStatus: async () => null
    },

    clock: {
      now: () => FIXED_TIME
    },

    ids: createIdGenerator(),

    ...overrides
  };
}

function createProviderMatch(
  overrides: Partial<ProviderMatch> = {}
): ProviderMatch {
  return {
    matchId: "match-001",
    memberId: "member-001",
    providerId: "provider-001",
    serviceId: "service-001",

    matchCriteria: {
      geographicCompatibility: true,
      serviceCompatibility: true,
      programCompatibility: true,
      affordabilityReviewed: true
    },

    estimatedCost: 50,
    matchScore: 90,
    memberConsentRequired: false,
    matchedAt: FIXED_TIME,

    ...overrides
  };
}

/* ============================================================
   2. PROVIDER MATCHING TESTS
============================================================ */

test(
  "Provider matching accepts a structurally valid compatible match",
  () => {
    const result = validateProviderMatchForReferral(
      createProviderMatch()
    );

    assert.equal(result.valid, true);
    assert.equal(result.reason, undefined);
  }
);

test(
  "Provider matching rejects missing provider identifiers",
  () => {
    const result = validateProviderMatchForReferral(
      createProviderMatch({
        providerId: ""
      })
    );

    assert.equal(result.valid, false);
    assert.match(
      result.reason ?? "",
      /missing required identifiers/i
    );
  }
);

test(
  "Provider matching rejects missing member identifiers",
  () => {
    const result = validateProviderMatchForReferral(
      createProviderMatch({
        memberId: ""
      })
    );

    assert.equal(result.valid, false);
  }
);

test(
  "Provider matching rejects geographic incompatibility",
  () => {
    const result = validateProviderMatchForReferral(
      createProviderMatch({
        matchCriteria: {
          geographicCompatibility: false,
          serviceCompatibility: true,
          programCompatibility: true,
          affordabilityReviewed: true
        }
      })
    );

    assert.equal(result.valid, false);
    assert.match(
      result.reason ?? "",
      /compatibility checks/i
    );
  }
);

test(
  "Provider matching rejects service incompatibility",
  () => {
    const result = validateProviderMatchForReferral(
      createProviderMatch({
        matchCriteria: {
          geographicCompatibility: true,
          serviceCompatibility: false,
          programCompatibility: true,
          affordabilityReviewed: true
        }
      })
    );

    assert.equal(result.valid, false);
  }
);

test(
  "Provider matching rejects program incompatibility",
  () => {
    const result = validateProviderMatchForReferral(
      createProviderMatch({
        matchCriteria: {
          geographicCompatibility: true,
          serviceCompatibility: true,
          programCompatibility: false,
          affordabilityReviewed: true
        }
      })
    );

    assert.equal(result.valid, false);
  }
);

test(
  "Provider matching rejects referrals requiring member consent",
  () => {
    const result = validateProviderMatchForReferral(
      createProviderMatch({
        memberConsentRequired: true
      })
    );

    assert.equal(result.valid, false);
    assert.match(
      result.reason ?? "",
      /consent/i
    );
  }
);

/* ============================================================
   3. PROVIDER PRICING TESTS
============================================================ */

function createProviderEngine():
  BenefitsProviderIntegrationEngine {
  return new BenefitsProviderIntegrationEngine({
    integrations: {
      findByProviderId: async () => null
    },

    referrals: {
      findById: async () => null,
      findByIdempotencyKey: async () => null,
      create: async () => undefined,
      updateStatus: async () => undefined
    },

    consents: {
      findByReference: async () => null
    },

    verification: {
      getVerificationLevel: async () => "UNVERIFIED"
    },

    integrationAuthorizer: {
      authorize: async () => false
    },

    disclosureAuthorizer: {
      authorizeDisclosure: async () => ({
        authorized: false
      })
    },

    transport: {
      send: async () => ({
        statusCode: 500,
        body: {},
        receivedAt: FIXED_TIME
      })
    },

    credentials: {
      getHeaders: async () => ({})
    },

    audit: {
      record: async () => undefined
    },

    clock: {
      now: () => FIXED_TIME
    },

    ids: createIdGenerator()
  });
}

function createPrice(
  overrides: Record<string, unknown> = {}
) {
  return {
    providerId: "provider-001",
    serviceId: "service-001",
    amount: 100,
    currency: "USD",
    pricingUnit: "MONTH",
    scopeKey: "standard-service",
    effectiveDate: "2026-01-01",
    priceType: "FIXED" as const,
    source: "PROVIDER_PUBLISHED" as const,
    ...overrides
  };
}

test(
  "Provider pricing identifies comparable prices",
  () => {
    const engine = createProviderEngine();

    const result = engine.comparePricing([
      createPrice({ amount: 100 }),
      createPrice({
        providerId: "provider-002",
        amount: 75
      }),
      createPrice({
        providerId: "provider-003",
        amount: 125
      })
    ]);

    assert.equal(result.comparable, true);
    assert.equal(result.providerCount, 3);
    assert.equal(result.lowestPrice?.amount, 75);
    assert.equal(result.highestPrice?.amount, 125);
  }
);

test(
  "Provider pricing rejects comparisons across different currencies",
  () => {
    const engine = createProviderEngine();

    const result = engine.comparePricing([
      createPrice({ amount: 100, currency: "USD" }),
      createPrice({
        providerId: "provider-002",
        amount: 90,
        currency: "CAD"
      })
    ]);

    assert.equal(result.comparable, false);
    assert.match(
      result.reason ?? "",
      /currency/i
    );
  }
);

test(
  "Provider pricing rejects comparisons across different units",
  () => {
    const engine = createProviderEngine();

    const result = engine.comparePricing([
      createPrice({ pricingUnit: "MONTH" }),
      createPrice({
        providerId: "provider-002",
        pricingUnit: "DAY"
      })
    ]);

    assert.equal(result.comparable, false);
  }
);

test(
  "Provider pricing rejects comparisons across different service scopes",
  () => {
    const engine = createProviderEngine();

    const result = engine.comparePricing([
      createPrice({ scopeKey: "basic" }),
      createPrice({
        providerId: "provider-002",
        scopeKey: "premium"
      })
    ]);

    assert.equal(result.comparable, false);
  }
);

test(
  "Provider pricing handles an empty price collection",
  () => {
    const engine = createProviderEngine();

    const result = engine.comparePricing([]);

    assert.equal(result.comparable, false);
    assert.equal(result.providerCount, 0);
  }
);

/* ============================================================
   4. API AUTHENTICATION TESTS
============================================================ */

test(
  "API rejects requests without an authenticated principal",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        principal: undefined
      })
    );

    assert.equal(response.statusCode, 401);
    assert.equal(response.body.success, false);
    assert.equal(
      response.body.error?.code,
      "UNAUTHENTICATED"
    );
  }
);

test(
  "API rejects inactive authenticated principals",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        principal: createPrincipal({
          active: false
        })
      })
    );

    assert.equal(response.statusCode, 401);
  }
);

test(
  "API rejects principals without valid authentication timestamps",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        principal: createPrincipal({
          authenticatedAt: "invalid-date"
        })
      })
    );

    assert.equal(response.statusCode, 401);
  }
);

/* ============================================================
   5. API ROUTING TESTS
============================================================ */

test(
  "API returns a consistent 404 response for unknown routes",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        path: "/api/v1/unknown-resource"
      })
    );

    assert.equal(response.statusCode, 404);
    assert.equal(response.body.success, false);
    assert.equal(
      response.body.error?.code,
      "ROUTE_NOT_FOUND"
    );
  }
);

test(
  "API responses include correlation identifiers",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        correlationId: "correlation-test-123"
      })
    );

    assert.equal(
      response.body.metadata.correlationId,
      "correlation-test-123"
    );
  }
);

test(
  "API responses prevent ordinary caching",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest()
    );

    assert.equal(
      response.headers["Cache-Control"],
      "no-store"
    );
  }
);

/* ============================================================
   6. API AUTHORIZATION TESTS
============================================================ */

test(
  "API denies unauthorized application submissions",
  async () => {
    let auditRecorded = false;

    const dependencies = createApiDependencies({
      authorization: {
        authorize: async () => ({
          allowed: false,
          reason: "Test authorization denial"
        })
      },

      audit: {
        record: async () => {
          auditRecorded = true;
        }
      }
    });

    const controller = new BenefitsApiController(
      dependencies
    );

    const response = await controller.handle(
      createRequest({
        method: "POST",
        path: "/api/v1/applications",
        headers: {
          "idempotency-key": "test-key-123456789"
        },
        body: {
          memberId: "member-001",
          programId: "program-001",
          payload: {}
        }
      })
    );

    assert.equal(response.statusCode, 403);
    assert.equal(
      response.body.error?.code,
      "ACCESS_DENIED"
    );
    assert.equal(auditRecorded, true);
  }
);

test(
  "API prevents members from submitting applications for another member",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        method: "POST",
        path: "/api/v1/applications",
        headers: {
          "idempotency-key": "test-key-123456789"
        },
        body: {
          memberId: "different-member",
          programId: "program-001",
          payload: {}
        }
      })
    );

    assert.equal(response.statusCode, 403);
    assert.equal(
      response.body.error?.code,
      "MEMBER_RESOURCE_ACCESS_DENIED"
    );
  }
);

/* ============================================================
   7. ELIGIBILITY NAVIGATION TESTS
============================================================ */

test(
  "Eligibility API clearly labels its result as preliminary",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        method: "POST",
        path: "/api/v1/eligibility/evaluate",
        body: {
          memberId: "member-001",
          programIds: ["program-001"]
        }
      })
    );

    assert.equal(response.statusCode, 200);
    assert.equal(response.body.success, true);

    const data = response.body.data as {
      classification: string;
      officialDetermination: boolean;
    };

    assert.equal(
      data.classification,
      "PRELIMINARY_NAVIGATION"
    );

    assert.equal(
      data.officialDetermination,
      false
    );
  }
);

test(
  "Eligibility API rejects missing program identifiers",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        method: "POST",
        path: "/api/v1/eligibility/evaluate",
        body: {
          memberId: "member-001",
          programIds: []
        }
      })
    );

    assert.equal(response.statusCode, 400);
    assert.equal(
      response.body.error?.code,
      "INVALID_REQUEST_FIELD"
    );
  }
);

/* ============================================================
   8. APPLICATION INPUT VALIDATION
============================================================ */

test(
  "Application API rejects missing member identifiers",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        method: "POST",
        path: "/api/v1/applications",
        headers: {
          "idempotency-key": "test-key-123456789"
        },
        body: {
          programId: "program-001",
          payload: {}
        }
      })
    );

    assert.equal(response.statusCode, 400);
  }
);

test(
  "Application API rejects missing idempotency keys",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        method: "POST",
        path: "/api/v1/applications",
        body: {
          memberId: "member-001",
          programId: "program-001",
          payload: {}
        }
      })
    );

    assert.equal(response.statusCode, 400);
    assert.equal(
      response.body.error?.code,
      "INVALID_IDEMPOTENCY_KEY"
    );
  }
);

test(
  "Application API accepts valid submission input",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        method: "POST",
        path: "/api/v1/applications",
        headers: {
          "idempotency-key": "test-key-123456789"
        },
        body: {
          memberId: "member-001",
          programId: "program-001",
          payload: {
            householdSize: 2
          }
        }
      })
    );

    assert.equal(response.statusCode, 201);
    assert.equal(response.body.success, true);
  }
);

/* ============================================================
   9. PROVIDER REFERRAL API TESTS
============================================================ */

test(
  "Provider referral API requires consent reference",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        method: "POST",
        path: "/api/v1/provider-referrals",
        headers: {
          "idempotency-key": "referral-key-123456"
        },
        body: {
          memberId: "member-001",
          providerId: "provider-001",
          serviceId: "service-001",
          purpose: "Housing assistance"
        }
      })
    );

    assert.equal(response.statusCode, 400);
  }
);

test(
  "Provider referral response does not guarantee service delivery",
  async () => {
    const controller = new BenefitsApiController(
      createApiDependencies()
    );

    const response = await controller.handle(
      createRequest({
        method: "POST",
        path: "/api/v1/provider-referrals",
        headers: {
          "idempotency-key": "referral-key-123456"
        },
        body: {
          memberId: "member-001",
          providerId: "provider-001",
          serviceId: "service-001",
          consentReference: "consent-001",
          purpose: "Housing assistance"
        }
      })
    );

    assert.equal(response.statusCode, 202);

    const data = response.body.data as {
      serviceDeliveryGuaranteed: boolean;
    };

    assert.equal(
      data.serviceDeliveryGuaranteed,
      false
    );
  }
);

/* ============================================================
   10. ERROR HANDLING TESTS
============================================================ */

test(
  "API does not expose internal exception messages",
  async () => {
    const dependencies = createApiDependencies({
      eligibility: {
        evaluate: async () => {
          throw new Error(
            "Sensitive internal database connection details"
          );
        }
      }
    });

    const controller = new BenefitsApiController(
      dependencies
    );

    const response = await controller.handle(
      createRequest({
        method: "POST",
        path: "/api/v1/eligibility/evaluate",
        body: {
          memberId: "member-001",
          programIds: ["program-001"]
        }
      })
    );

    assert.equal(response.statusCode, 500);

    assert.notEqual(
      response.body.error?.message,
      "Sensitive internal database connection details"
    );

    assert.equal(
      response.body.error?.message,
      "The request could not be completed."
    );
  }
);

/* ============================================================
   11. REGRESSION TEST INVENTORY
============================================================ */

export const BENEFITS_ENGINE_TEST_COVERAGE = [
  "provider-match-validity",
  "provider-match-identifiers",
  "provider-geographic-compatibility",
  "provider-service-compatibility",
  "provider-program-compatibility",
  "provider-member-consent",
  "provider-price-comparison",
  "provider-currency-comparison",
  "provider-unit-comparison",
  "provider-scope-comparison",
  "provider-empty-pricing",
  "api-authentication",
  "api-principal-activity",
  "api-authentication-timestamp",
  "api-route-not-found",
  "api-correlation-id",
  "api-cache-control",
  "api-authorization-denial",
  "api-member-resource-isolation",
  "eligibility-preliminary-classification",
  "eligibility-input-validation",
  "application-input-validation",
  "application-idempotency",
  "application-submission",
  "provider-referral-consent",
  "provider-referral-delivery-disclaimer",
  "api-error-redaction"
] as const;

/**
 * Additional production test suites still required:
 *
 * - Database migration and rollback tests.
 * - PostgreSQL transaction and concurrency tests.
 * - Resource allocation race-condition tests.
 * - Consent revocation and expiration integration tests.
 * - Provider authentication and signature verification tests.
 * - Agency integration contract tests.
 * - Workflow pause, recovery, and retry tests.
 * - Document upload and malware scanning tests.
 * - Encryption and key-rotation tests.
 * - Row-level security and privilege escalation tests.
 * - Accessibility and usability tests.
 * - Load, resilience, and disaster recovery tests.
 */

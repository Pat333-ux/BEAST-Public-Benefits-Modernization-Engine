
/**
 * BEAST Public Benefits Modernization Engine
 *
 * File: src/integration/BenefitsProviderIntegration.ts
 *
 * Purpose:
 * Provide a vendor-neutral integration boundary for external
 * healthcare, housing, food, transportation, childcare,
 * employment, and community-service providers.
 *
 * Design principles:
 * - Explicit member consent and disclosure authorization.
 * - Provider identity and verification checks.
 * - Comparable pricing only when pricing units match.
 * - Idempotent referral submission.
 * - Auditable external status synchronization.
 * - No assumption that a referral equals service delivery.
 */

import type {
  BenefitCategory,
  ProviderMatch
} from "../domain/PublicBenefitsCore";

/* ============================================================
   1. IDENTIFIERS AND ENUMERATIONS
============================================================ */

export type ProviderIntegrationId = string;
export type ProviderExternalId = string;
export type ProviderReferralId = string;
export type ProviderServiceId = string;

export type ProviderIntegrationStatus =
  | "PENDING"
  | "ACTIVE"
  | "SUSPENDED"
  | "INACTIVE";

export type ProviderReferralStatus =
  | "CREATED"
  | "SUBMITTED"
  | "ACKNOWLEDGED"
  | "ACCEPTED"
  | "WAITLISTED"
  | "SCHEDULED"
  | "SERVICE_STARTED"
  | "SERVICE_COMPLETED"
  | "DECLINED"
  | "CANCELLED"
  | "FAILED";

export type ProviderVerificationLevel =
  | "UNVERIFIED"
  | "IDENTITY_VERIFIED"
  | "CREDENTIALS_VERIFIED"
  | "CONTRACT_VERIFIED"
  | "SUSPENDED";

export type ProviderAvailabilityStatus =
  | "AVAILABLE"
  | "LIMITED"
  | "WAITLISTED"
  | "UNAVAILABLE"
  | "UNKNOWN";

/* ============================================================
   2. PROVIDER INTEGRATION CONFIGURATION
============================================================ */

export interface ProviderIntegrationConfiguration {
  integrationId: ProviderIntegrationId;

  providerId: string;

  providerName: string;

  status: ProviderIntegrationStatus;

  supportedCategories: BenefitCategory[];

  supportedOperations: Array<
    | "CATALOG"
    | "AVAILABILITY"
    | "PRICING"
    | "REFERRAL"
    | "REFERRAL_STATUS"
    | "SERVICE_COMPLETION"
  >;

  baseEndpoint: string;

  authenticationProfileId: string;

  timeoutMilliseconds: number;

  maximumRetries: number;

  createdAt: string;

  updatedAt: string;
}

/* ============================================================
   3. PROVIDER CATALOG
============================================================ */

export interface ProviderCatalogService {
  serviceId: ProviderServiceId;

  externalServiceId: ProviderExternalId;

  name: string;

  description?: string;

  category: BenefitCategory;

  geographicServiceAreas: string[];

  availability: ProviderAvailabilityStatus;

  acceptedPrograms: string[];

  eligibilityRestrictions?: string[];

  updatedAt: string;
}

export interface ProviderCatalogResponse {
  providerId: string;

  providerName: string;

  verificationLevel: ProviderVerificationLevel;

  services: ProviderCatalogService[];

  retrievedAt: string;

  catalogVersion?: string;
}

/* ============================================================
   4. PRICING AND COMPARISON
============================================================ */

export interface ProviderPrice {
  providerId: string;

  serviceId: string;

  amount: number;

  currency: string;

  pricingUnit: string;

  scopeKey: string;

  effectiveDate: string;

  expirationDate?: string;

  priceType:
    | "FIXED"
    | "ESTIMATED"
    | "HOURLY"
    | "DAILY"
    | "MONTHLY"
    | "NEGOTIATED"
    | "NO_COST";

  source:
    | "PROVIDER_PUBLISHED"
    | "CONTRACT"
    | "AUTHORIZED_API"
    | "MANUAL_VERIFICATION";

  verifiedAt?: string;
}

export interface ComparableProviderPrice {
  comparable: boolean;

  comparisonKey?: string;

  lowestPrice?: ProviderPrice;

  highestPrice?: ProviderPrice;

  providerCount: number;

  reason?: string;
}

/* ============================================================
   5. AVAILABILITY
============================================================ */

export interface ProviderAvailabilityRequest {
  providerId: string;

  serviceId: string;

  serviceArea: string;

  requestedStartDate?: string;

  requestedEndDate?: string;

  requestedQuantity?: number;
}

export interface ProviderAvailabilityResponse {
  providerId: string;

  serviceId: string;

  status: ProviderAvailabilityStatus;

  availableFrom?: string;

  availableUntil?: string;

  capacity?: number;

  lastConfirmedAt: string;
}

/* ============================================================
   6. CONSENT AND REFERRAL TYPES
============================================================ */

export interface ProviderReferralConsent {
  consentReference: string;

  memberId: string;

  providerId: string;

  purpose: string;

  permittedDataCategories: string[];

  permittedActions: Array<
    "SUBMIT_REFERRAL"
    | "CHECK_STATUS"
    | "SHARE_DOCUMENT_REFERENCE"
    | "RECEIVE_SERVICE_UPDATE"
  >;

  grantedAt: string;

  expiresAt?: string;

  revokedAt?: string;
}

export interface ProviderReferralRequest {
  referralId: ProviderReferralId;

  memberId: string;

  providerId: string;

  serviceId: string;

  category: BenefitCategory;

  consentReference: string;

  idempotencyKey: string;

  requestedAt: string;

  /**
   * Data fields are limited to the categories approved
   * for disclosure by the member or legal representative.
   */
  authorizedMemberData: Record<
    string,
    string | number | boolean | null
  >;

  serviceArea: string;

  correlationId: string;
}

export interface ProviderReferralResponse {
  referralId: ProviderReferralId;

  externalReferralId?: ProviderExternalId;

  providerId: string;

  status: ProviderReferralStatus;

  acknowledgedAt: string;

  appointmentReference?: string;

  messageCode?: string;
}

/* ============================================================
   7. PROVIDER STATUS UPDATES
============================================================ */

export interface ProviderReferralStatusUpdate {
  updateId: string;

  providerId: string;

  externalReferralId: string;

  referralId: ProviderReferralId;

  status: ProviderReferralStatus;

  updatedAt: string;

  reasonCode?: string;

  serviceCompletionReference?: string;

  correlationId: string;
}

/* ============================================================
   8. SECURITY AND REPOSITORY CONTRACTS
============================================================ */

export interface ProviderIntegrationRepository {
  findByProviderId(
    providerId: string
  ): Promise<ProviderIntegrationConfiguration | null>;
}

export interface ProviderReferralRepository {
  findById(
    referralId: string
  ): Promise<ProviderReferralRequest | null>;

  findByIdempotencyKey(
    key: string
  ): Promise<ProviderReferralRequest | null>;

  create(
    referral: ProviderReferralRequest
  ): Promise<void>;

  updateStatus(
    referralId: string,
    status: ProviderReferralStatus
  ): Promise<void>;
}

export interface ProviderConsentRepository {
  findByReference(
    reference: string
  ): Promise<ProviderReferralConsent | null>;
}

export interface ProviderVerificationRepository {
  getVerificationLevel(
    providerId: string
  ): Promise<ProviderVerificationLevel>;
}

export interface ProviderIntegrationAuthorizer {
  authorize(input: {
    actorId: string;
    providerId: string;
    action: string;
  }): Promise<boolean>;
}

export interface ProviderDisclosureAuthorizer {
  authorizeDisclosure(input: {
    memberId: string;
    providerId: string;
    consentReference: string;
    purpose: string;
    dataCategories: string[];
    action: string;
  }): Promise<{
    authorized: boolean;
    reason?: string;
  }>;
}

/* ============================================================
   9. TRANSPORT CONTRACT
============================================================ */

export interface ProviderTransportRequest {
  url: string;

  method: "GET" | "POST";

  headers: Record<string, string>;

  body?: unknown;

  timeoutMilliseconds: number;
}

export interface ProviderTransportResponse {
  statusCode: number;

  body: unknown;

  receivedAt: string;
}

export interface ProviderTransport {
  send(
    request: ProviderTransportRequest
  ): Promise<ProviderTransportResponse>;
}

export interface ProviderCredentialProvider {
  getHeaders(
    authenticationProfileId: string
  ): Promise<Record<string, string>>;
}

export interface ProviderClock {
  now(): string;
}

export interface ProviderIdGenerator {
  generate(): string;
}

/* ============================================================
   10. AUDIT
============================================================ */

export interface ProviderIntegrationAudit {
  record(input: {
    actorId: string;
    providerId: string;
    action: string;
    resourceId: string;
    outcome: "SUCCESS" | "DENIED" | "FAILURE";
    occurredAt: string;
    correlationId?: string;
    metadata?: Record<string, string | number | boolean | null>;
  }): Promise<void>;
}

/* ============================================================
   11. DEPENDENCIES
============================================================ */

export interface BenefitsProviderIntegrationDependencies {
  integrations: ProviderIntegrationRepository;

  referrals: ProviderReferralRepository;

  consents: ProviderConsentRepository;

  verification: ProviderVerificationRepository;

  integrationAuthorizer: ProviderIntegrationAuthorizer;

  disclosureAuthorizer: ProviderDisclosureAuthorizer;

  transport: ProviderTransport;

  credentials: ProviderCredentialProvider;

  audit: ProviderIntegrationAudit;

  clock: ProviderClock;

  ids: ProviderIdGenerator;
}

/* ============================================================
   12. ENGINE ERROR
============================================================ */

export class ProviderIntegrationError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = "ProviderIntegrationError";
  }
}

/* ============================================================
   13. PROVIDER INTEGRATION ENGINE
============================================================ */

export class BenefitsProviderIntegrationEngine {
  constructor(
    private readonly dependencies:
      BenefitsProviderIntegrationDependencies
  ) {}

  /* ----------------------------------------------------------
     PROVIDER CATALOG
  ---------------------------------------------------------- */

  async retrieveProviderCatalog(input: {
    actorId: string;
    providerId: string;
  }): Promise<ProviderCatalogResponse> {
    const configuration =
      await this.requireActiveIntegration(
        input.providerId,
        "CATALOG"
      );

    await this.requireActorAuthorization(
      input.actorId,
      input.providerId,
      "RETRIEVE_CATALOG"
    );

    const response = await this.sendRequest(
      configuration,
      "GET",
      "/catalog"
    );

    this.requireSuccessfulResponse(response);

    const body = response.body as Record<string, unknown>;

    if (
      !body ||
      typeof body !== "object" ||
      !Array.isArray(body.services)
    ) {
      throw new ProviderIntegrationError(
        "Provider catalog response is invalid.",
        "INVALID_PROVIDER_CATALOG"
      );
    }

    const result = body as unknown as ProviderCatalogResponse;

    if (
      result.providerId !== input.providerId ||
      !Array.isArray(result.services)
    ) {
      throw new ProviderIntegrationError(
        "Provider identity does not match catalog response.",
        "PROVIDER_IDENTITY_MISMATCH"
      );
    }

    await this.dependencies.audit.record({
      actorId: input.actorId,
      providerId: input.providerId,
      action: "PROVIDER_CATALOG_RETRIEVED",
      resourceId: input.providerId,
      outcome: "SUCCESS",
      occurredAt: this.dependencies.clock.now()
    });

    return result;
  }

  /* ----------------------------------------------------------
     PROVIDER AVAILABILITY
  ---------------------------------------------------------- */

  async checkAvailability(input: {
    actorId: string;
    request: ProviderAvailabilityRequest;
  }): Promise<ProviderAvailabilityResponse> {
    const configuration =
      await this.requireActiveIntegration(
        input.request.providerId,
        "AVAILABILITY"
      );

    await this.requireActorAuthorization(
      input.actorId,
      input.request.providerId,
      "CHECK_AVAILABILITY"
    );

    const response = await this.sendRequest(
      configuration,
      "POST",
      "/availability",
      input.request
    );

    this.requireSuccessfulResponse(response);

    const result =
      response.body as ProviderAvailabilityResponse;

    if (
      !result ||
      result.providerId !== input.request.providerId ||
      result.serviceId !== input.request.serviceId ||
      !this.isAvailabilityStatus(result.status) ||
      !Number.isFinite(Date.parse(result.lastConfirmedAt))
    ) {
      throw new ProviderIntegrationError(
        "Provider availability response is invalid.",
        "INVALID_PROVIDER_AVAILABILITY"
      );
    }

    return result;
  }

  /* ----------------------------------------------------------
     PROVIDER PRICING
  ---------------------------------------------------------- */

  async retrievePricing(input: {
    actorId: string;
    providerId: string;
    serviceId: string;
  }): Promise<ProviderPrice[]> {
    const configuration =
      await this.requireActiveIntegration(
        input.providerId,
        "PRICING"
      );

    await this.requireActorAuthorization(
      input.actorId,
      input.providerId,
      "RETRIEVE_PRICING"
    );

    const response = await this.sendRequest(
      configuration,
      "GET",
      `/services/${encodeURIComponent(
        input.serviceId
      )}/pricing`
    );

    this.requireSuccessfulResponse(response);

    if (!Array.isArray(response.body)) {
      throw new ProviderIntegrationError(
        "Provider pricing response is invalid.",
        "INVALID_PROVIDER_PRICING"
      );
    }

    const prices = response.body as ProviderPrice[];

    for (const price of prices) {
      if (
        price.providerId !== input.providerId ||
        price.serviceId !== input.serviceId ||
        !Number.isFinite(price.amount) ||
        price.amount < 0 ||
        !price.currency?.trim() ||
        !price.pricingUnit?.trim() ||
        !price.scopeKey?.trim() ||
        !Number.isFinite(Date.parse(price.effectiveDate))
      ) {
        throw new ProviderIntegrationError(
          "Provider supplied invalid pricing information.",
          "INVALID_PROVIDER_PRICE_RECORD"
        );
      }
    }

    return prices;
  }

  /* ----------------------------------------------------------
     COMPARABLE PRICING
  ---------------------------------------------------------- */

  comparePricing(
    prices: ProviderPrice[]
  ): ComparableProviderPrice {
    if (prices.length === 0) {
      return {
        comparable: false,
        providerCount: 0,
        reason: "No verified pricing records were supplied."
      };
    }

    const first = prices[0];

    const comparisonKey = [
      first.currency,
      first.pricingUnit,
      first.scopeKey
    ].join("|");

    const allComparable = prices.every(price =>
      price.currency === first.currency &&
      price.pricingUnit === first.pricingUnit &&
      price.scopeKey === first.scopeKey
    );

    if (!allComparable) {
      return {
        comparable: false,
        providerCount: prices.length,
        reason:
          "Currency, pricing unit, or service scope differs."
      };
    }

    const sorted = [...prices].sort(
      (a, b) => a.amount - b.amount
    );

    return {
      comparable: true,
      comparisonKey,
      lowestPrice: sorted[0],
      highestPrice: sorted[sorted.length - 1],
      providerCount: sorted.length
    };
  }

  /* ----------------------------------------------------------
     SUBMIT CONSENT-AUTHORIZED REFERRAL
  ---------------------------------------------------------- */

  async submitReferral(input: {
    actorId: string;
    referral: ProviderReferralRequest;
  }): Promise<ProviderReferralResponse> {
    const referral = input.referral;

    this.validateReferral(referral);

    const configuration =
      await this.requireActiveIntegration(
        referral.providerId,
        "REFERRAL"
      );

    const verification =
      await this.dependencies.verification
        .getVerificationLevel(referral.providerId);

    if (
      verification !== "CREDENTIALS_VERIFIED" &&
      verification !== "CONTRACT_VERIFIED"
    ) {
      throw new ProviderIntegrationError(
        "Provider does not meet the configured verification requirement.",
        "PROVIDER_VERIFICATION_INSUFFICIENT"
      );
    }

    await this.requireActorAuthorization(
      input.actorId,
      referral.providerId,
      "SUBMIT_REFERRAL"
    );

    const consent =
      await this.dependencies.consents.findByReference(
        referral.consentReference
      );

    if (
      !consent ||
      consent.memberId !== referral.memberId ||
      consent.providerId !== referral.providerId ||
      consent.revokedAt ||
      (
        consent.expiresAt &&
        Date.parse(consent.expiresAt) <=
          Date.now()
      )
    ) {
      throw new ProviderIntegrationError(
        "Referral consent is missing, revoked, expired, or does not match.",
        "PROVIDER_REFERRAL_CONSENT_INVALID"
      );
    }

    if (
      !consent.permittedActions.includes(
        "SUBMIT_REFERRAL"
      )
    ) {
      throw new ProviderIntegrationError(
        "Consent does not authorize referral submission.",
        "REFERRAL_ACTION_NOT_CONSENTED"
      );
    }

    const disclosure =
      await this.dependencies.disclosureAuthorizer
        .authorizeDisclosure({
          memberId: referral.memberId,
          providerId: referral.providerId,
          consentReference: referral.consentReference,
          purpose: "SERVICE_REFERRAL",
          dataCategories: Object.keys(
            referral.authorizedMemberData
          ),
          action: "SUBMIT_REFERRAL"
        });

    if (!disclosure.authorized) {
      throw new ProviderIntegrationError(
        "Member information cannot be disclosed for this referral.",
        "REFERRAL_DISCLOSURE_DENIED"
      );
    }

    const existing =
      await this.dependencies.referrals
        .findByIdempotencyKey(
          referral.idempotencyKey
        );

    if (existing) {
      throw new ProviderIntegrationError(
        "Referral idempotency key has already been used.",
        "DUPLICATE_PROVIDER_REFERRAL"
      );
    }

    await this.dependencies.referrals.create(referral);

    try {
      const response = await this.sendRequest(
        configuration,
        "POST",
        "/referrals",
        referral,
        referral.idempotencyKey
      );

      this.requireSuccessfulResponse(response);

      const body =
        response.body as Record<string, unknown>;

      if (
        !body ||
        typeof body.status !== "string" ||
        !this.isReferralStatus(body.status)
      ) {
        throw new ProviderIntegrationError(
          "Provider referral response is invalid.",
          "INVALID_PROVIDER_REFERRAL_RESPONSE"
        );
      }

      const result: ProviderReferralResponse = {
        referralId: referral.referralId,

        externalReferralId:
          typeof body.externalReferralId === "string"
            ? body.externalReferralId
            : undefined,

        providerId: referral.providerId,

        status: body.status,

        acknowledgedAt: response.receivedAt,

        appointmentReference:
          typeof body.appointmentReference === "string"
            ? body.appointmentReference
            : undefined,

        messageCode:
          typeof body.messageCode === "string"
            ? body.messageCode
            : undefined
      };

      await this.dependencies.referrals.updateStatus(
        referral.referralId,
        result.status
      );

      await this.dependencies.audit.record({
        actorId: input.actorId,
        providerId: referral.providerId,
        action: "PROVIDER_REFERRAL_SUBMITTED",
        resourceId: referral.referralId,
        outcome: "SUCCESS",
        occurredAt: this.dependencies.clock.now(),
        correlationId: referral.correlationId
      });

      return result;
    } catch {
      /**
       * Preserve the referral record for reconciliation.
       * Do not blindly retry a request whose receipt is
       * uncertain; the provider may already have accepted it.
       */
      await this.dependencies.audit.record({
        actorId: input.actorId,
        providerId: referral.providerId,
        action: "PROVIDER_REFERRAL_UNCONFIRMED",
        resourceId: referral.referralId,
        outcome: "FAILURE",
        occurredAt: this.dependencies.clock.now(),
        correlationId: referral.correlationId
      });

      throw new ProviderIntegrationError(
        "Provider referral failed or could not be confirmed.",
        "PROVIDER_REFERRAL_UNCONFIRMED"
      );
    }
  }

  /* ----------------------------------------------------------
     REFERRAL STATUS SYNCHRONIZATION
  ---------------------------------------------------------- */

  async synchronizeReferralStatus(input: {
    actorId: string;
    referralId: string;
  }): Promise<ProviderReferralStatusUpdate> {
    const referral =
      await this.dependencies.referrals.findById(
        input.referralId
      );

    if (!referral) {
      throw new ProviderIntegrationError(
        "Referral record was not found.",
        "REFERRAL_NOT_FOUND"
      );
    }

    const configuration =
      await this.requireActiveIntegration(
        referral.providerId,
        "REFERRAL_STATUS"
      );

    await this.requireActorAuthorization(
      input.actorId,
      referral.providerId,
      "CHECK_REFERRAL_STATUS"
    );

    const consent =
      await this.dependencies.consents.findByReference(
        referral.consentReference
      );

    if (
      !consent ||
      consent.revokedAt ||
      (
        consent.expiresAt &&
        Date.parse(consent.expiresAt) <=
          Date.now()
      ) ||
      !consent.permittedActions.includes(
        "CHECK_STATUS"
      )
    ) {
      throw new ProviderIntegrationError(
        "Current consent does not authorize status synchronization.",
        "REFERRAL_STATUS_CONSENT_INVALID"
      );
    }

    const disclosure =
      await this.dependencies.disclosureAuthorizer
        .authorizeDisclosure({
          memberId: referral.memberId,
          providerId: referral.providerId,
          consentReference: referral.consentReference,
          purpose: "REFERRAL_STATUS_UPDATE",
          dataCategories: [],
          action: "CHECK_STATUS"
        });

    if (!disclosure.authorized) {
      throw new ProviderIntegrationError(
        "Referral status disclosure is not authorized.",
        "REFERRAL_STATUS_DISCLOSURE_DENIED"
      );
    }

    const response = await this.sendRequest(
      configuration,
      "GET",
      `/referrals/${encodeURIComponent(
        referral.referralId
      )}`
    );

    this.requireSuccessfulResponse(response);

    const body = response.body as Record<string, unknown>;

    if (
      !body ||
      typeof body.status !== "string" ||
      !this.isReferralStatus(body.status)
    ) {
      throw new ProviderIntegrationError(
        "Provider returned an invalid referral status.",
        "INVALID_REFERRAL_STATUS"
      );
    }

    const update: ProviderReferralStatusUpdate = {
      updateId: this.dependencies.ids.generate(),
      providerId: referral.providerId,
      externalReferralId:
        typeof body.externalReferralId === "string"
          ? body.externalReferralId
          : referral.referralId,
      referralId: referral.referralId,
      status: body.status,
      updatedAt: response.receivedAt,
      reasonCode:
        typeof body.reasonCode === "string"
          ? body.reasonCode
          : undefined,
      correlationId: referral.correlationId
    };

    await this.dependencies.referrals.updateStatus(
      referral.referralId,
      update.status
    );

    await this.dependencies.audit.record({
      actorId: input.actorId,
      providerId: referral.providerId,
      action: "PROVIDER_REFERRAL_STATUS_SYNCHRONIZED",
      resourceId: referral.referralId,
      outcome: "SUCCESS",
      occurredAt: this.dependencies.clock.now(),
      correlationId: referral.correlationId
    });

    return update;
  }

  /* ----------------------------------------------------------
     INTERNAL HELPERS
  ---------------------------------------------------------- */

  private async requireActiveIntegration(
    providerId: string,
    operation: string
  ): Promise<ProviderIntegrationConfiguration> {
    const configuration =
      await this.dependencies.integrations
        .findByProviderId(providerId);

    if (
      !configuration ||
      configuration.status !== "ACTIVE"
    ) {
      throw new ProviderIntegrationError(
        "Provider integration is not active.",
        "PROVIDER_INTEGRATION_INACTIVE"
      );
    }

    if (
      !configuration.supportedOperations.includes(
        operation as ProviderIntegrationConfiguration[
          "supportedOperations"
        ][number]
      )
    ) {
      throw new ProviderIntegrationError(
        "Provider does not support this operation.",
        "PROVIDER_OPERATION_UNSUPPORTED"
      );
    }

    if (
      !configuration.baseEndpoint.startsWith("https://") ||
      !Number.isInteger(configuration.timeoutMilliseconds) ||
      configuration.timeoutMilliseconds <= 0 ||
      !Number.isInteger(configuration.maximumRetries) ||
      configuration.maximumRetries < 0
    ) {
      throw new ProviderIntegrationError(
        "Provider integration configuration is invalid.",
        "INVALID_PROVIDER_CONFIGURATION"
      );
    }

    return configuration;
  }

  private async requireActorAuthorization(
    actorId: string,
    providerId: string,
    action: string
  ): Promise<void> {
    const authorized =
      await this.dependencies.integrationAuthorizer
        .authorize({
          actorId,
          providerId,
          action
        });

    if (!authorized) {
      throw new ProviderIntegrationError(
        "Provider integration operation is not authorized.",
        "PROVIDER_OPERATION_DENIED"
      );
    }
  }

  private async sendRequest(
    configuration: ProviderIntegrationConfiguration,
    method: "GET" | "POST",
    path: string,
    body?: unknown,
    idempotencyKey?: string
  ): Promise<ProviderTransportResponse> {
    const headers =
      await this.dependencies.credentials.getHeaders(
        configuration.authenticationProfileId
      );

    return this.dependencies.transport.send({
      url: `${configuration.baseEndpoint.replace(/\/$/, "")}${path}`,
      method,
      headers: {
        ...headers,
        "Content-Type": "application/json",
        ...(idempotencyKey
          ? { "Idempotency-Key": idempotencyKey }
          : {})
      },
      body,
      timeoutMilliseconds:
        configuration.timeoutMilliseconds
    });
  }

  private requireSuccessfulResponse(
    response: ProviderTransportResponse
  ): void {
    if (
      response.statusCode < 200 ||
      response.statusCode >= 300
    ) {
      throw new ProviderIntegrationError(
        "External provider request was unsuccessful.",
        `PROVIDER_HTTP_${response.statusCode}`
      );
    }
  }

  private validateReferral(
    referral: ProviderReferralRequest
  ): void {
    if (
      !referral.referralId?.trim() ||
      !referral.memberId?.trim() ||
      !referral.providerId?.trim() ||
      !referral.serviceId?.trim() ||
      !referral.consentReference?.trim() ||
      !referral.idempotencyKey?.trim() ||
      !referral.correlationId?.trim() ||
      !referral.serviceArea?.trim() ||
      !Number.isFinite(Date.parse(referral.requestedAt))
    ) {
      throw new ProviderIntegrationError(
        "Referral request is incomplete.",
        "INVALID_PROVIDER_REFERRAL"
      );
    }

    if (
      !referral.authorizedMemberData ||
      typeof referral.authorizedMemberData !== "object" ||
      Object.values(referral.authorizedMemberData).some(
        value =>
          !(
            value === null ||
            typeof value === "string" ||
            typeof value === "number" ||
            typeof value === "boolean"
          )
      )
    ) {
      throw new ProviderIntegrationError(
        "Referral contains unsupported member data.",
        "INVALID_REFERRAL_MEMBER_DATA"
      );
    }
  }

  private isAvailabilityStatus(
    value: string
  ): value is ProviderAvailabilityStatus {
    return [
      "AVAILABLE",
      "LIMITED",
      "WAITLISTED",
      "UNAVAILABLE",
      "UNKNOWN"
    ].includes(value);
  }

  private isReferralStatus(
    value: string
  ): value is ProviderReferralStatus {
    return [
      "CREATED",
      "SUBMITTED",
      "ACKNOWLEDGED",
      "ACCEPTED",
      "WAITLISTED",
      "SCHEDULED",
      "SERVICE_STARTED",
      "SERVICE_COMPLETED",
      "DECLINED",
      "CANCELLED",
      "FAILED"
    ].includes(value);
  }
}

/* ============================================================
   14. MATCHING ENGINE ADAPTER
============================================================ */

/**
 * Converts the provider matching engine's result into a
 * provider referral integration reference.
 *
 * Matching is not authorization. A member must still consent
 * before personal information is disclosed or a referral sent.
 */

export function validateProviderMatchForReferral(
  match: ProviderMatch
): {
  valid: boolean;
  reason?: string;
} {
  if (
    !match.matchId ||
    !match.memberId ||
    !match.providerId ||
    !match.serviceId
  ) {
    return {
      valid: false,
      reason: "Provider match is missing required identifiers."
    };
  }

  if (
    !match.matchCriteria.geographicCompatibility ||
    !match.matchCriteria.serviceCompatibility ||
    !match.matchCriteria.programCompatibility
  ) {
    return {
      valid: false,
      reason:
        "Provider match does not meet required compatibility checks."
    };
  }

  if (match.memberConsentRequired) {
    return {
      valid: false,
      reason:
        "Explicit member consent is required before referral."
    };
  }

  return {
    valid: true
  };
}

/* ============================================================
   15. PRODUCTION HARDENING CHECKLIST
============================================================ */

/**
 * Required before live provider deployment:
 *
 * 1. Validate provider identity and credentials using
 *    authoritative sources appropriate to each service type.
 *
 * 2. Implement provider-specific API adapters.
 *
 * 3. Enforce consent revocation immediately across integrations.
 *
 * 4. Use transactional referral persistence and an outbox.
 *
 * 5. Reconcile uncertain submissions before retrying.
 *
 * 6. Verify inbound provider status messages.
 *
 * 7. Enforce rate limits, circuit breakers, and retry policies.
 *
 * 8. Prevent disclosure of unnecessary member information.
 *
 * 9. Validate pricing dates, units, scope, and source.
 *
 * 10. Distinguish referral acceptance from actual service delivery.
 *
 * 11. Apply applicable privacy, contractual, and regulatory rules.
 *
 * 12. Perform security testing and provider sandbox validation.
 */

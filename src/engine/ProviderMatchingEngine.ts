
import {
  UUID,
  ISODate,
  BenefitCategory,
  ServiceProvider,
  ProviderService,
  ProviderMatch,
  BenefitsEngineEvent
} from "../domain/PublicBenefitsCore";

/* =========================================================
   PROVIDER MATCHING ENGINE
   ========================================================= */

export type PricingUnit =
  | "PER_VISIT"
  | "PER_HOUR"
  | "PER_DAY"
  | "PER_WEEK"
  | "PER_MONTH"
  | "PER_SERVICE"
  | "ONE_TIME"
  | "OTHER";

export interface ComparablePricing {
  amount: number;
  currency: string;
  unit: PricingUnit;
  scopeKey: string;
  includes: string[];
}

export interface ProviderVerification {
  providerId: UUID;
  status: "PENDING" | "VERIFIED" | "SUSPENDED";
  verifiedAt?: ISODate;
  expiresAt?: ISODate;
  verificationSource?: string;
  verificationReference?: string;
  lastReviewedAt?: ISODate;
}

export interface ProviderServiceDetails {
  providerId: UUID;
  serviceId: UUID;
  pricing?: ComparablePricing;
  accessibilityFeatures: string[];
  languagesSupported: string[];
  estimatedWaitDays?: number;
  networkIdentifiers: string[];
  lastAvailabilityConfirmedAt?: ISODate;
}

export interface ProviderSearchCriteria {
  memberId: UUID;
  category: BenefitCategory;
  jurisdiction: {
    state: string;
    county?: string;
    postalCode?: string;
    serviceArea: string;
  };
  acceptedProgramId?: UUID;
  requiredAccessibilityFeatures?: string[];
  preferredLanguages?: string[];
  maximumEstimatedCost?: number;
  preferredCurrency?: string;
  preferredPricingUnit?: PricingUnit;
  requiredPricingScopeKey?: string;
  maximumWaitDays?: number;
  includeUnpricedProviders?: boolean;
}

export interface ProviderMatchExplanation {
  geographicMatch: boolean;
  categoryMatch: boolean;
  programMatch: boolean;
  availabilityMatch: boolean;
  accessibilityMatches: string[];
  languageMatches: string[];
  pricingComparable: boolean;
  estimatedWaitDays?: number;
  reasons: string[];
  limitations: string[];
}

export interface ProviderCandidate {
  provider: ServiceProvider;
  service: ProviderService;
  details: ProviderServiceDetails;
  explanation: ProviderMatchExplanation;
  score: number;
  estimatedCost?: number;
  currency?: string;
}

export interface ProviderSearchResult {
  memberId: UUID;
  searchedAt: ISODate;
  candidates: ProviderCandidate[];
  excludedCount: number;
  warnings: string[];
}

export interface ProviderReferralConsent {
  consentId: UUID;
  memberId: UUID;
  providerId: UUID;
  serviceId: UUID;
  authorizedDataFields: string[];
  grantedAt: ISODate;
  expiresAt: ISODate;
  revokedAt?: ISODate;
  consentMethod: string;
}

export interface ProviderReferral {
  referralId: UUID;
  memberId: UUID;
  providerId: UUID;
  serviceId: UUID;
  consentId: UUID;
  authorizedData: Record<string, string | number | boolean>;
  status: "CREATED" | "SENT" | "ACCEPTED" | "DECLINED" | "CLOSED";
  createdAt: ISODate;
}

export interface ProviderRepository {
  findByCategoryAndJurisdiction(
    category: BenefitCategory,
    jurisdiction: ProviderSearchCriteria["jurisdiction"]
  ): Promise<ServiceProvider[]>;
}

export interface ProviderVerificationRepository {
  findByProviderId(
    providerId: UUID
  ): Promise<ProviderVerification | null>;
}

export interface ProviderDetailsRepository {
  findByServiceId(
    providerId: UUID,
    serviceId: UUID
  ): Promise<ProviderServiceDetails | null>;
}

export interface ProviderConsentRepository {
  findById(consentId: UUID): Promise<ProviderReferralConsent | null>;
}

export interface ProviderReferralRepository {
  save(referral: ProviderReferral): Promise<void>;
}

export interface ProviderEventPublisher {
  publish(event: BenefitsEngineEvent): Promise<void>;
}

export interface ProviderClock {
  now(): ISODate;
}

export interface ProviderIdGenerator {
  generate(): UUID;
}

export interface ProviderMatchingDependencies {
  providers: ProviderRepository;
  verification: ProviderVerificationRepository;
  details: ProviderDetailsRepository;
  consents: ProviderConsentRepository;
  referrals: ProviderReferralRepository;
  events: ProviderEventPublisher;
  clock: ProviderClock;
  ids: ProviderIdGenerator;
}

/* =========================================================
   VALIDATION
   ========================================================= */

function isValidNumber(value: number): boolean {
  return Number.isFinite(value) && value >= 0;
}

function normalize(value: string): string {
  return value.trim().toLowerCase();
}

function containsAll(
  available: string[],
  required: string[]
): boolean {
  const normalized = new Set(available.map(normalize));

  return required.every((item) =>
    normalized.has(normalize(item))
  );
}

function isVerificationCurrent(
  verification: ProviderVerification,
  now: ISODate
): boolean {
  if (verification.status !== "VERIFIED") {
    return false;
  }

  if (!verification.verifiedAt) {
    return false;
  }

  if (
    verification.expiresAt &&
    Date.parse(verification.expiresAt) <= Date.parse(now)
  ) {
    return false;
  }

  return true;
}

function isConsentValid(
  consent: ProviderReferralConsent,
  memberId: UUID,
  providerId: UUID,
  serviceId: UUID,
  now: ISODate
): boolean {
  const currentTime = Date.parse(now);

  return (
    consent.memberId === memberId &&
    consent.providerId === providerId &&
    consent.serviceId === serviceId &&
    !consent.revokedAt &&
    Date.parse(consent.grantedAt) <= currentTime &&
    Date.parse(consent.expiresAt) > currentTime &&
    consent.authorizedDataFields.length > 0
  );
}

/* =========================================================
   MATCHING ENGINE
   ========================================================= */

export class ProviderMatchingEngine {
  constructor(
    private readonly dependencies: ProviderMatchingDependencies
  ) {}

  async findProviders(
    criteria: ProviderSearchCriteria
  ): Promise<ProviderSearchResult> {
    this.validateCriteria(criteria);

    const searchedAt = this.dependencies.clock.now();

    const providers =
      await this.dependencies.providers.findByCategoryAndJurisdiction(
        criteria.category,
        criteria.jurisdiction
      );

    const candidates: ProviderCandidate[] = [];
    let excludedCount = 0;

    const warnings: string[] = [];

    for (const provider of providers) {
      const candidate = await this.evaluateProvider(
        provider,
        criteria,
        searchedAt
      );

      if (!candidate) {
        excludedCount++;
        continue;
      }

      candidates.push(candidate);
    }

    candidates.sort((a, b) => {
      if (b.score !== a.score) {
        return b.score - a.score;
      }

      const costA = a.estimatedCost ?? Number.POSITIVE_INFINITY;
      const costB = b.estimatedCost ?? Number.POSITIVE_INFINITY;

      if (costA !== costB) {
        return costA - costB;
      }

      const organizationComparison =
        a.provider.organizationName.localeCompare(
          b.provider.organizationName
        );

      if (organizationComparison !== 0) {
        return organizationComparison;
      }

      return a.service.serviceId.localeCompare(
        b.service.serviceId
      );
    });

    if (candidates.some((candidate) =>
      candidate.explanation.limitations.length > 0
    )) {
      warnings.push(
        "Some provider listings contain incomplete information. Review individual match explanations."
      );
    }

    if (candidates.length === 0) {
      warnings.push(
        "No providers met all required matching conditions in the available registry."
      );
    }

    return {
      memberId: criteria.memberId,
      searchedAt,
      candidates,
      excludedCount,
      warnings
    };
  }

  private validateCriteria(
    criteria: ProviderSearchCriteria
  ): void {
    if (!criteria.memberId) {
      throw new Error("A member ID is required.");
    }

    if (!criteria.category) {
      throw new Error("A benefit category is required.");
    }

    if (
      !criteria.jurisdiction ||
      !criteria.jurisdiction.state?.trim() ||
      !criteria.jurisdiction.serviceArea?.trim()
    ) {
      throw new Error(
        "A state and service area are required for provider matching."
      );
    }

    if (
      criteria.maximumEstimatedCost !== undefined &&
      !isValidNumber(criteria.maximumEstimatedCost)
    ) {
      throw new Error("Maximum estimated cost must be non-negative.");
    }

    if (
      criteria.maximumWaitDays !== undefined &&
      !isValidNumber(criteria.maximumWaitDays)
    ) {
      throw new Error("Maximum wait days must be non-negative.");
    }
  }

  private async evaluateProvider(
    provider: ServiceProvider,
    criteria: ProviderSearchCriteria,
    now: ISODate
  ): Promise<ProviderCandidate | null> {
    if (!provider.active) {
      return null;
    }

    if (provider.verificationStatus !== "VERIFIED") {
      return null;
    }

    const verification =
      await this.dependencies.verification.findByProviderId(
        provider.providerId
      );

    if (!verification || !isVerificationCurrent(verification, now)) {
      return null;
    }

    const categoryMatch =
      provider.serviceCategories.includes(criteria.category);

    if (!categoryMatch) {
      return null;
    }

    const geographicMatch = this.matchesJurisdiction(
      provider,
      criteria
    );

    if (!geographicMatch) {
      return null;
    }

    const matchingServices = provider.services.filter(
      (service) =>
        service.category === criteria.category &&
        service.availability &&
        (
          !criteria.acceptedProgramId ||
          service.acceptedPrograms.includes(
            criteria.acceptedProgramId
          )
        )
    );

    if (matchingServices.length === 0) {
      return null;
    }

    const evaluated: ProviderCandidate[] = [];

    for (const service of matchingServices) {
      const details =
        await this.dependencies.details.findByServiceId(
          provider.providerId,
          service.serviceId
        );

      if (!details) {
        continue;
      }

      const candidate = this.buildCandidate(
        provider,
        service,
        details,
        criteria
      );

      if (candidate) {
        evaluated.push(candidate);
      }
    }

    if (evaluated.length === 0) {
      return null;
    }

    evaluated.sort((a, b) => b.score - a.score);

    return evaluated[0];
  }

  private matchesJurisdiction(
    provider: ServiceProvider,
    criteria: ProviderSearchCriteria
  ): boolean {
    const stateMatches =
      !provider.jurisdiction.state ||
      normalize(provider.jurisdiction.state) ===
        normalize(criteria.jurisdiction.state);

    const countyMatches =
      !provider.jurisdiction.county ||
      !criteria.jurisdiction.county ||
      normalize(provider.jurisdiction.county) ===
        normalize(criteria.jurisdiction.county);

    const serviceAreaMatches =
      provider.jurisdiction.serviceAreas.some(
        (area) =>
          normalize(area) ===
            normalize(criteria.jurisdiction.serviceArea) ||
          normalize(area) === "statewide" ||
          normalize(area) === "nationwide"
      );

    return (
      stateMatches &&
      countyMatches &&
      serviceAreaMatches
    );
  }

  private buildCandidate(
    provider: ServiceProvider,
    service: ProviderService,
    details: ProviderServiceDetails,
    criteria: ProviderSearchCriteria
  ): ProviderCandidate | null {
    const accessibilityMatches = containsAll(
      details.accessibilityFeatures,
      criteria.requiredAccessibilityFeatures ?? []
    )
      ? [...(criteria.requiredAccessibilityFeatures ?? [])]
      : [];

    if (
      (criteria.requiredAccessibilityFeatures?.length ?? 0) > 0 &&
      accessibilityMatches.length !==
        criteria.requiredAccessibilityFeatures!.length
    ) {
      return null;
    }

    const languageMatches = (
      criteria.preferredLanguages ?? []
    ).filter((language) =>
      details.languagesSupported.some(
        (supported) =>
          normalize(supported) === normalize(language)
      )
    );

    const pricing = details.pricing;

    const pricingComparable = this.isComparablePricing(
      pricing,
      criteria
    );

    if (
      criteria.maximumEstimatedCost !== undefined &&
      !pricingComparable &&
      !criteria.includeUnpricedProviders
    ) {
      return null;
    }

    if (
      criteria.maximumEstimatedCost !== undefined &&
      pricingComparable &&
      pricing!.amount > criteria.maximumEstimatedCost
    ) {
      return null;
    }

    if (
      criteria.maximumWaitDays !== undefined &&
      details.estimatedWaitDays !== undefined &&
      details.estimatedWaitDays > criteria.maximumWaitDays
    ) {
      return null;
    }

    const reasons: string[] = [
      "Provider is active and has current verification metadata.",
      "Provider offers a service in the requested benefit category.",
      "Provider service area matches the requested jurisdiction."
    ];

    const limitations: string[] = [];

    if (!pricingComparable) {
      limitations.push(
        "Comparable pricing was not available for this service."
      );
    }

    if (details.estimatedWaitDays === undefined) {
      limitations.push(
        "Provider wait-time information is unavailable."
      );
    }

    if (
      (criteria.preferredLanguages?.length ?? 0) > 0 &&
      languageMatches.length === 0
    ) {
      limitations.push(
        "No preferred language match was confirmed."
      );
    }

    if (pricingComparable) {
      reasons.push(
        "Published pricing matches the requested comparison scope."
      );
    }

    if (accessibilityMatches.length > 0) {
      reasons.push(
        "Requested accessibility features are listed by the provider."
      );
    }

    const programMatch = criteria.acceptedProgramId
      ? service.acceptedPrograms.includes(
          criteria.acceptedProgramId
        )
      : true;

    const explanation: ProviderMatchExplanation = {
      geographicMatch: true,
      categoryMatch: true,
      programMatch,
      availabilityMatch: service.availability,
      accessibilityMatches,
      languageMatches,
      pricingComparable,
      estimatedWaitDays: details.estimatedWaitDays,
      reasons,
      limitations
    };

    return {
      provider,
      service,
      details,
      explanation,
      score: this.calculateScore(explanation),
      estimatedCost: pricingComparable
        ? pricing!.amount
        : undefined,
      currency: pricingComparable
        ? pricing!.currency
        : undefined
    };
  }

  private isComparablePricing(
    pricing: ComparablePricing | undefined,
    criteria: ProviderSearchCriteria
  ): boolean {
    if (!pricing) {
      return false;
    }

    if (!isValidNumber(pricing.amount)) {
      return false;
    }

    if (
      !criteria.preferredCurrency ||
      !criteria.preferredPricingUnit ||
      !criteria.requiredPricingScopeKey
    ) {
      return false;
    }

    return (
      pricing.currency === criteria.preferredCurrency &&
      pricing.unit === criteria.preferredPricingUnit &&
      pricing.scopeKey === criteria.requiredPricingScopeKey
    );
  }

  private calculateScore(
    explanation: ProviderMatchExplanation
  ): number {
    let score = 0;

    if (explanation.geographicMatch) score += 25;
    if (explanation.categoryMatch) score += 25;
    if (explanation.programMatch) score += 20;
    if (explanation.availabilityMatch) score += 15;
    if (explanation.pricingComparable) score += 10;

    if (explanation.accessibilityMatches.length > 0) {
      score += 3;
    }

    if (explanation.languageMatches.length > 0) {
      score += 2;
    }

    return Math.min(score, 100);
  }

  /* =======================================================
     REFERRAL CREATION
     ======================================================= */

  async createReferral(
    input: {
      memberId: UUID;
      providerId: UUID;
      serviceId: UUID;
      consentId: UUID;
      authorizedData: Record<string, string | number | boolean>;
    }
  ): Promise<ProviderReferral> {
    const now = this.dependencies.clock.now();

    const consent =
      await this.dependencies.consents.findById(
        input.consentId
      );

    if (
      !consent ||
      !isConsentValid(
        consent,
        input.memberId,
        input.providerId,
        input.serviceId,
        now
      )
    ) {
      throw new Error(
        "A valid, active, service-specific member consent is required."
      );
    }

    const suppliedFields = Object.keys(input.authorizedData);

    const unauthorizedFields = suppliedFields.filter(
      (field) =>
        !consent.authorizedDataFields.includes(field)
    );

    if (unauthorizedFields.length > 0) {
      throw new Error(
        "Referral contains data fields outside the member's authorized consent."
      );
    }

    const referral: ProviderReferral = {
      referralId: this.dependencies.ids.generate(),
      memberId: input.memberId,
      providerId: input.providerId,
      serviceId: input.serviceId,
      consentId: input.consentId,
      authorizedData: input.authorizedData,
      status: "CREATED",
      createdAt: now
    };

    await this.dependencies.referrals.save(referral);

    return referral;
  }
}

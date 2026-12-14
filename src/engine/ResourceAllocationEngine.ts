
import {
  UUID,
  ISODate,
  BenefitCategory
} from "../domain/PublicBenefitsCore";

/* =========================================================
   RESOURCE ALLOCATION ENGINE
   ========================================================= */

export type ResourceType =
  | "FINANCIAL_ASSISTANCE"
  | "FOOD"
  | "HOUSING"
  | "HEALTHCARE"
  | "TRANSPORTATION"
  | "CHILDCARE"
  | "EMPLOYMENT"
  | "EDUCATION"
  | "OTHER";

export type AllocationStatus =
  | "PROPOSED"
  | "PENDING_AUTHORIZATION"
  | "AUTHORIZED"
  | "RESERVED"
  | "DISTRIBUTED"
  | "DECLINED"
  | "CANCELLED"
  | "EXPIRED";

export type AllocationPriority =
  | "CRITICAL"
  | "HIGH"
  | "NORMAL"
  | "LOW";

export interface ResourcePool {
  poolId: UUID;
  name: string;
  resourceType: ResourceType;
  category: BenefitCategory;
  jurisdiction: string;
  totalQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  distributedQuantity: number;
  currency?: string;
  active: boolean;
  restrictions: string[];
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface ResourceRequest {
  requestId: UUID;
  memberId: UUID;
  resourceType: ResourceType;
  category: BenefitCategory;
  requestedQuantity: number;
  requestedCurrency?: string;
  justification: string;
  documentedNeed: string[];
  priority: AllocationPriority;
  jurisdiction: string;
  programId?: UUID;
  requestedAt: ISODate;
  deadline?: ISODate;
}

export interface AllocationRule {
  ruleId: UUID;
  version: string;
  name: string;
  resourceType: ResourceType;
  priorityWeights: Record<AllocationPriority, number>;
  maximumAllocationPerRequest?: number;
  minimumRemainingReserve?: number;
  requireHumanAuthorization: boolean;
  approvedForUse: boolean;
  effectiveFrom: ISODate;
  effectiveTo?: ISODate;
}

export interface AllocationRecommendation {
  recommendationId: UUID;
  requestId: UUID;
  poolId: UUID;
  recommendedQuantity: number;
  priority: AllocationPriority;
  score: number;
  explanation: string[];
  ruleId: UUID;
  ruleVersion: string;
  generatedAt: ISODate;
}

export interface ResourceAllocation {
  allocationId: UUID;
  recommendationId: UUID;
  requestId: UUID;
  memberId: UUID;
  poolId: UUID;
  quantity: number;
  status: AllocationStatus;
  authorizedBy?: UUID;
  authorizationReference?: string;
  authorizationTimestamp?: ISODate;
  reservedAt?: ISODate;
  distributedAt?: ISODate;
  createdAt: ISODate;
  updatedAt: ISODate;
}

export interface AllocationAuditRecord {
  auditId: UUID;
  allocationId?: UUID;
  requestId: UUID;
  poolId: UUID;
  action:
    | "RECOMMENDATION_CREATED"
    | "AUTHORIZATION_GRANTED"
    | "RESOURCES_RESERVED"
    | "RESOURCES_DISTRIBUTED"
    | "ALLOCATION_DECLINED"
    | "ALLOCATION_CANCELLED"
    | "ALLOCATION_EXPIRED";
  actorId: UUID;
  timestamp: ISODate;
  details: Record<string, string | number | boolean>;
}

export interface ResourcePoolRepository {
  findById(poolId: UUID): Promise<ResourcePool | null>;
  save(pool: ResourcePool): Promise<void>;
  lockForUpdate(poolId: UUID): Promise<ResourcePool | null>;
}

export interface ResourceRequestRepository {
  findById(requestId: UUID): Promise<ResourceRequest | null>;
}

export interface AllocationRuleRepository {
  findActiveRules(
    resourceType: ResourceType,
    at: ISODate
  ): Promise<AllocationRule[]>;
}

export interface AllocationRepository {
  findActiveByRequest(
    requestId: UUID
  ): Promise<ResourceAllocation[]>;
  findById(allocationId: UUID): Promise<ResourceAllocation | null>;
  save(allocation: ResourceAllocation): Promise<void>;
}

export interface AllocationAuditRepository {
  save(record: AllocationAuditRecord): Promise<void>;
}

export interface AllocationClock {
  now(): ISODate;
}

export interface AllocationIdGenerator {
  generate(): UUID;
}

export interface AllocationDependencies {
  pools: ResourcePoolRepository;
  requests: ResourceRequestRepository;
  rules: AllocationRuleRepository;
  allocations: AllocationRepository;
  audit: AllocationAuditRepository;
  clock: AllocationClock;
  ids: AllocationIdGenerator;
}

/* =========================================================
   VALIDATION
   ========================================================= */

function validQuantity(value: number): boolean {
  return Number.isFinite(value) && value > 0;
}

function priorityRank(priority: AllocationPriority): number {
  const ranks: Record<AllocationPriority, number> = {
    CRITICAL: 4,
    HIGH: 3,
    NORMAL: 2,
    LOW: 1
  };

  return ranks[priority];
}

function ruleIsEffective(
  rule: AllocationRule,
  at: ISODate
): boolean {
  const timestamp = Date.parse(at);

  return (
    rule.approvedForUse &&
    Date.parse(rule.effectiveFrom) <= timestamp &&
    (
      !rule.effectiveTo ||
      Date.parse(rule.effectiveTo) > timestamp
    )
  );
}

/* =========================================================
   ENGINE
   ========================================================= */

export class ResourceAllocationEngine {
  constructor(
    private readonly dependencies: AllocationDependencies
  ) {}

  async recommend(
    requestId: UUID,
    poolId: UUID
  ): Promise<AllocationRecommendation> {
    const now = this.dependencies.clock.now();

    const request =
      await this.dependencies.requests.findById(requestId);

    if (!request) {
      throw new Error("Resource request not found.");
    }

    if (!validQuantity(request.requestedQuantity)) {
      throw new Error("Requested quantity must be greater than zero.");
    }

    if (
      request.deadline &&
      Date.parse(request.deadline) <= Date.parse(now)
    ) {
      throw new Error("The resource request deadline has passed.");
    }

    const pool = await this.dependencies.pools.findById(poolId);

    if (!pool || !pool.active) {
      throw new Error("Active resource pool not found.");
    }

    if (
      pool.resourceType !== request.resourceType ||
      pool.category !== request.category ||
      pool.jurisdiction !== request.jurisdiction
    ) {
      throw new Error(
        "Resource pool does not match the request requirements."
      );
    }

    if (
      !Number.isFinite(pool.availableQuantity) ||
      pool.availableQuantity < 0
    ) {
      throw new Error("Resource pool availability is invalid.");
    }

    const rules = (
      await this.dependencies.rules.findActiveRules(
        request.resourceType,
        now
      )
    )
      .filter((rule) => ruleIsEffective(rule, now))
      .sort((a, b) => {
        const versionComparison =
          a.version.localeCompare(b.version);

        return versionComparison !== 0
          ? versionComparison
          : a.ruleId.localeCompare(b.ruleId);
      });

    if (rules.length === 0) {
      throw new Error(
        "No approved, effective allocation rule is available."
      );
    }

    const rule = rules[rules.length - 1];

    const existing =
      await this.dependencies.allocations.findActiveByRequest(
        requestId
      );

    const alreadyCommitted = existing
      .filter((allocation) =>
        [
          "AUTHORIZED",
          "RESERVED",
          "DISTRIBUTED"
        ].includes(allocation.status)
      )
      .reduce(
        (total, allocation) => total + allocation.quantity,
        0
      );

    const remainingNeed = Math.max(
      0,
      request.requestedQuantity - alreadyCommitted
    );

    const reserve = rule.minimumRemainingReserve ?? 0;

    const allocatable = Math.max(
      0,
      pool.availableQuantity - reserve
    );

    const ruleMaximum =
      rule.maximumAllocationPerRequest ??
      Number.POSITIVE_INFINITY;

    const recommendedQuantity = Math.min(
      remainingNeed,
      allocatable,
      ruleMaximum
    );

    const priorityWeight =
      rule.priorityWeights[request.priority];

    if (
      !Number.isFinite(priorityWeight) ||
      priorityWeight < 0
    ) {
      throw new Error(
        "Allocation rule contains an invalid priority weight."
      );
    }

    const score = Math.round(
      priorityWeight * 100
    ) / 100;

    const explanation = [
      `Request priority: ${request.priority}.`,
      `Allocation rule: ${rule.name}, version ${rule.version}.`,
      `Requested quantity: ${request.requestedQuantity}.`,
      `Previously committed quantity: ${alreadyCommitted}.`,
      `Available quantity: ${pool.availableQuantity}.`,
      `Protected reserve: ${reserve}.`,
      `Recommended quantity: ${recommendedQuantity}.`,
      "This recommendation is not an authorization or guarantee of distribution."
    ];

    const recommendation: AllocationRecommendation = {
      recommendationId: this.dependencies.ids.generate(),
      requestId,
      poolId,
      recommendedQuantity,
      priority: request.priority,
      score,
      explanation,
      ruleId: rule.ruleId,
      ruleVersion: rule.version,
      generatedAt: now
    };

    await this.dependencies.audit.save({
      auditId: this.dependencies.ids.generate(),
      requestId,
      poolId,
      action: "RECOMMENDATION_CREATED",
      actorId: request.memberId,
      timestamp: now,
      details: {
        recommendationId: recommendation.recommendationId,
        recommendedQuantity,
        ruleVersion: rule.version,
        score
      }
    });

    return recommendation;
  }

  /* =======================================================
     ALLOCATION AUTHORIZATION
     ======================================================= */

  async authorize(
    recommendation: AllocationRecommendation,
    authorizedBy: UUID,
    authorizationReference: string
  ): Promise<ResourceAllocation> {
    if (!authorizedBy || !authorizationReference.trim()) {
      throw new Error(
        "An authorized actor and authorization reference are required."
      );
    }

    const now = this.dependencies.clock.now();

    const request =
      await this.dependencies.requests.findById(
        recommendation.requestId
      );

    if (!request) {
      throw new Error("Resource request not found.");
    }

    const ruleSet =
      await this.dependencies.rules.findActiveRules(
        request.resourceType,
        now
      );

    const currentRule = ruleSet
      .filter((rule) => ruleIsEffective(rule, now))
      .find(
        (rule) =>
          rule.ruleId === recommendation.ruleId &&
          rule.version === recommendation.ruleVersion
      );

    if (!currentRule) {
      throw new Error(
        "The recommendation's rule is no longer approved and effective."
      );
    }

    if (!currentRule.requireHumanAuthorization) {
      throw new Error(
        "This engine requires an explicit authorization workflow."
      );
    }

    if (
      !validQuantity(recommendation.recommendedQuantity)
    ) {
      throw new Error("Recommendation quantity is invalid.");
    }

    if (recommendation.recommendedQuantity === 0) {
      throw new Error(
        "A zero-quantity recommendation cannot be authorized."
      );
    }

    const allocation: ResourceAllocation = {
      allocationId: this.dependencies.ids.generate(),
      recommendationId: recommendation.recommendationId,
      requestId: request.requestId,
      memberId: request.memberId,
      poolId: recommendation.poolId,
      quantity: recommendation.recommendedQuantity,
      status: "AUTHORIZED",
      authorizedBy,
      authorizationReference,
      authorizationTimestamp: now,
      createdAt: now,
      updatedAt: now
    };

    await this.dependencies.allocations.save(allocation);

    await this.dependencies.audit.save({
      auditId: this.dependencies.ids.generate(),
      allocationId: allocation.allocationId,
      requestId: request.requestId,
      poolId: recommendation.poolId,
      action: "AUTHORIZATION_GRANTED",
      actorId: authorizedBy,
      timestamp: now,
      details: {
        authorizationReference,
        quantity: allocation.quantity
      }
    });

    return allocation;
  }

  /* =======================================================
     RESERVATION
     ======================================================= */

  async reserve(
    allocationId: UUID,
    actorId: UUID
  ): Promise<ResourceAllocation> {
    const allocation =
      await this.dependencies.allocations.findById(
        allocationId
      );

    if (!allocation) {
      throw new Error("Allocation not found.");
    }

    if (allocation.status !== "AUTHORIZED") {
      throw new Error(
        "Only authorized allocations can reserve resources."
      );
    }

    const now = this.dependencies.clock.now();

    /*
     * lockForUpdate must use a database transaction or equivalent
     * concurrency control. The pool update and allocation update
     * must commit atomically in the persistence implementation.
     */

    const pool =
      await this.dependencies.pools.lockForUpdate(
        allocation.poolId
      );

    if (!pool || !pool.active) {
      throw new Error("Resource pool is unavailable.");
    }

    if (pool.availableQuantity < allocation.quantity) {
      throw new Error(
        "Insufficient unreserved resources are available."
      );
    }

    pool.availableQuantity -= allocation.quantity;
    pool.reservedQuantity += allocation.quantity;
    pool.updatedAt = now;

    allocation.status = "RESERVED";
    allocation.reservedAt = now;
    allocation.updatedAt = now;

    await this.dependencies.pools.save(pool);
    await this.dependencies.allocations.save(allocation);

    await this.dependencies.audit.save({
      auditId: this.dependencies.ids.generate(),
      allocationId,
      requestId: allocation.requestId,
      poolId: allocation.poolId,
      action: "RESOURCES_RESERVED",
      actorId,
      timestamp: now,
      details: {
        quantity: allocation.quantity
      }
    });

    return allocation;
  }

  /* =======================================================
     DISTRIBUTION
     ======================================================= */

  async distribute(
    allocationId: UUID,
    actorId: UUID
  ): Promise<ResourceAllocation> {
    const allocation =
      await this.dependencies.allocations.findById(
        allocationId
      );

    if (!allocation) {
      throw new Error("Allocation not found.");
    }

    if (allocation.status !== "RESERVED") {
      throw new Error(
        "Only reserved allocations can be distributed."
      );
    }

    const now = this.dependencies.clock.now();

    const pool =
      await this.dependencies.pools.lockForUpdate(
        allocation.poolId
      );

    if (!pool) {
      throw new Error("Resource pool not found.");
    }

    if (pool.reservedQuantity < allocation.quantity) {
      throw new Error(
        "Resource pool reservation balance is inconsistent."
      );
    }

    pool.reservedQuantity -= allocation.quantity;
    pool.distributedQuantity += allocation.quantity;
    pool.updatedAt = now;

    allocation.status = "DISTRIBUTED";
    allocation.distributedAt = now;
    allocation.updatedAt = now;

    await this.dependencies.pools.save(pool);
    await this.dependencies.allocations.save(allocation);

    await this.dependencies.audit.save({
      auditId: this.dependencies.ids.generate(),
      allocationId,
      requestId: allocation.requestId,
      poolId: allocation.poolId,
      action: "RESOURCES_DISTRIBUTED",
      actorId,
      timestamp: now,
      details: {
        quantity: allocation.quantity
      }
    });

    return allocation;
  }

  /* =======================================================
     CANCELLATION
     ======================================================= */

  async cancel(
    allocationId: UUID,
    actorId: UUID
  ): Promise<ResourceAllocation> {
    const allocation =
      await this.dependencies.allocations.findById(
        allocationId
      );

    if (!allocation) {
      throw new Error("Allocation not found.");
    }

    if (
      !["AUTHORIZED", "RESERVED"].includes(
        allocation.status
      )
    ) {
      throw new Error(
        "This allocation cannot be cancelled in its current state."
      );
    }

    const now = this.dependencies.clock.now();

    if (allocation.status === "RESERVED") {
      const pool =
        await this.dependencies.pools.lockForUpdate(
          allocation.poolId
        );

      if (!pool) {
        throw new Error("Resource pool not found.");
      }

      if (pool.reservedQuantity < allocation.quantity) {
        throw new Error(
          "Reservation balance is inconsistent."
        );
      }

      pool.reservedQuantity -= allocation.quantity;
      pool.availableQuantity += allocation.quantity;
      pool.updatedAt = now;

      await this.dependencies.pools.save(pool);
    }

    allocation.status = "CANCELLED";
    allocation.updatedAt = now;

    await this.dependencies.allocations.save(allocation);

    await this.dependencies.audit.save({
      auditId: this.dependencies.ids.generate(),
      allocationId,
      requestId: allocation.requestId,
      poolId: allocation.poolId,
      action: "ALLOCATION_CANCELLED",
      actorId,
      timestamp: now,
      details: {
        quantity: allocation.quantity
      }
    });

    return allocation;
  }
}

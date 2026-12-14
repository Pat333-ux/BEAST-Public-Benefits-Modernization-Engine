
import {
  UUID,
  ISODate
} from "../domain/PublicBenefitsCore";

/* =========================================================
   BENEFITS PERFORMANCE DASHBOARD ENGINE
   ========================================================= */

export type DashboardMetricCategory =
  | "APPLICATIONS"
  | "ELIGIBILITY"
  | "CASE_MANAGEMENT"
  | "PROVIDERS"
  | "RESOURCE_ALLOCATION"
  | "MEMBER_OUTCOMES"
  | "SYSTEM_PERFORMANCE";

export type DashboardMetricStatus =
  | "NORMAL"
  | "WARNING"
  | "CRITICAL"
  | "INSUFFICIENT_DATA";

export interface ReportingPeriod {
  from: ISODate;
  to: ISODate;
}

export interface ApplicationPerformanceData {
  applicationId: UUID;
  status: string;
  submittedAt: ISODate;
  lastUpdatedAt: ISODate;
  decidedAt?: ISODate;
}

export interface CasePerformanceData {
  caseId: UUID;
  status: string;
  priority: string;
  createdAt: ISODate;
  lastUpdatedAt: ISODate;
  resolvedAt?: ISODate;
  dueAt?: ISODate;
}

export interface ProviderPerformanceData {
  providerId: UUID;
  referralId: UUID;
  status: string;
  createdAt: ISODate;
  completedAt?: ISODate;
}

export interface ResourcePerformanceData {
  poolId: UUID;
  totalQuantity: number;
  availableQuantity: number;
  reservedQuantity: number;
  distributedQuantity: number;
  updatedAt: ISODate;
}

export interface OutcomePerformanceData {
  outcomeId: UUID;
  outcomeType: string;
  status: string;
  identifiedAt: ISODate;
  verifiedAt?: ISODate;
}

export interface DashboardDataSource {
  getApplications(
    period: ReportingPeriod
  ): Promise<ApplicationPerformanceData[]>;

  getCases(
    period: ReportingPeriod
  ): Promise<CasePerformanceData[]>;

  getProviderReferrals(
    period: ReportingPeriod
  ): Promise<ProviderPerformanceData[]>;

  getResourcePools(
    period: ReportingPeriod
  ): Promise<ResourcePerformanceData[]>;

  getOutcomes(
    period: ReportingPeriod
  ): Promise<OutcomePerformanceData[]>;
}

export interface DashboardMetric {
  metricId: string;
  category: DashboardMetricCategory;
  name: string;
  description: string;
  value: number;
  unit: string;
  status: DashboardMetricStatus;
  calculatedAt: ISODate;
  sampleSize: number;
  limitations: string[];
}

export interface DashboardSection {
  category: DashboardMetricCategory;
  title: string;
  metrics: DashboardMetric[];
}

export interface BenefitsPerformanceDashboard {
  dashboardId: UUID;
  generatedAt: ISODate;
  reportingPeriod: ReportingPeriod;
  sections: DashboardSection[];
  overallStatus: DashboardMetricStatus;
  dataQualityWarnings: string[];
  reportingDisclaimer: string;
}

export interface DashboardThresholds {
  overdueCaseWarningPercent: number;
  criticalOverdueCasePercent: number;
  minimumDataPoints: number;
  maximumApplicationProcessingDays: number;
  minimumOutcomeVerificationRate: number;
}

export interface DashboardClock {
  now(): ISODate;
}

export interface DashboardIdGenerator {
  generate(): UUID;
}

export interface DashboardDependencies {
  source: DashboardDataSource;
  clock: DashboardClock;
  ids: DashboardIdGenerator;
  thresholds: DashboardThresholds;
}

/* =========================================================
   VALIDATION
   ========================================================= */

function validatePeriod(period: ReportingPeriod): void {
  const from = Date.parse(period.from);
  const to = Date.parse(period.to);

  if (
    !Number.isFinite(from) ||
    !Number.isFinite(to) ||
    from > to
  ) {
    throw new Error(
      "Dashboard reporting period is invalid."
    );
  }
}

function safePercentage(
  numerator: number,
  denominator: number
): number {
  if (denominator <= 0) {
    return 0;
  }

  return Math.round(
    (numerator / denominator) * 10000
  ) / 100;
}

function average(values: number[]): number | undefined {
  if (values.length === 0) {
    return undefined;
  }

  return values.reduce(
    (sum, value) => sum + value,
    0
  ) / values.length;
}

function elapsedDays(
  start: ISODate,
  end: ISODate
): number | undefined {
  const difference =
    Date.parse(end) - Date.parse(start);

  if (!Number.isFinite(difference) || difference < 0) {
    return undefined;
  }

  return difference / (1000 * 60 * 60 * 24);
}

/* =========================================================
   ENGINE
   ========================================================= */

export class BenefitsPerformanceDashboardEngine {
  constructor(
    private readonly dependencies: DashboardDependencies
  ) {
    this.validateThresholds(dependencies.thresholds);
  }

  private validateThresholds(
    thresholds: DashboardThresholds
  ): void {
    const percentages = [
      thresholds.overdueCaseWarningPercent,
      thresholds.criticalOverdueCasePercent,
      thresholds.minimumOutcomeVerificationRate
    ];

    if (
      percentages.some(
        (value) =>
          !Number.isFinite(value) ||
          value < 0 ||
          value > 100
      )
    ) {
      throw new Error(
        "Dashboard percentage thresholds must be between 0 and 100."
      );
    }

    if (
      thresholds.minimumDataPoints < 1 ||
      thresholds.maximumApplicationProcessingDays < 0
    ) {
      throw new Error(
        "Dashboard numeric thresholds are invalid."
      );
    }
  }

  async generateDashboard(
    period: ReportingPeriod
  ): Promise<BenefitsPerformanceDashboard> {
    validatePeriod(period);

    const generatedAt = this.dependencies.clock.now();

    const [
      applications,
      cases,
      referrals,
      resourcePools,
      outcomes
    ] = await Promise.all([
      this.dependencies.source.getApplications(period),
      this.dependencies.source.getCases(period),
      this.dependencies.source.getProviderReferrals(period),
      this.dependencies.source.getResourcePools(period),
      this.dependencies.source.getOutcomes(period)
    ]);

    const warnings: string[] = [];

    const sections: DashboardSection[] = [
      this.buildApplicationSection(
        applications,
        generatedAt
      ),
      this.buildCaseSection(
        cases,
        generatedAt
      ),
      this.buildProviderSection(
        referrals,
        generatedAt
      ),
      this.buildResourceSection(
        resourcePools,
        generatedAt
      ),
      this.buildOutcomeSection(
        outcomes,
        generatedAt
      )
    ];

    for (const section of sections) {
      for (const metric of section.metrics) {
        if (
          metric.sampleSize <
          this.dependencies.thresholds.minimumDataPoints
        ) {
          warnings.push(
            `${metric.name} has insufficient data for reliable interpretation.`
          );
        }
      }
    }

    const overallStatus = this.calculateOverallStatus(
      sections
    );

    return {
      dashboardId: this.dependencies.ids.generate(),
      generatedAt,
      reportingPeriod: period,
      sections,
      overallStatus,
      dataQualityWarnings: [...new Set(warnings)],
      reportingDisclaimer:
        "This dashboard summarizes recorded operational data. Metrics are not independent proof of program effectiveness, legal compliance, benefit eligibility, or individual member outcomes."
    };
  }

  /* =======================================================
     APPLICATION METRICS
     ======================================================= */

  private buildApplicationSection(
    records: ApplicationPerformanceData[],
    calculatedAt: ISODate
  ): DashboardSection {
    const total = records.length;

    const pending = records.filter(
      (record) =>
        ["SUBMITTED", "UNDER_REVIEW", "PENDING"].includes(
          record.status
        )
    );

    const decided = records.filter(
      (record) => Boolean(record.decidedAt)
    );

    const processingTimes = decided
      .map((record) =>
        elapsedDays(
          record.submittedAt,
          record.decidedAt!
        )
      )
      .filter(
        (value): value is number =>
          value !== undefined
      );

    const averageProcessing =
      average(processingTimes);

    const maximum =
      this.dependencies.thresholds
        .maximumApplicationProcessingDays;

    const metrics = [
      this.metric(
        "APPLICATIONS",
        "total_submissions",
        "Total applications",
        total,
        "applications",
        total
      ),
      this.metric(
        "APPLICATIONS",
        "pending_applications",
        "Pending applications",
        pending.length,
        "applications",
        total
      ),
      this.metric(
        "APPLICATIONS",
        "decided_applications",
        "Applications with recorded decisions",
        decided.length,
        "applications",
        total
      ),
      this.metric(
        "APPLICATIONS",
        "average_processing_days",
        "Average time to recorded decision",
        averageProcessing ?? 0,
        "days",
        processingTimes.length,
        averageProcessing === undefined
          ? "No valid completed processing intervals."
          : undefined,
        averageProcessing !== undefined &&
        averageProcessing > maximum
          ? "WARNING"
          : "NORMAL"
      )
    ];

    return {
      category: "APPLICATIONS",
      title: "Application Processing",
      metrics
    };
  }

  /* =======================================================
     CASE MANAGEMENT METRICS
     ======================================================= */

  private buildCaseSection(
    records: CasePerformanceData[],
    calculatedAt: ISODate
  ): DashboardSection {
    const now = Date.parse(calculatedAt);

    const openCases = records.filter(
      (record) =>
        !["RESOLVED", "CLOSED"].includes(record.status)
    );

    const overdueCases = openCases.filter(
      (record) =>
        record.dueAt &&
        Date.parse(record.dueAt) < now
    );

    const overduePercent = safePercentage(
      overdueCases.length,
      openCases.length
    );

    const warning =
      this.dependencies.thresholds
        .overdueCaseWarningPercent;

    const critical =
      this.dependencies.thresholds
        .criticalOverdueCasePercent;

    const overdueStatus: DashboardMetricStatus =
      overduePercent >= critical
        ? "CRITICAL"
        : overduePercent >= warning
          ? "WARNING"
          : "NORMAL";

    const resolved = records.filter(
      (record) =>
        Boolean(record.resolvedAt)
    );

    const metrics = [
      this.metric(
        "CASE_MANAGEMENT",
        "open_cases",
        "Open cases",
        openCases.length,
        "cases",
        records.length
      ),
      this.metric(
        "CASE_MANAGEMENT",
        "overdue_cases",
        "Overdue cases",
        overdueCases.length,
        "cases",
        openCases.length,
        undefined,
        overdueStatus
      ),
      this.metric(
        "CASE_MANAGEMENT",
        "overdue_case_rate",
        "Overdue case percentage",
        overduePercent,
        "%",
        openCases.length,
        undefined,
        overdueStatus
      ),
      this.metric(
        "CASE_MANAGEMENT",
        "resolved_cases",
        "Cases with recorded resolution",
        resolved.length,
        "cases",
        records.length
      )
    ];

    return {
      category: "CASE_MANAGEMENT",
      title: "Case Management",
      metrics
    };
  }

  /* =======================================================
     PROVIDER METRICS
     ======================================================= */

  private buildProviderSection(
    records: ProviderPerformanceData[],
    calculatedAt: ISODate
  ): DashboardSection {
    const completed = records.filter(
      (record) => record.status === "COMPLETED"
    );

    const accepted = records.filter(
      (record) => record.status === "ACCEPTED"
    );

    const pending = records.filter(
      (record) =>
        ["CREATED", "SENT", "PENDING"].includes(
          record.status
        )
    );

    const completedIntervals = completed
      .map((record) =>
        record.completedAt
          ? elapsedDays(
              record.createdAt,
              record.completedAt
            )
          : undefined
      )
      .filter(
        (value): value is number =>
          value !== undefined
      );

    const metrics = [
      this.metric(
        "PROVIDERS",
        "total_referrals",
        "Provider referrals",
        records.length,
        "referrals",
        records.length
      ),
      this.metric(
        "PROVIDERS",
        "accepted_referrals",
        "Accepted referrals",
        accepted.length,
        "referrals",
        records.length
      ),
      this.metric(
        "PROVIDERS",
        "completed_referrals",
        "Completed service referrals",
        completed.length,
        "referrals",
        records.length
      ),
      this.metric(
        "PROVIDERS",
        "pending_referrals",
        "Pending referrals",
        pending.length,
        "referrals",
        records.length
      ),
      this.metric(
        "PROVIDERS",
        "average_referral_completion_days",
        "Average referral completion time",
        average(completedIntervals) ?? 0,
        "days",
        completedIntervals.length
      )
    ];

    return {
      category: "PROVIDERS",
      title: "Provider Coordination",
      metrics
    };
  }

  /* =======================================================
     RESOURCE METRICS
     ======================================================= */

  private buildResourceSection(
    records: ResourcePerformanceData[],
    calculatedAt: ISODate
  ): DashboardSection {
    const totals = records.reduce(
      (result, pool) => {
        result.total += pool.totalQuantity;
        result.available += pool.availableQuantity;
        result.reserved += pool.reservedQuantity;
        result.distributed += pool.distributedQuantity;

        return result;
      },
      {
        total: 0,
        available: 0,
        reserved: 0,
        distributed: 0
      }
    );

    const invalidPools = records.filter(
      (pool) =>
        [
          pool.totalQuantity,
          pool.availableQuantity,
          pool.reservedQuantity,
          pool.distributedQuantity
        ].some(
          (value) =>
            !Number.isFinite(value) ||
            value < 0
        ) ||
        (
          pool.availableQuantity +
          pool.reservedQuantity +
          pool.distributedQuantity >
          pool.totalQuantity
        )
    );

    const metrics = [
      this.metric(
        "RESOURCE_ALLOCATION",
        "resource_pool_count",
        "Tracked resource pools",
        records.length,
        "pools",
        records.length
      ),
      this.metric(
        "RESOURCE_ALLOCATION",
        "total_resource_quantity",
        "Total tracked resource quantity",
        totals.total,
        "units",
        records.length
      ),
      this.metric(
        "RESOURCE_ALLOCATION",
        "available_resource_quantity",
        "Available resources",
        totals.available,
        "units",
        records.length
      ),
      this.metric(
        "RESOURCE_ALLOCATION",
        "reserved_resource_quantity",
        "Reserved resources",
        totals.reserved,
        "units",
        records.length
      ),
      this.metric(
        "RESOURCE_ALLOCATION",
        "distributed_resource_quantity",
        "Distributed resources",
        totals.distributed,
        "units",
        records.length
      ),
      this.metric(
        "RESOURCE_ALLOCATION",
        "invalid_resource_pools",
        "Resource pools requiring reconciliation",
        invalidPools.length,
        "pools",
        records.length,
        invalidPools.length > 0
          ? "One or more resource balances violate pool constraints."
          : undefined,
        invalidPools.length > 0
          ? "CRITICAL"
          : "NORMAL"
      )
    ];

    return {
      category: "RESOURCE_ALLOCATION",
      title: "Resource Allocation",
      metrics
    };
  }

  /* =======================================================
     OUTCOME METRICS
     ======================================================= */

  private buildOutcomeSection(
    records: OutcomePerformanceData[],
    calculatedAt: ISODate
  ): DashboardSection {
    const verified = records.filter(
      (record) =>
        record.status === "OUTCOME_VERIFIED" &&
        Boolean(record.verifiedAt)
    );

    const reported = records.filter(
      (record) =>
        record.status === "OUTCOME_REPORTED"
    );

    const unableToVerify = records.filter(
      (record) =>
        record.status === "UNABLE_TO_VERIFY"
    );

    const verificationRate = safePercentage(
      verified.length,
      records.length
    );

    const threshold =
      this.dependencies.thresholds
        .minimumOutcomeVerificationRate;

    const status: DashboardMetricStatus =
      records.length === 0
        ? "INSUFFICIENT_DATA"
        : verificationRate < threshold
          ? "WARNING"
          : "NORMAL";

    const metrics = [
      this.metric(
        "MEMBER_OUTCOMES",
        "tracked_outcomes",
        "Tracked outcome records",
        records.length,
        "records",
        records.length
      ),
      this.metric(
        "MEMBER_OUTCOMES",
        "verified_outcomes",
        "Verified outcomes",
        verified.length,
        "outcomes",
        records.length
      ),
      this.metric(
        "MEMBER_OUTCOMES",
        "reported_outcomes",
        "Reported but unverified outcomes",
        reported.length,
        "outcomes",
        records.length
      ),
      this.metric(
        "MEMBER_OUTCOMES",
        "unverified_outcomes",
        "Unable-to-verify outcomes",
        unableToVerify.length,
        "outcomes",
        records.length
      ),
      this.metric(
        "MEMBER_OUTCOMES",
        "outcome_verification_rate",
        "Outcome verification rate",
        verificationRate,
        "%",
        records.length,
        undefined,
        status
      )
    ];

    return {
      category: "MEMBER_OUTCOMES",
      title: "Member Outcomes",
      metrics
    };
  }

  /* =======================================================
     METRIC CONSTRUCTION
     ======================================================= */

  private metric(
    category: DashboardMetricCategory,
    metricId: string,
    name: string,
    value: number,
    unit: string,
    sampleSize: number,
    limitation?: string,
    status: DashboardMetricStatus = "NORMAL"
  ): DashboardMetric {
    const limitations = limitation
      ? [limitation]
      : [];

    return {
      metricId,
      category,
      name,
      description: name,
      value: Number.isFinite(value) ? value : 0,
      unit,
      status,
      calculatedAt: this.dependencies.clock.now(),
      sampleSize,
      limitations
    };
  }

  /* =======================================================
     OVERALL STATUS
     ======================================================= */

  private calculateOverallStatus(
    sections: DashboardSection[]
  ): DashboardMetricStatus {
    const metrics = sections.flatMap(
      (section) => section.metrics
    );

    if (
      metrics.every(
        (metric) =>
          metric.sampleSize <
          this.dependencies.thresholds.minimumDataPoints
      )
    ) {
      return "INSUFFICIENT_DATA";
    }

    if (
      metrics.some(
        (metric) => metric.status === "CRITICAL"
      )
    ) {
      return "CRITICAL";
    }

    if (
      metrics.some(
        (metric) => metric.status === "WARNING"
      )
    ) {
      return "WARNING";
    }

    if (
      metrics.some(
        (metric) =>
          metric.status === "INSUFFICIENT_DATA"
      )
    ) {
      return "INSUFFICIENT_DATA";
    }

    return "NORMAL";
  }
}


/* =========================================================
   BEAST PUBLIC BENEFITS MODERNIZATION ENGINE
   ACCESS CONTROL AND AUTHORIZATION
   ========================================================= */

export type SecurityUUID = string;

export type BenefitsRole =
  | "MEMBER"
  | "CASEWORKER"
  | "SUPERVISOR"
  | "PROVIDER"
  | "PROGRAM_ADMINISTRATOR"
  | "GOVERNANCE_OFFICER"
  | "SECURITY_ADMINISTRATOR"
  | "AUDITOR"
  | "SYSTEM_SERVICE";

export type BenefitsPermission =
  | "member:read:own"
  | "member:update:own"
  | "member:read:assigned"
  | "member:read:all"
  | "member:update:assigned"
  | "application:create:own"
  | "application:read:own"
  | "application:read:assigned"
  | "application:review"
  | "application:decide"
  | "case:create"
  | "case:read:own"
  | "case:read:assigned"
  | "case:read:all"
  | "case:update:assigned"
  | "case:assign"
  | "provider:read:directory"
  | "provider:update:own"
  | "referral:read:authorized"
  | "referral:create:authorized"
  | "resource:read"
  | "resource:recommend"
  | "resource:authorize"
  | "resource:distribute"
  | "outcome:read:own"
  | "outcome:read:assigned"
  | "outcome:record"
  | "outcome:verify"
  | "dashboard:read:operational"
  | "dashboard:read:governance"
  | "audit:read"
  | "security:manage:roles"
  | "security:read:events"
  | "system:configure";

export type ProtectedResourceType =
  | "MEMBER"
  | "APPLICATION"
  | "CASE"
  | "PROVIDER"
  | "REFERRAL"
  | "RESOURCE_POOL"
  | "ALLOCATION"
  | "OUTCOME"
  | "DASHBOARD"
  | "AUDIT_EVENT"
  | "SYSTEM";

export interface AuthenticatedPrincipal {
  principalId: SecurityUUID;
  roles: BenefitsRole[];
  active: boolean;
  authenticatedAt: string;
  sessionId: string;
  organizationId?: SecurityUUID;
  memberId?: SecurityUUID;
  providerId?: SecurityUUID;
  assignedCaseIds: SecurityUUID[];
  permissionsVersion: string;
}

export interface ProtectedResource {
  resourceId: SecurityUUID;
  resourceType: ProtectedResourceType;
  ownerId?: SecurityUUID;
  memberId?: SecurityUUID;
  assignedCaseworkerId?: SecurityUUID;
  organizationId?: SecurityUUID;
  providerId?: SecurityUUID;
  authorizedReferralId?: SecurityUUID;
  sensitiveFields?: string[];
}

export interface AuthorizationContext {
  principal: AuthenticatedPrincipal;
  permission: BenefitsPermission;
  resource?: ProtectedResource;
  requestedFields?: string[];
  purpose?: string;
}

export interface AuthorizationDecision {
  allowed: boolean;
  principalId: SecurityUUID;
  permission: BenefitsPermission;
  resourceId?: SecurityUUID;
  reason: string;
  evaluatedAt: string;
  policyVersion: string;
}

export interface RolePermissionDefinition {
  role: BenefitsRole;
  permissions: BenefitsPermission[];
}

export interface AccessAuditEvent {
  eventId: SecurityUUID;
  principalId: SecurityUUID;
  permission: BenefitsPermission;
  resourceId?: SecurityUUID;
  resourceType?: ProtectedResourceType;
  allowed: boolean;
  reason: string;
  timestamp: string;
  sessionId: string;
  purpose?: string;
}

export interface AccessAuditRepository {
  save(event: AccessAuditEvent): Promise<void>;
}

export interface SecurityClock {
  now(): string;
}

export interface SecurityIdGenerator {
  generate(): SecurityUUID;
}

export interface AccessControlDependencies {
  audit: AccessAuditRepository;
  clock: SecurityClock;
  ids: SecurityIdGenerator;
}

/* =========================================================
   DEFAULT ROLE PERMISSIONS
   ========================================================= */

export const DEFAULT_ROLE_PERMISSIONS:
  RolePermissionDefinition[] = [
    {
      role: "MEMBER",
      permissions: [
        "member:read:own",
        "member:update:own",
        "application:create:own",
        "application:read:own",
        "case:read:own",
        "provider:read:directory",
        "referral:read:authorized",
        "referral:create:authorized",
        "resource:read",
        "outcome:read:own",
        "outcome:record"
      ]
    },
    {
      role: "CASEWORKER",
      permissions: [
        "member:read:assigned",
        "member:update:assigned",
        "application:read:assigned",
        "application:review",
        "case:create",
        "case:read:assigned",
        "case:update:assigned",
        "provider:read:directory",
        "referral:read:authorized",
        "referral:create:authorized",
        "resource:read",
        "resource:recommend",
        "outcome:read:assigned",
        "outcome:record",
        "dashboard:read:operational"
      ]
    },
    {
      role: "SUPERVISOR",
      permissions: [
        "member:read:assigned",
        "member:update:assigned",
        "application:read:assigned",
        "application:review",
        "case:read:assigned",
        "case:update:assigned",
        "case:assign",
        "provider:read:directory",
        "referral:read:authorized",
        "resource:read",
        "resource:recommend",
        "outcome:read:assigned",
        "outcome:record",
        "outcome:verify",
        "dashboard:read:operational",
        "audit:read"
      ]
    },
    {
      role: "PROVIDER",
      permissions: [
        "provider:read:directory",
        "provider:update:own",
        "referral:read:authorized"
      ]
    },
    {
      role: "PROGRAM_ADMINISTRATOR",
      permissions: [
        "member:read:assigned",
        "application:read:assigned",
        "application:review",
        "application:decide",
        "case:read:assigned",
        "case:assign",
        "resource:read",
        "resource:recommend",
        "resource:authorize",
        "dashboard:read:operational"
      ]
    },
    {
      role: "GOVERNANCE_OFFICER",
      permissions: [
        "dashboard:read:governance",
        "audit:read"
      ]
    },
    {
      role: "SECURITY_ADMINISTRATOR",
      permissions: [
        "security:manage:roles",
        "security:read:events",
        "system:configure",
        "audit:read"
      ]
    },
    {
      role: "AUDITOR",
      permissions: [
        "dashboard:read:governance",
        "audit:read",
        "security:read:events"
      ]
    },
    {
      role: "SYSTEM_SERVICE",
      permissions: [
        "member:read:assigned",
        "application:read:assigned",
        "case:read:assigned",
        "resource:read",
        "outcome:read:assigned"
      ]
    }
  ];

/* =========================================================
   SENSITIVE FIELD RESTRICTIONS
   ========================================================= */

const RESTRICTED_FIELDS: Record<
  BenefitsRole,
  string[]
> = {
  MEMBER: [],
  CASEWORKER: [
    "authenticationCredentials",
    "paymentCardNumber",
    "fullBankAccountNumber"
  ],
  SUPERVISOR: [
    "authenticationCredentials",
    "paymentCardNumber",
    "fullBankAccountNumber"
  ],
  PROVIDER: [
    "authenticationCredentials",
    "fullGovernmentIdentifier",
    "fullBankAccountNumber",
    "financialAccountDetails"
  ],
  PROGRAM_ADMINISTRATOR: [
    "authenticationCredentials",
    "paymentCardNumber",
    "fullBankAccountNumber"
  ],
  GOVERNANCE_OFFICER: [
    "authenticationCredentials",
    "fullGovernmentIdentifier",
    "medicalRecordDetails",
    "fullBankAccountNumber"
  ],
  SECURITY_ADMINISTRATOR: [
    "authenticationCredentials",
    "fullGovernmentIdentifier",
    "medicalRecordDetails",
    "fullBankAccountNumber"
  ],
  AUDITOR: [
    "authenticationCredentials",
    "fullGovernmentIdentifier",
    "medicalRecordDetails",
    "fullBankAccountNumber"
  ],
  SYSTEM_SERVICE: [
    "authenticationCredentials",
    "fullGovernmentIdentifier",
    "fullBankAccountNumber"
  ]
};

/* =========================================================
   ACCESS CONTROL ENGINE
   ========================================================= */

export class BenefitsAccessControl {
  private readonly rolePermissions:
    Map<BenefitsRole, Set<BenefitsPermission>>;

  private readonly policyVersion = "1.0.0";

  constructor(
    private readonly dependencies: AccessControlDependencies,
    definitions: RolePermissionDefinition[] =
      DEFAULT_ROLE_PERMISSIONS
  ) {
    this.rolePermissions = new Map();

    for (const definition of definitions) {
      this.rolePermissions.set(
        definition.role,
        new Set(definition.permissions)
      );
    }
  }

  /* =======================================================
     AUTHORIZATION ENTRY POINT
     ======================================================= */

  async authorize(
    context: AuthorizationContext
  ): Promise<AuthorizationDecision> {
    const now = this.dependencies.clock.now();

    let allowed = true;
    let reason = "Authorization granted.";

    if (!context.principal.active) {
      allowed = false;
      reason = "Principal account is inactive.";
    }

    if (
      allowed &&
      !context.principal.principalId
    ) {
      allowed = false;
      reason = "Authenticated principal is invalid.";
    }

    if (
      allowed &&
      !context.principal.sessionId
    ) {
      allowed = false;
      reason = "Authenticated session is missing.";
    }

    if (
      allowed &&
      !context.principal.permissionsVersion
    ) {
      allowed = false;
      reason = "Permissions version is missing.";
    }

    if (
      allowed &&
      !this.hasPermission(
        context.principal,
        context.permission
      )
    ) {
      allowed = false;
      reason = "Required permission is not assigned.";
    }

    if (
      allowed &&
      context.resource &&
      !this.hasResourceAccess(context)
    ) {
      allowed = false;
      reason = "Principal does not have access to this resource.";
    }

    if (
      allowed &&
      !this.hasFieldAccess(context)
    ) {
      allowed = false;
      reason = "Requested fields exceed permitted access.";
    }

    if (
      allowed &&
      this.requiresPurpose(context.permission) &&
      !context.purpose?.trim()
    ) {
      allowed = false;
      reason = "A documented access purpose is required.";
    }

    const decision: AuthorizationDecision = {
      allowed,
      principalId: context.principal.principalId,
      permission: context.permission,
      resourceId: context.resource?.resourceId,
      reason,
      evaluatedAt: now,
      policyVersion: this.policyVersion
    };

    await this.recordAccess(context, decision);

    return decision;
  }

  /* =======================================================
     ROLE PERMISSION CHECK
     ======================================================= */

  private hasPermission(
    principal: AuthenticatedPrincipal,
    permission: BenefitsPermission
  ): boolean {
    return principal.roles.some((role) => {
      const permissions =
        this.rolePermissions.get(role);

      return permissions?.has(permission) ?? false;
    });
  }

  /* =======================================================
     RESOURCE OWNERSHIP AND ASSIGNMENT
     ======================================================= */

  private hasResourceAccess(
    context: AuthorizationContext
  ): boolean {
    const { principal, permission, resource } =
      context;

    if (!resource) {
      return true;
    }

    switch (permission) {
      case "member:read:own":
      case "member:update:own":
      case "application:create:own":
      case "application:read:own":
      case "case:read:own":
      case "outcome:read:own":
        return (
          principal.memberId !== undefined &&
          principal.memberId === resource.memberId
        );

      case "member:read:assigned":
      case "member:update:assigned":
      case "application:read:assigned":
      case "case:read:assigned":
      case "case:update:assigned":
      case "outcome:read:assigned":
        return (
          resource.assignedCaseworkerId ===
            principal.principalId ||
          (
            resource.resourceType === "CASE" &&
            principal.assignedCaseIds.includes(
              resource.resourceId
            )
          )
        );

      case "provider:update:own":
        return (
          principal.providerId !== undefined &&
          principal.providerId === resource.providerId
        );

      case "referral:read:authorized":
      case "referral:create:authorized":
        return (
          resource.resourceType === "REFERRAL" &&
          resource.providerId === principal.providerId &&
          Boolean(resource.authorizedReferralId)
        );

      case "member:read:all":
      case "case:read:all":
        return principal.roles.some((role) =>
          [
            "SECURITY_ADMINISTRATOR",
            "PROGRAM_ADMINISTRATOR"
          ].includes(role)
        );

      default:
        return true;
    }
  }

  /* =======================================================
     SENSITIVE FIELD ACCESS
     ======================================================= */

  private hasFieldAccess(
    context: AuthorizationContext
  ): boolean {
    const requested = context.requestedFields ?? [];

    if (requested.length === 0) {
      return true;
    }

    return context.principal.roles.every((role) => {
      const restricted =
        RESTRICTED_FIELDS[role] ?? [];

      return requested.every(
        (field) => !restricted.includes(field)
      );
    });
  }

  /* =======================================================
     PURPOSE LIMITATION
     ======================================================= */

  private requiresPurpose(
    permission: BenefitsPermission
  ): boolean {
    return [
      "member:read:assigned",
      "member:read:all",
      "member:update:assigned",
      "application:review",
      "application:decide",
      "case:read:assigned",
      "case:read:all",
      "case:update:assigned",
      "resource:authorize",
      "resource:distribute",
      "outcome:verify",
      "audit:read"
    ].includes(permission);
  }

  /* =======================================================
     ACCESS AUDIT
     ======================================================= */

  private async recordAccess(
    context: AuthorizationContext,
    decision: AuthorizationDecision
  ): Promise<void> {
    const event: AccessAuditEvent = {
      eventId: this.dependencies.ids.generate(),
      principalId: context.principal.principalId,
      permission: context.permission,
      resourceId: context.resource?.resourceId,
      resourceType: context.resource?.resourceType,
      allowed: decision.allowed,
      reason: decision.reason,
      timestamp: decision.evaluatedAt,
      sessionId: context.principal.sessionId,
      purpose: context.purpose
    };

    await this.dependencies.audit.save(event);
  }

  /* =======================================================
     PERMISSION INSPECTION
     ======================================================= */

  getPermissionsForRole(
    role: BenefitsRole
  ): BenefitsPermission[] {
    return [
      ...(this.rolePermissions.get(role) ?? [])
    ].sort();
  }

  /* =======================================================
     ROLE POLICY MANAGEMENT
     ======================================================= */

  replaceRolePermissions(
    role: BenefitsRole,
    permissions: BenefitsPermission[]
  ): void {
    const validPermissions =
      new Set<BenefitsPermission>([
        "member:read:own",
        "member:update:own",
        "member:read:assigned",
        "member:read:all",
        "member:update:assigned",
        "application:create:own",
        "application:read:own",
        "application:read:assigned",
        "application:review",
        "application:decide",
        "case:create",
        "case:read:own",
        "case:read:assigned",
        "case:read:all",
        "case:update:assigned",
        "case:assign",
        "provider:read:directory",
        "provider:update:own",
        "referral:read:authorized",
        "referral:create:authorized",
        "resource:read",
        "resource:recommend",
        "resource:authorize",
        "resource:distribute",
        "outcome:read:own",
        "outcome:read:assigned",
        "outcome:record",
        "outcome:verify",
        "dashboard:read:operational",
        "dashboard:read:governance",
        "audit:read",
        "security:manage:roles",
        "security:read:events",
        "system:configure"
      ]);

    if (
      permissions.some(
        (permission) =>
          !validPermissions.has(permission)
      )
    ) {
      throw new Error(
        "Role policy contains an invalid permission."
      );
    }

    this.rolePermissions.set(
      role,
      new Set(permissions)
    );
  }
}

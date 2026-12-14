
-- ============================================================
-- BEAST PUBLIC BENEFITS MODERNIZATION ENGINE
--
-- File: src/database/BenefitsSchema.sql
-- Database: PostgreSQL 15+
--
-- Purpose:
-- Core relational database foundation for benefits
-- administration, resource coordination, provider integration,
-- workflow tracking, and governance auditability.
--
-- SECURITY:
-- - Store document bytes in an approved encrypted object store.
-- - Keep credentials and encryption keys outside this database.
-- - Apply row-level security and application authorization.
-- - Restrict access to sensitive member information.
-- - Use transactional writes for financial/resource operations.
-- ============================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- ============================================================
-- 1. ENUMERATIONS
-- ============================================================

CREATE TYPE member_status AS ENUM (
    'ACTIVE',
    'INACTIVE',
    'SUSPENDED',
    'CLOSED'
);

CREATE TYPE application_status AS ENUM (
    'DRAFT',
    'SUBMITTED',
    'UNDER_REVIEW',
    'PENDING_DOCUMENTS',
    'PENDING_AGENCY_DECISION',
    'APPROVED',
    'DENIED',
    'WITHDRAWN',
    'CLOSED'
);

CREATE TYPE document_status AS ENUM (
    'RECEIVED',
    'PENDING_REVIEW',
    'VERIFIED',
    'REJECTED',
    'EXPIRED',
    'ARCHIVED'
);

CREATE TYPE case_status AS ENUM (
    'OPEN',
    'ASSIGNED',
    'IN_PROGRESS',
    'WAITING',
    'ESCALATED',
    'RESOLVED',
    'CLOSED'
);

CREATE TYPE task_status AS ENUM (
    'PENDING',
    'IN_PROGRESS',
    'BLOCKED',
    'COMPLETED',
    'CANCELLED'
);

CREATE TYPE provider_status AS ENUM (
    'PENDING',
    'VERIFIED',
    'SUSPENDED',
    'INACTIVE'
);

CREATE TYPE provider_verification_level AS ENUM (
    'UNVERIFIED',
    'IDENTITY_VERIFIED',
    'CREDENTIALS_VERIFIED',
    'CONTRACT_VERIFIED',
    'SUSPENDED'
);

CREATE TYPE referral_status AS ENUM (
    'CREATED',
    'SUBMITTED',
    'ACKNOWLEDGED',
    'ACCEPTED',
    'WAITLISTED',
    'SCHEDULED',
    'SERVICE_STARTED',
    'SERVICE_COMPLETED',
    'DECLINED',
    'CANCELLED',
    'FAILED'
);

CREATE TYPE consent_status AS ENUM (
    'ACTIVE',
    'REVOKED',
    'EXPIRED'
);

CREATE TYPE allocation_status AS ENUM (
    'PROPOSED',
    'AUTHORIZED',
    'RESERVED',
    'DISTRIBUTED',
    'CANCELLED',
    'EXPIRED'
);

CREATE TYPE outcome_status AS ENUM (
    'IDENTIFIED',
    'IN_PROGRESS',
    'SERVICE_CONNECTED',
    'SERVICE_DELIVERED',
    'REPORTED',
    'VERIFIED',
    'UNABLE_TO_VERIFY',
    'CLOSED'
);

CREATE TYPE workflow_status AS ENUM (
    'CREATED',
    'RUNNING',
    'PAUSED',
    'BLOCKED',
    'COMPLETED',
    'FAILED',
    'CANCELLED'
);

-- ============================================================
-- 2. MEMBERS
-- ============================================================

CREATE TABLE members (
    member_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    external_member_reference TEXT UNIQUE,

    status member_status NOT NULL DEFAULT 'ACTIVE',

    preferred_name TEXT,

    legal_name_encrypted BYTEA,

    date_of_birth_encrypted BYTEA,

    contact_data_encrypted BYTEA,

    preferred_language VARCHAR(20),

    accessibility_preferences JSONB NOT NULL DEFAULT '{}',

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    closed_at TIMESTAMPTZ,

    CONSTRAINT members_accessibility_object
        CHECK (jsonb_typeof(accessibility_preferences) = 'object')
);

CREATE INDEX idx_members_status
    ON members(status);

CREATE INDEX idx_members_created
    ON members(created_at);

-- ============================================================
-- 3. HOUSEHOLDS
-- ============================================================

CREATE TABLE households (
    household_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    household_reference TEXT UNIQUE,

    primary_member_id UUID REFERENCES members(member_id),

    household_size INTEGER NOT NULL CHECK (household_size > 0),

    address_encrypted BYTEA,

    county_code VARCHAR(20),

    state_code CHAR(2),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE household_members (
    household_id UUID NOT NULL
        REFERENCES households(household_id),

    member_id UUID NOT NULL
        REFERENCES members(member_id),

    relationship_code VARCHAR(50),

    start_date DATE NOT NULL DEFAULT CURRENT_DATE,

    end_date DATE,

    PRIMARY KEY (household_id, member_id, start_date),

    CHECK (end_date IS NULL OR end_date >= start_date)
);

CREATE INDEX idx_household_members_member
    ON household_members(member_id);

-- ============================================================
-- 4. BENEFIT PROGRAMS
-- ============================================================

CREATE TABLE benefit_programs (
    program_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    program_code VARCHAR(100) NOT NULL UNIQUE,

    program_name TEXT NOT NULL,

    category VARCHAR(50) NOT NULL,

    administering_agency TEXT,

    jurisdiction_state CHAR(2),

    official_information_url TEXT,

    active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE eligibility_rule_versions (
    rule_version_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    program_id UUID NOT NULL
        REFERENCES benefit_programs(program_id),

    version_number INTEGER NOT NULL CHECK (version_number > 0),

    rule_definition JSONB NOT NULL,

    source_reference TEXT NOT NULL,

    approved_for_use BOOLEAN NOT NULL DEFAULT FALSE,

    effective_from DATE NOT NULL,

    effective_until DATE,

    approved_by TEXT,

    approved_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    UNIQUE (program_id, version_number),

    CHECK (
        effective_until IS NULL OR
        effective_until >= effective_from
    ),

    CHECK (jsonb_typeof(rule_definition) = 'object')
);

CREATE INDEX idx_eligibility_rules_program_effective
    ON eligibility_rule_versions(
        program_id,
        effective_from,
        effective_until
    );

-- ============================================================
-- 5. BENEFITS APPLICATIONS
-- ============================================================

CREATE TABLE benefit_applications (
    application_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    member_id UUID NOT NULL
        REFERENCES members(member_id),

    program_id UUID NOT NULL
        REFERENCES benefit_programs(program_id),

    status application_status NOT NULL DEFAULT 'DRAFT',

    application_payload_encrypted BYTEA,

    submitted_by TEXT,

    submitted_at TIMESTAMPTZ,

    agency_reference TEXT,

    agency_decision_reference TEXT,

    agency_decision_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_applications_member
    ON benefit_applications(member_id);

CREATE INDEX idx_applications_program
    ON benefit_applications(program_id);

CREATE INDEX idx_applications_status
    ON benefit_applications(status);

CREATE INDEX idx_applications_submitted
    ON benefit_applications(submitted_at);

CREATE TABLE application_status_history (
    history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    application_id UUID NOT NULL
        REFERENCES benefit_applications(application_id),

    previous_status application_status,

    new_status application_status NOT NULL,

    changed_by TEXT NOT NULL,

    change_reason TEXT,

    source_reference TEXT,

    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_application_history
    ON application_status_history(
        application_id,
        changed_at DESC
    );

-- ============================================================
-- 6. DOCUMENTS AND EVIDENCE
-- ============================================================

CREATE TABLE member_documents (
    document_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    member_id UUID NOT NULL
        REFERENCES members(member_id),

    application_id UUID
        REFERENCES benefit_applications(application_id),

    storage_reference TEXT NOT NULL,

    original_filename_encrypted BYTEA,

    media_type VARCHAR(150) NOT NULL,

    file_size_bytes BIGINT NOT NULL
        CHECK (file_size_bytes > 0),

    sha256_hash CHAR(64) NOT NULL,

    status document_status NOT NULL DEFAULT 'RECEIVED',

    received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    verified_at TIMESTAMPTZ,

    verified_by TEXT,

    expiration_date DATE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_documents_member
    ON member_documents(member_id);

CREATE INDEX idx_documents_application
    ON member_documents(application_id);

CREATE INDEX idx_documents_hash
    ON member_documents(sha256_hash);

CREATE TABLE application_evidence (
    evidence_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    application_id UUID NOT NULL
        REFERENCES benefit_applications(application_id),

    document_id UUID
        REFERENCES member_documents(document_id),

    evidence_type VARCHAR(100) NOT NULL,

    verification_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',

    verified_by TEXT,

    verified_at TIMESTAMPTZ,

    source_reference TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_application_evidence
    ON application_evidence(application_id);

-- ============================================================
-- 7. CASE MANAGEMENT
-- ============================================================

CREATE TABLE benefits_cases (
    case_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    member_id UUID NOT NULL
        REFERENCES members(member_id),

    application_id UUID
        REFERENCES benefit_applications(application_id),

    assigned_worker_id TEXT,

    status case_status NOT NULL DEFAULT 'OPEN',

    priority VARCHAR(20) NOT NULL DEFAULT 'NORMAL',

    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    due_at TIMESTAMPTZ,

    resolved_at TIMESTAMPTZ,

    closed_at TIMESTAMPTZ,

    resolution_summary_encrypted BYTEA,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_cases_member
    ON benefits_cases(member_id);

CREATE INDEX idx_cases_worker_status
    ON benefits_cases(assigned_worker_id, status);

CREATE INDEX idx_cases_due
    ON benefits_cases(due_at)
    WHERE status NOT IN ('RESOLVED', 'CLOSED');

CREATE TABLE case_tasks (
    task_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    case_id UUID NOT NULL
        REFERENCES benefits_cases(case_id),

    title TEXT NOT NULL,

    description_encrypted BYTEA,

    assigned_to TEXT,

    status task_status NOT NULL DEFAULT 'PENDING',

    due_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_case_tasks_case
    ON case_tasks(case_id);

CREATE INDEX idx_case_tasks_assignee
    ON case_tasks(assigned_to, status);

CREATE TABLE case_notes (
    note_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    case_id UUID NOT NULL
        REFERENCES benefits_cases(case_id),

    author_id TEXT NOT NULL,

    note_content_encrypted BYTEA NOT NULL,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_case_notes_case
    ON case_notes(case_id, created_at DESC);

-- ============================================================
-- 8. PROVIDERS
-- ============================================================

CREATE TABLE service_providers (
    provider_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    organization_name TEXT NOT NULL,

    provider_category VARCHAR(80) NOT NULL,

    status provider_status NOT NULL DEFAULT 'PENDING',

    verification_level provider_verification_level
        NOT NULL DEFAULT 'UNVERIFIED',

    external_provider_reference TEXT,

    contact_data_encrypted BYTEA,

    service_areas JSONB NOT NULL DEFAULT '[]',

    verified_at TIMESTAMPTZ,

    verified_by TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (jsonb_typeof(service_areas) = 'array')
);

CREATE INDEX idx_providers_status
    ON service_providers(status);

CREATE INDEX idx_providers_category
    ON service_providers(provider_category);

CREATE TABLE provider_services (
    service_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    provider_id UUID NOT NULL
        REFERENCES service_providers(provider_id),

    service_name TEXT NOT NULL,

    category VARCHAR(80) NOT NULL,

    description TEXT,

    availability_status VARCHAR(30) NOT NULL DEFAULT 'UNKNOWN',

    accepted_programs JSONB NOT NULL DEFAULT '[]',

    active BOOLEAN NOT NULL DEFAULT TRUE,

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (jsonb_typeof(accepted_programs) = 'array')
);

CREATE INDEX idx_provider_services_provider
    ON provider_services(provider_id);

CREATE INDEX idx_provider_services_category
    ON provider_services(category);

CREATE TABLE provider_verification_records (
    verification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    provider_id UUID NOT NULL
        REFERENCES service_providers(provider_id),

    verification_type VARCHAR(100) NOT NULL,

    verification_source TEXT NOT NULL,

    external_evidence_reference TEXT,

    verification_result VARCHAR(30) NOT NULL,

    verified_by TEXT,

    verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    expiration_date DATE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_provider_verification
    ON provider_verification_records(
        provider_id,
        verified_at DESC
    );

-- ============================================================
-- 9. PROVIDER PRICING
-- ============================================================

CREATE TABLE provider_prices (
    price_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    provider_id UUID NOT NULL
        REFERENCES service_providers(provider_id),

    service_id UUID NOT NULL
        REFERENCES provider_services(service_id),

    amount NUMERIC(14, 2) NOT NULL CHECK (amount >= 0),

    currency CHAR(3) NOT NULL,

    pricing_unit VARCHAR(80) NOT NULL,

    scope_key VARCHAR(150) NOT NULL,

    price_type VARCHAR(30) NOT NULL,

    source_type VARCHAR(50) NOT NULL,

    effective_from DATE NOT NULL,

    effective_until DATE,

    verified_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (
        effective_until IS NULL OR
        effective_until >= effective_from
    )
);

CREATE INDEX idx_provider_prices_service
    ON provider_prices(
        service_id,
        currency,
        pricing_unit,
        scope_key
    );

-- ============================================================
-- 10. MEMBER CONSENT
-- ============================================================

CREATE TABLE member_consents (
    consent_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    member_id UUID NOT NULL
        REFERENCES members(member_id),

    provider_id UUID
        REFERENCES service_providers(provider_id),

    purpose VARCHAR(150) NOT NULL,

    permitted_data_categories JSONB NOT NULL DEFAULT '[]',

    permitted_actions JSONB NOT NULL DEFAULT '[]',

    status consent_status NOT NULL DEFAULT 'ACTIVE',

    granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    expires_at TIMESTAMPTZ,

    revoked_at TIMESTAMPTZ,

    consent_record_reference TEXT,

    CHECK (
        jsonb_typeof(permitted_data_categories) = 'array'
    ),

    CHECK (
        jsonb_typeof(permitted_actions) = 'array'
    ),

    CHECK (
        expires_at IS NULL OR
        expires_at > granted_at
    )
);

CREATE INDEX idx_member_consents_member
    ON member_consents(member_id);

CREATE INDEX idx_member_consents_provider
    ON member_consents(provider_id);

CREATE INDEX idx_member_consents_active
    ON member_consents(member_id, status)
    WHERE status = 'ACTIVE';

CREATE TABLE consent_history (
    consent_history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    consent_id UUID NOT NULL
        REFERENCES member_consents(consent_id),

    previous_status consent_status,

    new_status consent_status NOT NULL,

    changed_by TEXT NOT NULL,

    reason TEXT,

    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 11. PROVIDER REFERRALS
-- ============================================================

CREATE TABLE provider_referrals (
    referral_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    member_id UUID NOT NULL
        REFERENCES members(member_id),

    provider_id UUID NOT NULL
        REFERENCES service_providers(provider_id),

    service_id UUID NOT NULL
        REFERENCES provider_services(service_id),

    consent_id UUID NOT NULL
        REFERENCES member_consents(consent_id),

    external_referral_reference TEXT,

    status referral_status NOT NULL DEFAULT 'CREATED',

    request_payload_encrypted BYTEA,

    idempotency_key VARCHAR(128) NOT NULL UNIQUE,

    correlation_id VARCHAR(128) NOT NULL,

    submitted_at TIMESTAMPTZ,

    acknowledged_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_referrals_member
    ON provider_referrals(member_id);

CREATE INDEX idx_referrals_provider_status
    ON provider_referrals(provider_id, status);

CREATE INDEX idx_referrals_service
    ON provider_referrals(service_id);

CREATE TABLE referral_status_history (
    status_history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    referral_id UUID NOT NULL
        REFERENCES provider_referrals(referral_id),

    previous_status referral_status,

    new_status referral_status NOT NULL,

    source_reference TEXT,

    changed_by TEXT NOT NULL,

    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_referral_history
    ON referral_status_history(
        referral_id,
        changed_at DESC
    );

-- ============================================================
-- 12. RESOURCE POOLS AND ALLOCATIONS
-- ============================================================

CREATE TABLE resource_pools (
    pool_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    pool_name TEXT NOT NULL,

    category VARCHAR(80) NOT NULL,

    jurisdiction_state CHAR(2),

    total_quantity NUMERIC(18, 4) NOT NULL
        CHECK (total_quantity >= 0),

    available_quantity NUMERIC(18, 4) NOT NULL
        CHECK (available_quantity >= 0),

    unit_of_measure VARCHAR(50) NOT NULL,

    currency CHAR(3),

    active BOOLEAN NOT NULL DEFAULT TRUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (available_quantity <= total_quantity)
);

CREATE INDEX idx_resource_pools_category
    ON resource_pools(category, active);

CREATE TABLE resource_allocations (
    allocation_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    pool_id UUID NOT NULL
        REFERENCES resource_pools(pool_id),

    member_id UUID NOT NULL
        REFERENCES members(member_id),

    application_id UUID
        REFERENCES benefit_applications(application_id),

    quantity NUMERIC(18, 4) NOT NULL
        CHECK (quantity > 0),

    unit_of_measure VARCHAR(50) NOT NULL,

    currency CHAR(3),

    status allocation_status NOT NULL DEFAULT 'PROPOSED',

    recommended_by TEXT,

    authorized_by TEXT,

    authorization_reference TEXT,

    reserved_at TIMESTAMPTZ,

    distributed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_allocations_pool_status
    ON resource_allocations(pool_id, status);

CREATE INDEX idx_allocations_member
    ON resource_allocations(member_id);

-- ============================================================
-- 13. MEMBER OUTCOMES
-- ============================================================

CREATE TABLE member_outcomes (
    outcome_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    member_id UUID NOT NULL
        REFERENCES members(member_id),

    referral_id UUID
        REFERENCES provider_referrals(referral_id),

    outcome_type VARCHAR(100) NOT NULL,

    indicator_code VARCHAR(100) NOT NULL,

    measurement_value NUMERIC(18, 4),

    measurement_unit VARCHAR(80),

    status outcome_status NOT NULL DEFAULT 'IDENTIFIED',

    reported_at TIMESTAMPTZ,

    verified_at TIMESTAMPTZ,

    verified_by TEXT,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_outcomes_member
    ON member_outcomes(member_id);

CREATE INDEX idx_outcomes_type_status
    ON member_outcomes(indicator_code, status);

CREATE TABLE outcome_evidence (
    evidence_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    outcome_id UUID NOT NULL
        REFERENCES member_outcomes(outcome_id),

    document_id UUID
        REFERENCES member_documents(document_id),

    evidence_reference TEXT,

    verification_status VARCHAR(30) NOT NULL DEFAULT 'PENDING',

    verified_by TEXT,

    verified_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================
-- 14. WORKFLOW EXECUTION
-- ============================================================

CREATE TABLE benefits_workflows (
    workflow_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    member_id UUID NOT NULL
        REFERENCES members(member_id),

    request_id VARCHAR(128) NOT NULL UNIQUE,

    status workflow_status NOT NULL DEFAULT 'CREATED',

    current_stage VARCHAR(100),

    workflow_version INTEGER NOT NULL DEFAULT 1,

    state_payload_encrypted BYTEA,

    idempotency_key VARCHAR(128) NOT NULL UNIQUE,

    started_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workflows_member
    ON benefits_workflows(member_id);

CREATE INDEX idx_workflows_status
    ON benefits_workflows(status);

CREATE TABLE workflow_stage_history (
    stage_history_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    workflow_id UUID NOT NULL
        REFERENCES benefits_workflows(workflow_id),

    stage_name VARCHAR(100) NOT NULL,

    stage_status VARCHAR(30) NOT NULL,

    attempt_number INTEGER NOT NULL DEFAULT 1,

    started_at TIMESTAMPTZ,

    completed_at TIMESTAMPTZ,

    failure_code VARCHAR(100),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_workflow_stage_history
    ON workflow_stage_history(workflow_id, created_at);

-- ============================================================
-- 15. INTEGRATION OUTBOX
-- ============================================================

CREATE TABLE integration_outbox (
    outbox_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    destination_type VARCHAR(80) NOT NULL,

    destination_id VARCHAR(150) NOT NULL,

    event_type VARCHAR(150) NOT NULL,

    aggregate_type VARCHAR(100) NOT NULL,

    aggregate_id UUID NOT NULL,

    payload_encrypted BYTEA NOT NULL,

    idempotency_key VARCHAR(128) NOT NULL UNIQUE,

    delivery_attempts INTEGER NOT NULL DEFAULT 0,

    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    delivered_at TIMESTAMPTZ,

    last_error_code VARCHAR(100),

    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_outbox_pending
    ON integration_outbox(available_at)
    WHERE delivered_at IS NULL;

-- ============================================================
-- 16. AUDIT EVENTS
-- ============================================================

CREATE TABLE audit_events (
    audit_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    actor_id TEXT NOT NULL,

    action VARCHAR(150) NOT NULL,

    resource_type VARCHAR(100) NOT NULL,

    resource_id TEXT,

    outcome VARCHAR(30) NOT NULL,

    purpose VARCHAR(150),

    correlation_id VARCHAR(128),

    event_payload JSONB NOT NULL DEFAULT '{}',

    previous_event_hash CHAR(64),

    event_hash CHAR(64) NOT NULL,

    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CHECK (jsonb_typeof(event_payload) = 'object')
);

CREATE INDEX idx_audit_actor
    ON audit_events(actor_id, occurred_at DESC);

CREATE INDEX idx_audit_resource
    ON audit_events(resource_type, resource_id);

CREATE INDEX idx_audit_correlation
    ON audit_events(correlation_id);

CREATE INDEX idx_audit_occurred
    ON audit_events(occurred_at DESC);

-- ============================================================
-- 17. SECURITY ACCESS EVENTS
-- ============================================================

CREATE TABLE security_access_events (
    security_event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    actor_id TEXT NOT NULL,

    permission_requested VARCHAR(150) NOT NULL,

    resource_type VARCHAR(100),

    resource_id TEXT,

    decision VARCHAR(20) NOT NULL,

    denial_reason VARCHAR(250),

    session_reference TEXT,

    correlation_id VARCHAR(128),

    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_security_events_actor
    ON security_access_events(actor_id, occurred_at DESC);

CREATE INDEX idx_security_events_decision
    ON security_access_events(decision, occurred_at DESC);

-- ============================================================
-- 18. UPDATED_AT TRIGGER
-- ============================================================

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = NOW();
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DO $$
DECLARE
    table_name TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'members',
        'households',
        'benefit_programs',
        'benefit_applications',
        'benefits_cases',
        'service_providers',
        'provider_services',
        'provider_referrals',
        'resource_pools',
        'resource_allocations',
        'member_outcomes',
        'benefits_workflows'
    ]
    LOOP
        EXECUTE format(
            'CREATE TRIGGER %I_updated_at
             BEFORE UPDATE ON %I
             FOR EACH ROW EXECUTE FUNCTION set_updated_at()',
            table_name,
            table_name
        );
    END LOOP;
END;
$$;

-- ============================================================
-- 19. AUDIT EVENT IMMUTABILITY
-- ============================================================

CREATE OR REPLACE FUNCTION prevent_audit_mutation()
RETURNS TRIGGER AS $$
BEGIN
    RAISE EXCEPTION
        'Audit events cannot be updated or deleted';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_events_immutable
BEFORE UPDATE OR DELETE ON audit_events
FOR EACH ROW
EXECUTE FUNCTION prevent_audit_mutation();

-- ============================================================
-- 20. RESOURCE ALLOCATION CONSISTENCY
-- ============================================================

CREATE OR REPLACE FUNCTION validate_resource_allocation()
RETURNS TRIGGER AS $$
DECLARE
    pool_unit VARCHAR(50);
    pool_currency CHAR(3);
BEGIN
    SELECT unit_of_measure, currency
    INTO pool_unit, pool_currency
    FROM resource_pools
    WHERE pool_id = NEW.pool_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Resource pool not found';
    END IF;

    IF NEW.unit_of_measure <> pool_unit THEN
        RAISE EXCEPTION
            'Allocation unit does not match resource pool unit';
    END IF;

    IF NEW.currency IS DISTINCT FROM pool_currency THEN
        RAISE EXCEPTION
            'Allocation currency does not match resource pool currency';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER resource_allocation_validate
BEFORE INSERT OR UPDATE OF
    pool_id,
    unit_of_measure,
    currency
ON resource_allocations
FOR EACH ROW
EXECUTE FUNCTION validate_resource_allocation();

-- ============================================================
-- 21. MEMBER CONSENT VALIDATION
-- ============================================================

CREATE OR REPLACE FUNCTION validate_referral_consent()
RETURNS TRIGGER AS $$
DECLARE
    consent_member UUID;
    consent_provider UUID;
    consent_state consent_status;
    consent_expiration TIMESTAMPTZ;
    consent_actions JSONB;
BEGIN
    SELECT
        member_id,
        provider_id,
        status,
        expires_at,
        permitted_actions
    INTO
        consent_member,
        consent_provider,
        consent_state,
        consent_expiration,
        consent_actions
    FROM member_consents
    WHERE consent_id = NEW.consent_id
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Consent record not found';
    END IF;

    IF consent_member <> NEW.member_id THEN
        RAISE EXCEPTION 'Consent member mismatch';
    END IF;

    IF consent_provider IS NOT NULL
       AND consent_provider <> NEW.provider_id THEN
        RAISE EXCEPTION 'Consent provider mismatch';
    END IF;

    IF consent_state <> 'ACTIVE' THEN
        RAISE EXCEPTION 'Consent is not active';
    END IF;

    IF consent_expiration IS NOT NULL
       AND consent_expiration <= NOW() THEN
        RAISE EXCEPTION 'Consent has expired';
    END IF;

    IF NOT consent_actions ? 'SUBMIT_REFERRAL' THEN
        RAISE EXCEPTION
            'Consent does not permit referral submission';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER provider_referral_consent_check
BEFORE INSERT ON provider_referrals
FOR EACH ROW
EXECUTE FUNCTION validate_referral_consent();

-- ============================================================
-- 22. APPLICATION STATUS TRANSITION VALIDATION
-- ============================================================

CREATE OR REPLACE FUNCTION validate_application_transition()
RETURNS TRIGGER AS $$
BEGIN
    IF OLD.status = NEW.status THEN
        RETURN NEW;
    END IF;

    IF OLD.status IN ('APPROVED', 'DENIED', 'WITHDRAWN', 'CLOSED') THEN
        RAISE EXCEPTION
            'Terminal application status cannot be changed';
    END IF;

    IF NOT (
        (OLD.status = 'DRAFT' AND NEW.status IN ('SUBMITTED', 'WITHDRAWN'))
        OR
        (OLD.status = 'SUBMITTED' AND NEW.status IN (
            'UNDER_REVIEW',
            'PENDING_DOCUMENTS',
            'PENDING_AGENCY_DECISION',
            'WITHDRAWN'
        ))
        OR
        (OLD.status = 'UNDER_REVIEW' AND NEW.status IN (
            'PENDING_DOCUMENTS',
            'PENDING_AGENCY_DECISION',
            'WITHDRAWN'
        ))
        OR
        (OLD.status = 'PENDING_DOCUMENTS' AND NEW.status IN (
            'UNDER_REVIEW',
            'PENDING_AGENCY_DECISION',
            'WITHDRAWN'
        ))
        OR
        (OLD.status = 'PENDING_AGENCY_DECISION' AND NEW.status IN (
            'UNDER_REVIEW',
            'APPROVED',
            'DENIED',
            'WITHDRAWN'
        ))
    ) THEN
        RAISE EXCEPTION
            'Invalid application status transition';
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER application_transition_check
BEFORE UPDATE OF status ON benefit_applications
FOR EACH ROW
EXECUTE FUNCTION validate_application_transition();

-- ============================================================
-- 23. BASIC DATABASE SECURITY
-- ============================================================

REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;

REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM PUBLIC;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA public FROM PUBLIC;

-- Create dedicated database roles separately through
-- controlled infrastructure provisioning.
--
-- Example role separation:
--   beast_api_role
--   beast_caseworker_role
--   beast_provider_role
--   beast_auditor_role
--   beast_migration_role
--
-- Do not grant application users unrestricted table access.
--
-- Configure row-level security policies after the identity
-- and tenant model is finalized.

COMMIT;

-- ============================================================
-- END OF BEAST BENEFITS DATABASE SCHEMA
-- ============================================================

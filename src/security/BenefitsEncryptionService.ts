
/**
 * BEAST Public Benefits Modernization Engine
 *
 * File: src/security/BenefitsEncryptionService.ts
 *
 * Purpose:
 * Provide envelope encryption, authenticated field encryption,
 * context binding, decryption safeguards, and key rotation support
 * for sensitive public-benefits information.
 *
 * SECURITY REQUIREMENTS:
 * - Use a vetted AEAD implementation such as AES-256-GCM.
 * - Use an approved KMS/HSM for key generation and wrapping.
 * - Never hardcode encryption keys or persist plaintext DEKs.
 * - Never log plaintext, raw keys, or decrypted sensitive values.
 * - Treat authentication failures as fatal.
 * - Bind encrypted values to their resource and field context.
 *
 * This module defines the application boundary. A production
 * adapter must implement the cryptographic and KMS interfaces
 * using approved libraries and infrastructure.
 */

/* ============================================================
   1. SECURITY TYPES
============================================================ */

export type EncryptionAlgorithm =
  | "AES-256-GCM";

export type EncryptionFormatVersion = 1;

export interface EncryptionContext {
  tenantId: string;
  resourceType: string;
  resourceId: string;
  fieldName: string;
}

export interface DataEncryptionKey {
  plaintextKey: Uint8Array;
  wrappedKey: string;
  keyId: string;
}

export interface EncryptedValue {
  formatVersion: EncryptionFormatVersion;
  algorithm: EncryptionAlgorithm;

  keyId: string;
  wrappedDataKey: string;

  nonce: string;
  ciphertext: string;
  authenticationTag: string;

  context: EncryptionContext;
  contextDigest: string;

  encryptedAt: string;
}

export interface EncryptionResult {
  encryptedValue: EncryptedValue;
  operationId: string;
}

export interface DecryptionResult {
  plaintext: string;
  operationId: string;
  keyId: string;
}

/* ============================================================
   2. CRYPTOGRAPHIC PROVIDER CONTRACT
============================================================ */

export interface AeadEncryptionResult {
  ciphertext: Uint8Array;
  authenticationTag: Uint8Array;
}

export interface CryptoProvider {
  /**
   * Generates a fresh data-encryption key and returns
   * both the plaintext key and its KMS-wrapped representation.
   */
  generateDataKey(
    keyEncryptionKeyId: string
  ): Promise<DataEncryptionKey>;

  /**
   * Reconstructs a plaintext DEK from its wrapped representation.
   * The provider must enforce KMS authorization.
   */
  unwrapDataKey(
    wrappedKey: string,
    keyId: string
  ): Promise<Uint8Array>;

  /**
   * Generates a cryptographically secure nonce.
   * Nonce requirements must match the selected AEAD algorithm.
   */
  generateNonce(): Promise<Uint8Array>;

  /**
   * Performs authenticated encryption using a vetted
   * cryptographic implementation.
   */
  encryptAead(
    plaintext: Uint8Array,
    key: Uint8Array,
    nonce: Uint8Array,
    associatedData: Uint8Array
  ): Promise<AeadEncryptionResult>;

  /**
   * Performs authenticated decryption.
   * Must reject invalid authentication tags.
   */
  decryptAead(
    ciphertext: Uint8Array,
    authenticationTag: Uint8Array,
    key: Uint8Array,
    nonce: Uint8Array,
    associatedData: Uint8Array
  ): Promise<Uint8Array>;

  /**
   * Rewraps a DEK through the KMS without exposing
   * the underlying plaintext DEK to application code.
   */
  rewrapDataKey(
    wrappedKey: string,
    currentKeyId: string,
    destinationKeyId: string
  ): Promise<{
    wrappedKey: string;
    keyId: string;
  }>;
}

/* ============================================================
   3. SERIALIZATION AND ENCODING CONTRACTS
============================================================ */

export interface SecureCodec {
  encodeText(value: string): Uint8Array;
  decodeText(value: Uint8Array): string;

  encodeBytes(value: Uint8Array): string;
  decodeBytes(value: string): Uint8Array;

  /**
   * Must use deterministic canonical serialization.
   * Property order and encoding must be stable.
   */
  canonicalize(value: unknown): Uint8Array;
}

export interface SecureDigest {
  sha256(value: Uint8Array): Promise<string>;
}

export interface EncryptionClock {
  now(): string;
}

export interface EncryptionIdGenerator {
  generate(): string;
}

export interface EncryptionAuditWriter {
  record(event: EncryptionAuditEvent): Promise<void>;
}

export interface EncryptionAuditEvent {
  eventId: string;
  operationId: string;

  operation:
    | "FIELD_ENCRYPTED"
    | "FIELD_DECRYPTED"
    | "KEY_REWRAPPED"
    | "ENCRYPTION_FAILED"
    | "DECRYPTION_FAILED";

  tenantId: string;
  resourceType: string;
  resourceId: string;
  fieldName: string;

  keyId?: string;
  occurredAt: string;

  outcome: "SUCCESS" | "FAILURE";
  reasonCode?: string;
}

/* ============================================================
   4. ENCRYPTION ERRORS
============================================================ */

export class EncryptionServiceError extends Error {
  constructor(
    message: string,
    public readonly code: string
  ) {
    super(message);
    this.name = "EncryptionServiceError";
  }
}

export class EncryptionContextMismatchError
  extends EncryptionServiceError {
  constructor() {
    super(
      "Encrypted value does not match the requested resource context.",
      "ENCRYPTION_CONTEXT_MISMATCH"
    );
  }
}

export class EncryptionAuthenticationError
  extends EncryptionServiceError {
  constructor() {
    super(
      "Authenticated decryption failed.",
      "ENCRYPTION_AUTHENTICATION_FAILED"
    );
  }
}

/* ============================================================
   5. SERVICE CONFIGURATION
============================================================ */

export interface BenefitsEncryptionConfiguration {
  activeKeyEncryptionKeyId: string;
  algorithm: EncryptionAlgorithm;
  maximumPlaintextBytes: number;
  requireAudit: boolean;
}

/* ============================================================
   6. BENEFITS ENCRYPTION SERVICE
============================================================ */

export class BenefitsEncryptionService {
  constructor(
    private readonly crypto: CryptoProvider,
    private readonly codec: SecureCodec,
    private readonly digest: SecureDigest,
    private readonly clock: EncryptionClock,
    private readonly ids: EncryptionIdGenerator,
    private readonly audit: EncryptionAuditWriter,
    private readonly configuration: BenefitsEncryptionConfiguration
  ) {
    this.validateConfiguration();
  }

  /* ----------------------------------------------------------
     ENCRYPT A SENSITIVE FIELD
  ---------------------------------------------------------- */

  async encryptField(
    plaintext: string,
    context: EncryptionContext
  ): Promise<EncryptionResult> {
    this.validateContext(context);

    if (typeof plaintext !== "string") {
      throw new EncryptionServiceError(
        "Plaintext must be a string.",
        "INVALID_PLAINTEXT"
      );
    }

    const plaintextBytes = this.codec.encodeText(plaintext);

    if (
      plaintextBytes.length >
      this.configuration.maximumPlaintextBytes
    ) {
      throw new EncryptionServiceError(
        "Plaintext exceeds the configured encryption limit.",
        "PLAINTEXT_SIZE_LIMIT_EXCEEDED"
      );
    }

    const operationId = this.ids.generate();

    let dataKey: DataEncryptionKey | undefined;

    try {
      const associatedData = this.buildAssociatedData(context);

      const contextDigest = await this.digest.sha256(
        associatedData
      );

      dataKey = await this.crypto.generateDataKey(
        this.configuration.activeKeyEncryptionKeyId
      );

      const nonce = await this.crypto.generateNonce();

      const encrypted = await this.crypto.encryptAead(
        plaintextBytes,
        dataKey.plaintextKey,
        nonce,
        associatedData
      );

      const encryptedValue: EncryptedValue = {
        formatVersion: 1,
        algorithm: this.configuration.algorithm,

        keyId: dataKey.keyId,
        wrappedDataKey: dataKey.wrappedKey,

        nonce: this.codec.encodeBytes(nonce),
        ciphertext: this.codec.encodeBytes(
          encrypted.ciphertext
        ),
        authenticationTag: this.codec.encodeBytes(
          encrypted.authenticationTag
        ),

        context: { ...context },
        contextDigest,

        encryptedAt: this.clock.now()
      };

      await this.writeAudit({
        eventId: this.ids.generate(),
        operationId,
        operation: "FIELD_ENCRYPTED",
        tenantId: context.tenantId,
        resourceType: context.resourceType,
        resourceId: context.resourceId,
        fieldName: context.fieldName,
        keyId: dataKey.keyId,
        occurredAt: this.clock.now(),
        outcome: "SUCCESS"
      });

      return {
        encryptedValue,
        operationId
      };
    } catch {
      await this.writeFailureAudit(
        operationId,
        "ENCRYPTION_FAILED",
        context,
        "ENCRYPTION_OPERATION_FAILED"
      );

      throw new EncryptionServiceError(
        "Sensitive field encryption failed.",
        "ENCRYPTION_OPERATION_FAILED"
      );
    } finally {
      // Best-effort memory cleanup. JavaScript runtimes do not
      // guarantee complete removal of copies from memory.
      dataKey?.plaintextKey.fill(0);
      plaintextBytes.fill(0);
    }
  }

  /* ----------------------------------------------------------
     DECRYPT A SENSITIVE FIELD
  ---------------------------------------------------------- */

  async decryptField(
    encryptedValue: EncryptedValue,
    expectedContext: EncryptionContext
  ): Promise<DecryptionResult> {
    this.validateContext(expectedContext);
    this.validateEnvelope(encryptedValue);

    const operationId = this.ids.generate();

    let plaintextKey: Uint8Array | undefined;
    let plaintextBytes: Uint8Array | undefined;

    try {
      if (
        !this.contextsMatch(
          encryptedValue.context,
          expectedContext
        )
      ) {
        throw new EncryptionContextMismatchError();
      }

      const associatedData = this.buildAssociatedData(
        expectedContext
      );

      const expectedDigest = await this.digest.sha256(
        associatedData
      );

      if (expectedDigest !== encryptedValue.contextDigest) {
        throw new EncryptionContextMismatchError();
      }

      plaintextKey = await this.crypto.unwrapDataKey(
        encryptedValue.wrappedDataKey,
        encryptedValue.keyId
      );

      plaintextBytes = await this.crypto.decryptAead(
        this.codec.decodeBytes(encryptedValue.ciphertext),
        this.codec.decodeBytes(
          encryptedValue.authenticationTag
        ),
        plaintextKey,
        this.codec.decodeBytes(encryptedValue.nonce),
        associatedData
      );

      const plaintext = this.codec.decodeText(
        plaintextBytes
      );

      await this.writeAudit({
        eventId: this.ids.generate(),
        operationId,
        operation: "FIELD_DECRYPTED",
        tenantId: expectedContext.tenantId,
        resourceType: expectedContext.resourceType,
        resourceId: expectedContext.resourceId,
        fieldName: expectedContext.fieldName,
        keyId: encryptedValue.keyId,
        occurredAt: this.clock.now(),
        outcome: "SUCCESS"
      });

      return {
        plaintext,
        operationId,
        keyId: encryptedValue.keyId
      };
    } catch (error) {
      await this.writeFailureAudit(
        operationId,
        "DECRYPTION_FAILED",
        expectedContext,
        error instanceof EncryptionServiceError
          ? error.code
          : "DECRYPTION_OPERATION_FAILED"
      );

      if (
        error instanceof EncryptionContextMismatchError
      ) {
        throw error;
      }

      throw new EncryptionAuthenticationError();
    } finally {
      plaintextKey?.fill(0);
      plaintextBytes?.fill(0);
    }
  }

  /* ----------------------------------------------------------
     REWRAP DATA KEY DURING KEY ROTATION
  ---------------------------------------------------------- */

  async rewrapFieldDataKey(
    encryptedValue: EncryptedValue,
    expectedContext: EncryptionContext,
    destinationKeyId: string
  ): Promise<EncryptedValue> {
    this.validateContext(expectedContext);
    this.validateEnvelope(encryptedValue);

    if (
      !this.contextsMatch(
        encryptedValue.context,
        expectedContext
      )
    ) {
      throw new EncryptionContextMismatchError();
    }

    const associatedData = this.buildAssociatedData(
      expectedContext
    );

    const expectedDigest = await this.digest.sha256(
      associatedData
    );

    if (expectedDigest !== encryptedValue.contextDigest) {
      throw new EncryptionContextMismatchError();
    }

    const operationId = this.ids.generate();

    try {
      const rewrapped = await this.crypto.rewrapDataKey(
        encryptedValue.wrappedDataKey,
        encryptedValue.keyId,
        destinationKeyId
      );

      const updatedEnvelope: EncryptedValue = {
        ...encryptedValue,
        keyId: rewrapped.keyId,
        wrappedDataKey: rewrapped.wrappedKey
      };

      await this.writeAudit({
        eventId: this.ids.generate(),
        operationId,
        operation: "KEY_REWRAPPED",
        tenantId: expectedContext.tenantId,
        resourceType: expectedContext.resourceType,
        resourceId: expectedContext.resourceId,
        fieldName: expectedContext.fieldName,
        keyId: rewrapped.keyId,
        occurredAt: this.clock.now(),
        outcome: "SUCCESS"
      });

      return updatedEnvelope;
    } catch {
      await this.writeFailureAudit(
        operationId,
        "ENCRYPTION_FAILED",
        expectedContext,
        "KEY_REWRAP_FAILED"
      );

      throw new EncryptionServiceError(
        "Data encryption key rewrapping failed.",
        "KEY_REWRAP_FAILED"
      );
    }
  }

  /* ----------------------------------------------------------
     CONTEXT AND ENVELOPE VALIDATION
  ---------------------------------------------------------- */

  private validateContext(
    context: EncryptionContext
  ): void {
    const requiredFields: Array<keyof EncryptionContext> = [
      "tenantId",
      "resourceType",
      "resourceId",
      "fieldName"
    ];

    for (const field of requiredFields) {
      if (
        typeof context[field] !== "string" ||
        context[field].trim().length === 0
      ) {
        throw new EncryptionServiceError(
          `Invalid encryption context field: ${field}.`,
          "INVALID_ENCRYPTION_CONTEXT"
        );
      }
    }
  }

  private validateEnvelope(
    envelope: EncryptedValue
  ): void {
    if (
      envelope.formatVersion !== 1 ||
      envelope.algorithm !== this.configuration.algorithm
    ) {
      throw new EncryptionServiceError(
        "Unsupported encrypted-value format or algorithm.",
        "UNSUPPORTED_ENCRYPTION_FORMAT"
      );
    }

    const requiredValues = [
      envelope.keyId,
      envelope.wrappedDataKey,
      envelope.nonce,
      envelope.ciphertext,
      envelope.authenticationTag,
      envelope.contextDigest,
      envelope.encryptedAt
    ];

    if (
      requiredValues.some(
        value =>
          typeof value !== "string" ||
          value.length === 0
      )
    ) {
      throw new EncryptionServiceError(
        "Encrypted-value envelope is incomplete.",
        "INVALID_ENCRYPTED_ENVELOPE"
      );
    }

    this.validateContext(envelope.context);
  }

  private contextsMatch(
    stored: EncryptionContext,
    expected: EncryptionContext
  ): boolean {
    return (
      stored.tenantId === expected.tenantId &&
      stored.resourceType === expected.resourceType &&
      stored.resourceId === expected.resourceId &&
      stored.fieldName === expected.fieldName
    );
  }

  private buildAssociatedData(
    context: EncryptionContext
  ): Uint8Array {
    return this.codec.canonicalize({
      purpose: "BEAST_PUBLIC_BENEFITS_FIELD_ENCRYPTION",
      formatVersion: 1,
      algorithm: this.configuration.algorithm,
      context
    });
  }

  /* ----------------------------------------------------------
     CONFIGURATION VALIDATION
  ---------------------------------------------------------- */

  private validateConfiguration(): void {
    if (
      !this.configuration.activeKeyEncryptionKeyId ||
      this.configuration.activeKeyEncryptionKeyId.trim() === ""
    ) {
      throw new EncryptionServiceError(
        "An active KMS key identifier is required.",
        "MISSING_ACTIVE_KEY_ID"
      );
    }

    if (
      this.configuration.algorithm !== "AES-256-GCM"
    ) {
      throw new EncryptionServiceError(
        "The configured encryption algorithm is unsupported.",
        "UNSUPPORTED_ENCRYPTION_ALGORITHM"
      );
    }

    if (
      !Number.isInteger(
        this.configuration.maximumPlaintextBytes
      ) ||
      this.configuration.maximumPlaintextBytes <= 0
    ) {
      throw new EncryptionServiceError(
        "Maximum plaintext size must be a positive integer.",
        "INVALID_ENCRYPTION_SIZE_LIMIT"
      );
    }
  }

  /* ----------------------------------------------------------
     AUDIT HELPERS
  ---------------------------------------------------------- */

  private async writeAudit(
    event: EncryptionAuditEvent
  ): Promise<void> {
    try {
      await this.audit.record(event);
    } catch {
      if (this.configuration.requireAudit) {
        throw new EncryptionServiceError(
          "Required encryption audit record could not be written.",
          "ENCRYPTION_AUDIT_FAILURE"
        );
      }
    }
  }

  private async writeFailureAudit(
    operationId: string,
    operation: "ENCRYPTION_FAILED" | "DECRYPTION_FAILED",
    context: EncryptionContext,
    reasonCode: string
  ): Promise<void> {
    try {
      await this.audit.record({
        eventId: this.ids.generate(),
        operationId,
        operation,
        tenantId: context.tenantId,
        resourceType: context.resourceType,
        resourceId: context.resourceId,
        fieldName: context.fieldName,
        occurredAt: this.clock.now(),
        outcome: "FAILURE",
        reasonCode
      });
    } catch {
      // Do not expose sensitive information in an audit error.
      // A production security policy must alert on audit failure.
    }
  }
}

/* ============================================================
   7. DISPLAY MASKING HELPER
============================================================ */

/**
 * Display masking is not encryption.
 *
 * Use only for controlled user-interface presentation.
 * It must never replace encryption or authorization checks.
 */
export function maskSensitiveValue(
  value: string,
  visibleCharacters = 4
): string {
  if (
    !Number.isInteger(visibleCharacters) ||
    visibleCharacters < 0
  ) {
    throw new EncryptionServiceError(
      "Visible character count is invalid.",
      "INVALID_MASK_CONFIGURATION"
    );
  }

  if (value.length <= visibleCharacters) {
    return "*".repeat(value.length);
  }

  return (
    "*".repeat(value.length - visibleCharacters) +
    value.slice(-visibleCharacters)
  );
}

/* ============================================================
   8. IMPLEMENTATION REQUIREMENTS
============================================================ */

/**
 * Production deployment requirements:
 *
 * 1. Implement CryptoProvider using a vetted AEAD library
 *    and a supported KMS/HSM.
 *
 * 2. Ensure nonce uniqueness for each encryption operation
 *    under the same key, according to the AEAD algorithm's
 *    requirements.
 *
 * 3. Restrict KMS permissions by service identity and purpose.
 *
 * 4. Keep encrypted envelopes separate from plaintext records.
 *
 * 5. Apply BenefitsAccessControl before decryptField is called.
 *
 * 6. Never expose decrypted values in dashboard metrics,
 *    application logs, analytics, or error messages.
 *
 * 7. Maintain key-version metadata and a tested recovery plan.
 *
 * 8. Test key rotation, failed authentication, context swapping,
 *    cross-tenant access attempts, and KMS outages.
 *
 * 9. Treat JavaScript memory clearing as best effort only.
 *
 * 10. Require independent security review before production use.
 */

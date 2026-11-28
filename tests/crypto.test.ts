import { createPublicKey, createVerify } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  buildRsaKeyPairInfo,
  createSignedState,
  decryptSecret,
  encryptSecret,
  generateRsaOidcKeyPair,
  randomToken,
  safeEqualString,
  sha256Base64Url,
  sha256Hex,
  signJwtRs256,
  verifyPkceS256,
  verifySignedState,
} from '../src/lib/crypto.js';
import { Logger, redactString, redactValue } from '../src/lib/logger.js';

const MASTER_KEY = '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const OTHER_KEY = 'fedcba9876543210fedcba9876543210fedcba9876543210fedcba9876543210';

describe('crypto helpers', () => {
  describe('encryptSecret / decryptSecret', () => {
    it('encrypts and decrypts secrets round-trip with fresh IVs', () => {
      const plaintext = 'c7sp_SuperSecretApiKeyValue1234567890_unicode_éàü';
      const enc1 = encryptSecret(plaintext, MASTER_KEY);
      const enc2 = encryptSecret(plaintext, MASTER_KEY);

      expect(enc1).toMatch(/^v1:[^:]+:[^:]+:[^:]+$/);
      expect(enc1).not.toBe(enc2);
      expect(enc1).not.toContain(plaintext);

      expect(decryptSecret(enc1, MASTER_KEY)).toBe(plaintext);
      expect(decryptSecret(enc2, MASTER_KEY)).toBe(plaintext);
    });

    it('enforces domain separation via context string', () => {
      const enc = encryptSecret('secret-payload', MASTER_KEY, 'calagobot:admin:v1');
      expect(decryptSecret(enc, MASTER_KEY, 'calagobot:admin:v1')).toBe('secret-payload');
      expect(() => decryptSecret(enc, MASTER_KEY, 'calagobot:user:v1')).toThrow();
    });

    it('rejects wrong master key', () => {
      const enc = encryptSecret('top-secret', MASTER_KEY);
      expect(() => decryptSecret(enc, OTHER_KEY)).toThrow();
    });

    it('rejects tampered authentication tag, IV, ciphertext, and malformed payloads', () => {
      const enc = encryptSecret('integrity-check-payload', MASTER_KEY);
      const parts = enc.split(':');
      expect(parts).toHaveLength(4);
      const [version, ivB64, tagB64, ctB64] = parts as [string, string, string, string];

      const flipFirstByte = (b64: string): string => {
        const buf = Buffer.from(b64, 'base64url');
        buf[0] = (buf[0] ?? 0) ^ 0xff;
        return buf.toString('base64url');
      };

      // Tampered tag
      expect(() =>
        decryptSecret([version, ivB64, flipFirstByte(tagB64), ctB64].join(':'), MASTER_KEY),
      ).toThrow();

      // Tampered ciphertext
      expect(() =>
        decryptSecret([version, ivB64, tagB64, flipFirstByte(ctB64)].join(':'), MASTER_KEY),
      ).toThrow();

      // Tampered IV
      expect(() =>
        decryptSecret([version, flipFirstByte(ivB64), tagB64, ctB64].join(':'), MASTER_KEY),
      ).toThrow();

      // Malformed prefix / segment count / lengths
      expect(() => decryptSecret('v2:a:b:c', MASTER_KEY)).toThrow('Malformed encrypted payload');
      expect(() => decryptSecret('v1:only-two', MASTER_KEY)).toThrow('Malformed encrypted payload');
      expect(() => decryptSecret('v1::tag:ct', MASTER_KEY)).toThrow('Incomplete encrypted payload');
      expect(() => decryptSecret('v1:AA:BB:CC', MASTER_KEY)).toThrow(
        'Invalid IV or authentication tag length',
      );
    });
  });

  describe('createSignedState / verifySignedState', () => {
    it('creates and verifies HMAC-SHA256 signed state tokens', () => {
      const { nonce, signed } = createSignedState(MASTER_KEY);
      expect(nonce.length).toBeGreaterThanOrEqual(24);
      expect(signed.startsWith(`${nonce}.`)).toBe(true);
      expect(verifySignedState(signed, MASTER_KEY)).toBe(nonce);
    });

    it('rejects tampered tokens, wrong secrets, wrong contexts, and malformed strings', () => {
      const { nonce, signed } = createSignedState(MASTER_KEY, 'ctx-a');

      expect(verifySignedState(signed, OTHER_KEY, 'ctx-a')).toBeNull();
      expect(verifySignedState(signed, MASTER_KEY, 'ctx-b')).toBeNull();
      expect(verifySignedState(`${nonce}.invalidSignature`, MASTER_KEY, 'ctx-a')).toBeNull();
      expect(verifySignedState(`x${signed}`, MASTER_KEY, 'ctx-a')).toBeNull();
      expect(verifySignedState('nodothere', MASTER_KEY, 'ctx-a')).toBeNull();
      expect(verifySignedState('.leadingdot', MASTER_KEY, 'ctx-a')).toBeNull();
      expect(verifySignedState('trailingdot.', MASTER_KEY, 'ctx-a')).toBeNull();
      expect(verifySignedState('', MASTER_KEY, 'ctx-a')).toBeNull();
    });
  });

  describe('verifyPkceS256', () => {
    it('validates RFC 7636 S256 code verifier and challenge pairs', () => {
      const verifier43 = 'a'.repeat(43);
      const challenge43 = sha256Base64Url(verifier43);
      expect(verifyPkceS256(verifier43, challenge43)).toBe(true);

      const verifier128 = 'Z'.repeat(128);
      const challenge128 = sha256Base64Url(verifier128);
      expect(verifyPkceS256(verifier128, challenge128)).toBe(true);

      const randomVerifier = randomToken(48);
      expect(verifyPkceS256(randomVerifier, sha256Base64Url(randomVerifier))).toBe(true);
      expect(verifyPkceS256(randomVerifier, sha256Base64Url('different-verifier-value'))).toBe(
        false,
      );
    });

    it('rejects verifiers outside RFC 7636 length bounds (43..128)', () => {
      const tooShort = 'a'.repeat(42);
      expect(verifyPkceS256(tooShort, sha256Base64Url(tooShort))).toBe(false);

      const tooLong = 'a'.repeat(129);
      expect(verifyPkceS256(tooLong, sha256Base64Url(tooLong))).toBe(false);
    });
  });

  describe('generateRsaOidcKeyPair / buildRsaKeyPairInfo / signJwtRs256', () => {
    it('generates RSA-2048 OIDC keypair and signs verifiable RS256 JWTs', () => {
      const keyPair = generateRsaOidcKeyPair();

      expect(keyPair.kid).toHaveLength(16);
      expect(keyPair.privateKeyPem).toContain('BEGIN PRIVATE KEY');
      expect(keyPair.publicKeyPem).toContain('BEGIN PUBLIC KEY');
      expect(keyPair.publicJwk.kty).toBe('RSA');
      expect(keyPair.publicJwk.alg).toBe('RS256');
      expect(keyPair.publicJwk.use).toBe('sig');
      expect(keyPair.publicJwk.kid).toBe(keyPair.kid);
      expect(typeof keyPair.publicJwk.n).toBe('string');
      expect(typeof keyPair.publicJwk.e).toBe('string');

      // Re-deriving public key info from privateKeyPem alone produces identical kid & JWK
      const rebuilt = buildRsaKeyPairInfo(keyPair.privateKeyPem);
      expect(rebuilt.kid).toBe(keyPair.kid);
      expect(rebuilt.publicJwk).toEqual(keyPair.publicJwk);

      const claims = {
        iss: 'https://bot.example.com',
        sub: '123456789012345678',
        aud: 'calagopus-client-1',
        exp: Math.floor(Date.now() / 1000) + 3600,
        iat: Math.floor(Date.now() / 1000),
        nonce: 'oidc-nonce-xyz',
      };

      const jwt = signJwtRs256(claims, keyPair.privateKeyPem, keyPair.kid);
      const segments = jwt.split('.');
      expect(segments).toHaveLength(3);
      const [encodedHeader, encodedPayload, encodedSignature] = segments as [
        string,
        string,
        string,
      ];

      const header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8')) as {
        alg: string;
        typ: string;
        kid: string;
      };
      expect(header).toEqual({ alg: 'RS256', typ: 'JWT', kid: keyPair.kid });

      const payload = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'));
      expect(payload).toEqual(claims);

      // Verify signature via node:crypto createVerify with PEM
      const signingInput = `${encodedHeader}.${encodedPayload}`;
      const sigBuffer = Buffer.from(encodedSignature, 'base64url');

      const verifierPem = createVerify('RSA-SHA256');
      verifierPem.update(signingInput);
      verifierPem.end();
      expect(verifierPem.verify(keyPair.publicKeyPem, sigBuffer)).toBe(true);

      // Verify signature via node:crypto createVerify with JWK
      const pubFromJwk = createPublicKey({
        key: { ...keyPair.publicJwk },
        format: 'jwk',
      });
      const verifierJwk = createVerify('RSA-SHA256');
      verifierJwk.update(signingInput);
      verifierJwk.end();
      expect(verifierJwk.verify(pubFromJwk, sigBuffer)).toBe(true);

      // Tampered payload must fail verification
      const tamperedPayload = Buffer.from(
        JSON.stringify({ ...claims, sub: 'attacker' }),
        'utf8',
      ).toString('base64url');
      const verifierTampered = createVerify('RSA-SHA256');
      verifierTampered.update(`${encodedHeader}.${tamperedPayload}`);
      verifierTampered.end();
      expect(verifierTampered.verify(keyPair.publicKeyPem, sigBuffer)).toBe(false);
    });
  });

  describe('utility functions', () => {
    it('supports safeEqualString, sha256Hex, and randomToken', () => {
      expect(safeEqualString('abc', 'abc')).toBe(true);
      expect(safeEqualString('abc', 'abd')).toBe(false);
      expect(safeEqualString('abc', 'abcd')).toBe(false);
      expect(sha256Hex('calagobot')).toMatch(/^[a-f0-9]{64}$/);
      expect(randomToken(16)).not.toBe(randomToken(16));
    });
  });
});

describe('logger redaction', () => {
  it('scrubs Calagopus API keys, Bearer tokens, and session cookies in redactString', () => {
    const raw =
      'Request failed: Authorization: Bearer eyJhbGciOiJSUzI1NiJ9.payload.sig ' +
      'key=c7sp_AbCdEf0123456789xyz Cookie: calagopus_session=sess_secret_value; theme=dark';
    const clean = redactString(raw);

    expect(clean).toContain('Bearer [REDACTED]');
    expect(clean).toContain('c7sp_[REDACTED]');
    expect(clean).toContain('calagopus_session=[REDACTED]');
    expect(clean).toContain('theme=dark');
    expect(clean).not.toContain('eyJhbGciOiJSUzI1NiJ9');
    expect(clean).not.toContain('AbCdEf0123456789xyz');
    expect(clean).not.toContain('sess_secret_value');
  });

  it('scrubs sensitive keys, nested structures, arrays, errors, and deep objects in redactValue', () => {
    const err = new Error('Auth failed with c7sp_SecretKey1234567890 and Bearer myTokenValue12345');
    const input = {
      authorization: 'Bearer should-be-hidden',
      api_key: 'c7sp_anotherSecretKey999',
      client_secret: 'super-secret',
      encrypted_api_key: 'v1:iv:tag:ct',
      safeField: 'hello c7sp_EmbeddedKey12345678',
      nested: {
        password: 'hunter2',
        items: ['Bearer nestedToken123456', { token: 'tok_123', ok: 42 }],
      },
      err,
    };

    const redacted = redactValue(input) as Record<string, unknown>;
    expect(redacted.authorization).toBe('[REDACTED]');
    expect(redacted.api_key).toBe('[REDACTED]');
    expect(redacted.client_secret).toBe('[REDACTED]');
    expect(redacted.encrypted_api_key).toBe('[REDACTED]');
    expect(redacted.safeField).toBe('hello c7sp_[REDACTED]');

    const nested = redacted.nested as { password: string; items: unknown[] };
    expect(nested.password).toBe('[REDACTED]');
    expect(nested.items[0]).toBe('Bearer [REDACTED]');
    expect(nested.items[1]).toEqual({ token: '[REDACTED]', ok: 42 });

    const redactedErr = redacted.err as { name: string; message: string; stack?: string };
    expect(redactedErr.name).toBe('Error');
    expect(redactedErr.message).toBe('Auth failed with c7sp_[REDACTED] and Bearer [REDACTED]');
    expect(redactedErr.stack).not.toContain('SecretKey1234567890');

    // Respects max depth guard
    let deep: Record<string, unknown> = { leaf: 'val' };
    for (let i = 0; i < 10; i += 1) {
      deep = { child: deep };
    }
    const serialized = JSON.stringify(redactValue(deep));
    expect(serialized).toContain('[MAX_DEPTH]');
  });

  it('emits structured redacted logs respecting minimum log level', () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});

    try {
      const log = new Logger({ level: 'info', scope: 'test', format: 'json' }).child('db');
      log.debug('ignored debug message');
      expect(logSpy).not.toHaveBeenCalled();

      log.info('Calling panel with c7sp_1234567890abcdef', {
        authorization: 'Bearer secretToken98765',
        guildId: '999',
      });
      expect(logSpy).toHaveBeenCalledTimes(1);
      const parsed = JSON.parse(String(logSpy.mock.calls[0]?.[0])) as {
        level: string;
        scope: string;
        msg: string;
        meta: Record<string, unknown>;
      };
      expect(parsed.level).toBe('info');
      expect(parsed.scope).toBe('test:db');
      expect(parsed.msg).toBe('Calling panel with c7sp_[REDACTED]');
      expect(parsed.meta).toEqual({ authorization: '[REDACTED]', guildId: '999' });

      const prettyLog = new Logger({ level: 'info', scope: 'calagobot', format: 'pretty' }).child('http');
      prettyLog.info('Listening', { port: 3001, token: 'c7sp_secret1234567890' });
      const prettyLine = String(logSpy.mock.calls[1]?.[0]);
      expect(prettyLine).toContain('INFO');
      expect(prettyLine).toContain('[http]');
      expect(prettyLine).toContain('port=3001');
      expect(prettyLine).toContain('[REDACTED]');
      expect(prettyLine).not.toContain('c7sp_secret');

      log.warn('warning event');
      log.error('error event');
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(errSpy).toHaveBeenCalledTimes(1);
    } finally {
      logSpy.mockRestore();
      warnSpy.mockRestore();
      errSpy.mockRestore();
    }
  });
});

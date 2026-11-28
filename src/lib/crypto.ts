import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  createPublicKey,
  createSign,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

const CIPHER_PREFIX = 'v1';
const IV_BYTES = 12;
const KEY_BYTES = 32;

function deriveKey(masterSecret: string, context: string): Buffer {
  const ikm = Buffer.from(masterSecret, 'utf8');
  const salt = createHash('sha256').update(`calagobot:salt:${context}`).digest();
  const derived = hkdfSync('sha256', ikm, salt, Buffer.from(context, 'utf8'), KEY_BYTES);
  return Buffer.from(derived);
}

/**
 * Encrypts sensitive strings (API keys, OIDC keys, admin secrets) with AES-256-GCM.
 */
export function encryptSecret(
  plaintext: string,
  masterSecret: string,
  context = 'calagobot:secret:v1',
): string {
  const key = deriveKey(masterSecret, context);
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [
    CIPHER_PREFIX,
    iv.toString('base64url'),
    tag.toString('base64url'),
    encrypted.toString('base64url'),
  ].join(':');
}

/**
 * Decrypts an AES-256-GCM payload produced by encryptSecret.
 */
export function decryptSecret(
  encoded: string,
  masterSecret: string,
  context = 'calagobot:secret:v1',
): string {
  const parts = encoded.split(':');
  if (parts.length !== 4 || parts[0] !== CIPHER_PREFIX) {
    throw new Error('Malformed encrypted payload');
  }
  const [, ivB64, tagB64, ctB64] = parts;
  if (!ivB64 || !tagB64 || !ctB64) {
    throw new Error('Incomplete encrypted payload');
  }
  const key = deriveKey(masterSecret, context);
  const iv = Buffer.from(ivB64, 'base64url');
  const tag = Buffer.from(tagB64, 'base64url');
  const ciphertext = Buffer.from(ctB64, 'base64url');
  if (iv.length !== IV_BYTES || tag.length !== 16) {
    throw new Error('Invalid IV or authentication tag length');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
  return decrypted.toString('utf8');
}

export function randomToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256Base64Url(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('base64url');
}

export function sha256Hex(input: string): string {
  return createHash('sha256').update(input, 'utf8').digest('hex');
}

export function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * Creates a compact HMAC-SHA256 signed state token: `<nonce>.<sig>`
 */
export function createSignedState(masterSecret: string, context = 'calagobot:state:v1'): {
  nonce: string;
  signed: string;
} {
  const nonce = randomToken(24);
  const key = deriveKey(masterSecret, context);
  const sig = createHmac('sha256', key).update(nonce).digest('base64url');
  return { nonce, signed: `${nonce}.${sig}` };
}

/**
 * Verifies a signed state token and returns the inner nonce, or null if invalid.
 */
export function verifySignedState(
  signed: string,
  masterSecret: string,
  context = 'calagobot:state:v1',
): string | null {
  const dot = signed.indexOf('.');
  if (dot <= 0 || dot === signed.length - 1) return null;
  const nonce = signed.slice(0, dot);
  const providedSig = signed.slice(dot + 1);
  const key = deriveKey(masterSecret, context);
  const expectedSig = createHmac('sha256', key).update(nonce).digest('base64url');
  return safeEqualString(providedSig, expectedSig) ? nonce : null;
}

/**
 * Verifies RFC 7636 PKCE S256 challenge.
 */
export function verifyPkceS256(codeVerifier: string, codeChallenge: string): boolean {
  if (codeVerifier.length < 43 || codeVerifier.length > 128) return false;
  const computed = sha256Base64Url(codeVerifier);
  return safeEqualString(computed, codeChallenge);
}

export interface RsaKeyPairJwk {
  kid: string;
  privateKeyPem: string;
  publicKeyPem: string;
  publicJwk: JsonWebKey & { kid: string; use: string; alg: string };
}

export function generateRsaOidcKeyPair(): RsaKeyPairJwk {
  const { privateKey, publicKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return buildRsaKeyPairInfo(privateKey, publicKey);
}

export function buildRsaKeyPairInfo(privateKeyPem: string, publicKeyPem?: string): RsaKeyPairJwk {
  const pubKeyObj = publicKeyPem
    ? createPublicKey(publicKeyPem)
    : createPublicKey(privateKeyPem);
  const exportedPem = publicKeyPem ?? (pubKeyObj.export({ type: 'spki', format: 'pem' }) as string);
  const jwk = pubKeyObj.export({ format: 'jwk' }) as JsonWebKey;
  const kid = sha256Base64Url(`${jwk.n ?? ''}.${jwk.e ?? ''}`).slice(0, 16);
  return {
    kid,
    privateKeyPem,
    publicKeyPem: exportedPem,
    publicJwk: {
      ...jwk,
      kid,
      use: 'sig',
      alg: 'RS256',
    },
  };
}

export function signJwtRs256(
  payload: Record<string, unknown>,
  privateKeyPem: string,
  kid: string,
): string {
  const header = { alg: 'RS256', typ: 'JWT', kid };
  const encodedHeader = Buffer.from(JSON.stringify(header), 'utf8').toString('base64url');
  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signingInput = `${encodedHeader}.${encodedPayload}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  signer.end();
  const signature = signer.sign(privateKeyPem).toString('base64url');
  return `${signingInput}.${signature}`;
}

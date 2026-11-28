export const CUSTOM_ID_PREFIX = 'cb:v1';
export const MAX_CUSTOM_ID_LENGTH = 100;

export interface DecodedCustomId {
  namespace: string;
  action: string;
  args: string[];
  raw: string;
}

/**
 * Encodes a versioned custom ID (`cb:v1:<namespace>:<action>[:<arg1>...]`) strictly <= 100 chars.
 */
export function encodeCustomId(
  namespace: string,
  action: string,
  ...args: Array<string | number | undefined | null>
): string {
  const cleanArgs = args
    .filter((v): v is string | number => v !== undefined && v !== null && String(v).length > 0)
    .map((v) => String(v).replace(/:/g, '_'));
  const parts = [CUSTOM_ID_PREFIX, namespace, action, ...cleanArgs];
  const encoded = parts.join(':');
  if (encoded.length > MAX_CUSTOM_ID_LENGTH) {
    throw new Error(
      `Custom ID exceeds Discord's ${MAX_CUSTOM_ID_LENGTH}-character limit (${encoded.length}): ${encoded}`,
    );
  }
  return encoded;
}

/**
 * Decodes a Calagobot custom ID produced by encodeCustomId.
 */
export function decodeCustomId(customId: string): DecodedCustomId | null {
  if (!customId.startsWith(`${CUSTOM_ID_PREFIX}:`)) {
    return null;
  }
  const rest = customId.slice(CUSTOM_ID_PREFIX.length + 1);
  const parts = rest.split(':');
  const namespace = parts[0];
  const action = parts[1];
  if (!namespace || !action) {
    return null;
  }
  return {
    namespace,
    action,
    args: parts.slice(2),
    raw: customId,
  };
}

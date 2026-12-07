import { jsonComplexityError } from './payload-limits.js';

export const REDACTED = '[REDACTED]';
const DEFAULT_KEYS = [
  'password',
  'currentpassword',
  'newpassword',
  'temporarypassword',
  'passwordhash',
  'confirmpassword',
  'passwd',
  'pwd',
  'secret',
  'clientsecret',
  'apikey',
  'apisecret',
  'xapikey',
  'xapisecret',
  'authorization',
  'proxyauthorization',
  'cookie',
  'setcookie',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'token',
  'privatekey',
  'secretkey',
  'awsaccesskeyid',
  'awssecretaccesskey',
  'awssessiontoken',
  'xcitypaysignature',
];
const canonical = (key: string) => key.toLowerCase().replace(/[^a-z0-9]/g, '');

/** Defense in depth before persistence; not a general PII classifier. Never mutates the input. */
export function redactSecrets<T>(input: T, extraKeys = ''): T {
  const issue = jsonComplexityError(input);
  if (issue) throw new RangeError(issue);
  const keys = new Set([
    ...DEFAULT_KEYS,
    ...extraKeys.split(',').map(canonical).filter(Boolean),
  ]);
  const sensitive = (key: string) => keys.has(canonical(key));
  let redactions = 0;
  const mask = () => {
    redactions++;
    return REDACTED;
  };

  function text(value: string): string {
    const trimmed = value.trimStart();
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try {
        const parsed: unknown = JSON.parse(value);
        if (jsonComplexityError(parsed)) return mask();
        const before = redactions;
        const safe = visit(parsed);
        return before === redactions ? value : JSON.stringify(safe);
      } catch {
        /* Non-JSON log text is still scanned for common credential formats. */
      }
    }
    let result = value.replace(
      /-----BEGIN (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----[\s\S]*?(?:-----END (?:RSA |EC |ENCRYPTED )?PRIVATE KEY-----|$)/g,
      mask,
    );
    result = result.replace(
      /(\b[a-z][a-z0-9+.-]{0,31}:\/\/)[^\s/@?#]+@/gi,
      (_, scheme: string) => `${scheme}${mask()}@`,
    );
    result = result.replace(
      /([?&#])([^=&\s#]+)=([^&#\s]*)/g,
      (whole: string, separator: string, key: string) => {
        let decoded: string;
        try {
          decoded = decodeURIComponent(key.replace(/\+/g, ' '));
        } catch {
          return whole;
        }
        return sensitive(decoded)
          ? `${separator}${key}=${encodeURIComponent(mask())}`
          : whole;
      },
    );
    result = result.replace(
      /(\b(?:cookie|set-cookie)\s*:\s*)[^\r\n]+/gi,
      (_, prefix: string) => `${prefix}${mask()}`,
    );
    result = result.replace(
      /\b(Bearer)\s+(?:\[REDACTED\]|[a-z0-9._~+/=-]+)/gi,
      (_, scheme: string) => `${scheme} ${mask()}`,
    );
    // Match only key prefixes here: consuming a non-sensitive outer value would hide
    // nested assignments such as `Error: password=...` from the scanner.
    const prefixes = /["']?\b([a-z][a-z0-9_-]{0,127})["']?\s*[:=]\s*/gi;
    const unquoted = /(?:(?:Bearer|Basic)\s+)?[^\s,;}&"']+/iy;
    const chunks: string[] = [];
    let copied = 0;
    for (const prefix of result.matchAll(prefixes)) {
      if (prefix.index < copied || !sensitive(prefix[1])) continue;
      if ('?&#'.includes(result[prefix.index - 1] ?? '\0')) continue;
      const valueStart = prefix.index + prefix[0].length;
      const quote = result[valueStart];
      let valueEnd = valueStart;
      if (quote === '"' || quote === "'") {
        valueEnd = result.length;
        for (let i = valueStart + 1; i < result.length; i++) {
          if (result[i] === '\\') {
            i++;
            continue;
          }
          if (result[i] === quote) {
            valueEnd = i + 1;
            break;
          }
        }
      } else if (
        result[valueStart] === '\\' &&
        ['"', "'"].includes(result[valueStart + 1])
      ) {
        // Malformed escaped quoting: hide the rest of the credential line.
        const newline = result.indexOf('\n', valueStart);
        valueEnd = newline < 0 ? result.length : newline;
      } else {
        unquoted.lastIndex = valueStart;
        if (unquoted.exec(result)) valueEnd = unquoted.lastIndex;
      }
      if (valueEnd === valueStart) continue;
      chunks.push(result.slice(copied, valueStart), mask());
      copied = valueEnd;
    }
    if (copied) result = chunks.join('') + result.slice(copied);
    return result;
  }

  function visit(value: unknown): unknown {
    if (typeof value === 'string') return text(value);
    if (Array.isArray(value)) return value.map(visit);
    if (typeof value !== 'object' || value === null || value instanceof Date)
      return value;
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        sensitive(key) && item !== null && item !== undefined
          ? mask()
          : visit(item),
      ]),
    );
  }
  return visit(input) as T;
}

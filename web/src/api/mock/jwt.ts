import type { User, UserRole } from '../../types';

const SECRET = 'toir-prof-mock-secret-2027';
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export interface TokenPayload {
  sub: string;
  role: UserRole;
  exp: number;
  iat: number;
  typ: 'access' | 'refresh';
}

function encodeBase64Url(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    out += B64[b0 >> 2];
    out += B64[((b0 & 3) << 4) | (b1 >> 4)];
    if (i + 1 < bytes.length) out += B64[((b1 & 15) << 2) | (b2 >> 6)];
    if (i + 2 < bytes.length) out += B64[b2 & 63];
  }
  return out;
}

function decodeBase64Url(value: string): Uint8Array {
  const lookup = new Int16Array(128).fill(-1);
  for (let i = 0; i < B64.length; i += 1) lookup[B64.charCodeAt(i)] = i;
  const bytes = new Uint8Array(Math.floor((value.length * 3) / 4));
  let buffer = 0;
  let bits = 0;
  let index = 0;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    const digit = code < 128 ? lookup[code] : -1;
    if (digit < 0) throw new Error('Некорректная base64url-строка');
    buffer = (buffer << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[index] = (buffer >> bits) & 0xff;
      index += 1;
    }
  }
  return bytes.slice(0, index);
}

function encodeJson(value: unknown): string {
  return encodeBase64Url(new TextEncoder().encode(JSON.stringify(value)));
}

function decodeJson<T>(value: string): T {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value))) as T;
}

function signPart(header: string, payload: string): string {
  const input = header + '.' + payload + '.' + SECRET;
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return encodeBase64Url(new TextEncoder().encode((hash >>> 0).toString(36)));
}

/** Подписывает mock-JWT (base64url JSON + контрольная подпись) */
export function signToken(user: User, ttlSec: number, typ: TokenPayload['typ']): string {
  const now = Math.floor(Date.now() / 1000);
  const header = encodeJson({ alg: 'HS256-mock', typ: 'JWT' });
  const payload: TokenPayload = {
    sub: user.id,
    role: user.role,
    iat: now,
    exp: now + ttlSec,
    typ,
  };
  const body = encodeJson(payload);
  return header + '.' + body + '.' + signPart(header, body);
}

/** Проверяет подпись и срок действия; при ошибке возвращает null */
export function verifyToken(token: string): TokenPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, signature] = parts;
    if (!header || !body || !signature) return null;
    if (signPart(header, body) !== signature) return null;
    const payload = decodeJson<TokenPayload>(body);
    if (!payload || typeof payload.sub !== 'string') return null;
    if (typeof payload.exp !== 'number' || payload.exp * 1000 <= Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

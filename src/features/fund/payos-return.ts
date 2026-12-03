/**
 * payOS sends the payer's browser to the Gateway page `PAYOS_RETURN_PATH/<token>`, where the token
 * is the unpadded base64url (UTF-8) of a Wolfari web page on the Gateway's WEB_ORIGIN. The Gateway
 * then redirects there with `?provider=PAYOS&status=…&orderCode=…`. That query is never proof of
 * payment: the page reads the payment attempt and the Fund again. Mirrors the Backend's
 * `packages/common/src/payos-return.ts`.
 */
export const PAYOS_RETURN_PATH = '/api/v1/payments/payos/return/';
const MAX_CLIENT_LINK = 300;

/** A same-origin web page (http/https, exact href, no query, fragment or credentials). */
function isPayosWebLink(value: string, origin: string) {
  if (!value || value.length > MAX_CLIENT_LINK) return false;
  // eslint-disable-next-line no-control-regex
  if (/[\u0000- \u007f"'<>\\`]/u.test(value)) return false;
  try {
    const url = new URL(value);
    return (
      (url.protocol === 'https:' || url.protocol === 'http:') &&
      url.origin === origin &&
      !url.username &&
      !url.password &&
      !url.search &&
      !url.hash &&
      url.href === value
    );
  } catch {
    return false;
  }
}

const toBase64Url = (text: string) => {
  let binary = '';
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/**
 * The Gateway return page that leads back to `pathname` on this origin, or undefined when the page
 * cannot be encoded (then payOS is not offered).
 */
export function payosReturnUrl(pathname: string, origin = window.location.origin) {
  try {
    const page = new URL(pathname, origin).href;
    return isPayosWebLink(page, origin)
      ? origin + PAYOS_RETURN_PATH + toBase64Url(page)
      : undefined;
  } catch {
    return undefined;
  }
}

/** Statuses the Gateway return page forwards; anything else is read as UNKNOWN. */
const STATUSES = [
  'PAID',
  'PENDING',
  'PROCESSING',
  'CANCELLED',
  'EXPIRED',
  'FAILED',
  'UNDERPAID',
  'UNKNOWN',
] as const;
export type PayosReturnStatus = (typeof STATUSES)[number];

/** Query keys the return page appends; removed from the address bar once read. */
export const PAYOS_RETURN_KEYS = ['provider', 'status', 'orderCode'] as const;

/** The hint that the payer just came back from payOS. It never settles a contribution. */
export function readPayosReturn(search: URLSearchParams): PayosReturnStatus | null {
  if (search.get('provider') !== 'PAYOS') return null;
  const status = search.get('status') ?? '';
  return (STATUSES as readonly string[]).includes(status)
    ? (status as PayosReturnStatus)
    : 'UNKNOWN';
}

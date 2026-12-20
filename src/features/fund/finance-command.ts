import { ApiError, apiRequest, newIdempotencyKey } from '@/lib/api/client';

interface Operation {
  operation_id: string;
  state: 'PROCESSING' | 'PENDING_RECOVERY' | 'SUCCEEDED' | 'FAILED' | 'NEEDS_REVIEW';
  error_code?: string | null;
}

const isOperation = (value: unknown): value is Operation =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as Operation).operation_id === 'string' &&
  typeof (value as Operation).state === 'string';

const unsettled = (state: Operation['state']) =>
  state === 'PROCESSING' || state === 'PENDING_RECOVERY';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const enc = encodeURIComponent;

export interface CommandOptions {
  /** The command has no snapshot to read back (a reconciliation request): success ends it. */
  operationIsResult?: boolean;
  /** A form can outlive a failed HTTP response. Reuse the same key for that intent. */
  idempotencyKey?: string;
}

/**
 * Sends a Finance command with one Idempotency-Key. A 202 carrying an operation means the outcome
 * is not known yet: poll the operation, and once it succeeded send the very same request again to
 * get the result. A 202 carrying a record (a payment attempt, a reminder receipt) is the result.
 * A new key is never minted for the same intent.
 */
export async function command<T>(
  method: 'POST' | 'PATCH' | 'DELETE',
  path: string,
  body: unknown,
  options: CommandOptions = {},
) {
  const idempotencyKey = options.idempotencyKey ?? newIdempotencyKey();
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await apiRequest<unknown>(path, { method, body, idempotencyKey });
    if (result.status !== 202 || !isOperation(result.data)) return result.data as T;
    let operation = result.data;
    if (options.idempotencyKey && operation.operation_id !== options.idempotencyKey) break;
    for (let poll = 0; poll < 20 && unsettled(operation.state); poll++) {
      await wait(Math.min(500 * 2 ** poll, 4000));
      // A failed status read is never proof that an accepted write failed.
      const next = await apiRequest<Operation>('/operations/' + enc(operation.operation_id)).then(
        (response) => response.data,
        () => null,
      );
      if (!isOperation(next) || next.operation_id !== operation.operation_id)
        throw new ApiError({ status: 503, code: 'OPERATION_PENDING', retryable: true });
      operation = next;
    }
    if (operation.state === 'FAILED' || operation.state === 'NEEDS_REVIEW')
      throw new ApiError({
        status: 409,
        code:
          operation.state === 'NEEDS_REVIEW'
            ? 'NEEDS_REVIEW'
            : (operation.error_code ?? 'STATE_CONFLICT'),
        correlationId: result.correlationId,
      });
    if (operation.state !== 'SUCCEEDED') break;
    if (options.operationIsResult) return undefined as T;
  }
  throw new ApiError({ status: 503, code: 'OPERATION_PENDING', retryable: true });
}

/** A partial list must never be used as a complete financial total. */
export async function pages<T>(
  path: string,
  signal?: AbortSignal,
  snapshotVersion?: (item: T) => number,
) {
  const items: T[] = [];
  const seen = new Set<string>();
  const ids = new Set<string>();
  const incomplete = () => new ApiError({ status: 502, code: 'INCOMPLETE_FINANCE_LIST' });
  let cursor: string | null = null;
  let version: number | undefined;
  do {
    const { data }: { data: { items: T[]; next_cursor: string | null } } = await apiRequest(path, {
      query: { limit: 100, cursor },
      signal,
    });
    if (
      !Array.isArray(data?.items) ||
      (data.next_cursor !== null &&
        (typeof data.next_cursor !== 'string' || !data.next_cursor.trim()))
    )
      throw incomplete();
    for (const row of data.items) {
      // Expense and contribution queries stamp each row with the Fund revision at read time.
      // A concurrent edit between pages may change a total without repeating a single ID.
      if (snapshotVersion) {
        if (!row) throw incomplete();
        const revision = snapshotVersion(row);
        if (
          !Number.isSafeInteger(revision) ||
          revision < 0 ||
          (version !== undefined && revision !== version)
        )
          throw incomplete();
        version = revision;
      }
      if (row && typeof row === 'object' && 'id' in row && typeof row.id === 'string') {
        if (ids.has(row.id)) throw incomplete();
        ids.add(row.id);
      }
    }
    items.push(...data.items);
    cursor = data.next_cursor;
    if (cursor) {
      if (seen.has(cursor) || seen.size >= 100 || !data.items.length) throw incomplete();
      seen.add(cursor);
    }
  } while (cursor);
  return items;
}

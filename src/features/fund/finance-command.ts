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
  const idempotencyKey = newIdempotencyKey();
  for (let attempt = 0; attempt < 3; attempt++) {
    const result = await apiRequest<unknown>(path, { method, body, idempotencyKey });
    if (result.status !== 202 || !isOperation(result.data)) return result.data as T;
    let operation = result.data;
    for (let poll = 0; poll < 20 && unsettled(operation.state); poll++) {
      await wait(Math.min(500 * 2 ** poll, 4000));
      operation = (await apiRequest<Operation>(`/operations/${enc(operation.operation_id)}`)).data;
    }
    if (operation.state === 'FAILED' || operation.state === 'NEEDS_REVIEW')
      throw new ApiError({
        status: 409,
        code:
          operation.error_code ??
          (operation.state === 'FAILED' ? 'STATE_CONFLICT' : 'NEEDS_REVIEW'),
        correlationId: result.correlationId,
      });
    if (operation.state !== 'SUCCEEDED') break;
    if (options.operationIsResult) return undefined as T;
  }
  throw new ApiError({ status: 503, code: 'OPERATION_PENDING', retryable: true });
}

/** Every page of a cursor list, capped so a runaway list cannot hang the page. */
export async function pages<T>(path: string, signal?: AbortSignal) {
  const items: T[] = [];
  let cursor: string | null = null;
  do {
    const { data }: { data: { items: T[]; next_cursor: string | null } } = await apiRequest(path, {
      query: { limit: 100, cursor },
      signal,
    });
    items.push(...data.items);
    cursor = data.next_cursor;
  } while (cursor && items.length < 1000);
  return items;
}

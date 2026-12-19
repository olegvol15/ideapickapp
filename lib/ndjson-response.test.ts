import { describe, expect, it, vi } from 'vitest';
import { AppError } from '@/lib/errors/app-error';

vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn() } }));

const { ndjsonResponse } = await import('./ndjson-response');

async function readEvents(res: Response): Promise<unknown[]> {
  const text = await res.text();
  return text
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

describe('ndjsonResponse', () => {
  it('streams emitted events as NDJSON', async () => {
    const res = ndjsonResponse(async (emit) => {
      emit({ type: 'sources', data: [] });
      emit({ type: 'done', data: { ok: true } });
    });

    expect(res.headers.get('content-type')).toBe('application/x-ndjson');
    expect(await readEvents(res)).toEqual([
      { type: 'sources', data: [] },
      { type: 'done', data: { ok: true } },
    ]);
  });

  it('ends with a terminal error event carrying the AppError status', async () => {
    const res = ndjsonResponse(async (emit) => {
      emit({ type: 'sources', data: [] });
      throw AppError.rateLimit(5000);
    });

    const events = await readEvents(res);
    expect(events.at(-1)).toEqual({
      type: 'error',
      message: 'Rate limit exceeded. Try again later.',
      status: 429,
    });
  });

  it('hides unexpected errors behind a generic 500 event', async () => {
    const res = ndjsonResponse(async () => {
      throw new Error('database password is hunter2');
    });

    expect(await readEvents(res)).toEqual([
      { type: 'error', message: 'Something went wrong', status: 500 },
    ]);
  });
});

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

const MAX_WAIT_S = 30;

/** Fetch that waits out short rate limits and retries server errors on repeatable requests. */
export const send = (url: string, init: RequestInit = {}, wait = sleep): Promise<Response> =>
  retrying(() => fetch(url, init), init.method, wait);

export async function retrying<T extends { status: number; headers?: Headers }>(
  run: () => Promise<T>,
  method = 'GET',
  wait = sleep,
): Promise<T> {
  const repeatable = method !== 'POST';
  for (let attempt = 0; ; attempt++) {
    const res = await run();
    if (res.status < 400 || attempt >= 4) return res;
    if (res.status === 429) {
      const s = Number(res.headers?.get('Retry-After')) || 2 ** attempt;
      if (s > MAX_WAIT_S) return res;
      await wait(s * 1000);
    } else if (res.status >= 500 && repeatable && attempt < 2) {
      await wait(500 * 2 ** attempt);
    } else return res;
  }
}

/** Run jobs a few at a time, keeping results in order. */
export async function pool<T>(jobs: (() => Promise<T>)[], size = 4): Promise<T[]> {
  const out: T[] = new Array(jobs.length);
  let next = 0;
  const worker = async () => {
    while (next < jobs.length) {
      const i = next++;
      out[i] = await jobs[i]!();
    }
  };
  await Promise.all(Array.from({ length: Math.min(size, jobs.length) }, worker));
  return out;
}

export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

// Paging helpers for routes that aggregate rows themselves.
//
// PostgREST answers an unbounded select with at most 1000 rows and no error,
// so a route that counts or sums what it gets back silently stops counting at
// 1000 — and the busiest project, whose numbers matter most, is the one
// furthest out. Anything that totals rows rather than asking the database for
// a count must page.

export const PAGE_SIZE = 1000;

/**
 * Run a select in pages until it runs out. `buildQuery` must return a fresh
 * PostgREST builder each call — a builder can only be awaited once.
 * Any ordering belongs in `buildQuery`, so it applies before the paging.
 */
export async function fetchAll(buildQuery) {
  const rows = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await buildQuery().range(from, from + PAGE_SIZE - 1);
    if (error || !data) break;
    rows.push(...data);
    if (data.length < PAGE_SIZE) break;
  }
  return rows;
}

// chat_messages has no project_id, so a project's messages can only be found
// through its chats. Thousands of ids in one .in() would put them all in the
// query string, past the URL length PostgREST accepts, so send them in batches.
export const IN_BATCH = 200;

export function batched(arr, size = IN_BATCH) {
  const out = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

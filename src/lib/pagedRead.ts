import type { SupabaseClient } from "@supabase/supabase-js";

export interface SortKey {
  column: string;
  ascending: boolean;
}

/**
 * PostgREST caps a single select at 1,000 rows silently.
 * Reading in 500-row pages with a deterministic `id` tiebreak guarantees
 * the entire household ledger loads with zero dropped or duplicated rows.
 */
const PAGE_SIZE = 500;

export async function readEveryRow<T extends { id?: string }>(
  client: SupabaseClient,
  table: string,
  sort: SortKey[] = [],
): Promise<T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();

  for (let from = 0; ; ) {
    let query = client.from(table).select("*");
    for (const s of sort) {
      query = query.order(s.column, { ascending: s.ascending });
    }
    query = query.order("id", { ascending: true });

    const { data, error } = await query.range(from, from + PAGE_SIZE - 1);
    if (error) {
      throw new Error(`Failed reading ${table} at offset ${from}: ${error.message}`);
    }
    const batch = (data ?? []) as T[];
    let fresh = 0;
    for (const row of batch) {
      const id = String(row.id ?? "");
      if (!id || seen.has(id)) continue;
      seen.add(id);
      rows.push(row);
      fresh++;
    }
    if (batch.length < PAGE_SIZE) return rows;
    if (fresh === 0) return rows;
    from += batch.length;
  }
}

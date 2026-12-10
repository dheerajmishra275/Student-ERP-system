/**
 * Minimal server-side Supabase PostgREST client using native fetch.
 */

export class SupabaseError extends Error {
  code?: string;
  statusCode?: number;

  constructor(message: string, code?: string, statusCode?: number) {
    super(message);
    this.name = "SupabaseError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export class SupabaseUniqueError extends SupabaseError {
  constructor(message: string, code?: string, statusCode?: number) {
    super(message, code, statusCode);
    this.name = "SupabaseUniqueError";
  }
}

export class SupabaseTableMissingError extends SupabaseError {
  constructor(message: string, code?: string, statusCode?: number) {
    super(message, code, statusCode);
    this.name = "SupabaseTableMissingError";
  }
}

function getSupabaseConfig(): { baseUrl: string; headers: Record<string, string> } {
  let rawUrl = (process.env.SUPABASE_URL || "").trim().replace(/\/+$/, "");
  if (rawUrl.endsWith("/rest/v1")) {
    rawUrl = rawUrl.slice(0, -"/rest/v1".length);
  }
  const apiKey = (
    process.env.SUPABASE_KEY ||
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    ""
  ).trim();

  if (!rawUrl || !apiKey) {
    throw new SupabaseError(
      "Missing SUPABASE_URL or SUPABASE_KEY in environment variables."
    );
  }

  const headers: Record<string, string> = {
    apikey: apiKey,
    "Content-Type": "application/json",
  };
  if (apiKey.startsWith("eyJ")) {
    headers.Authorization = `Bearer ${apiKey}`;
  }

  return { baseUrl: `${rawUrl}/rest/v1`, headers };
}

async function parseAndThrowIfError(res: Response): Promise<void> {
  if (res.ok) return;
  let payload: { code?: string; message?: string } = {};
  const text = await res.text();
  try {
    payload = JSON.parse(text) as { code?: string; message?: string };
  } catch {
    // Plain text error body
  }
  const code = payload.code;
  const message = payload.message || text || `HTTP ${res.status}`;

  if (res.status === 409 || code === "23505") {
    throw new SupabaseUniqueError(message, code, res.status);
  }
  if (res.status === 404 || code === "PGRST205" || code === "42P01") {
    throw new SupabaseTableMissingError(message, code, res.status);
  }
  throw new SupabaseError(message, code, res.status);
}

export function safeIlikeTerm(raw: string): string {
  const cleaned = (raw || "").replace(/[*,()]/g, " ").trim();
  return `*${cleaned}*`;
}

export type FilterPair = [string, string];

function buildParams(
  entries: FilterPair[],
  extra?: Record<string, string | undefined>
): URLSearchParams {
  const params = new URLSearchParams();
  for (const [k, v] of entries) {
    params.append(k, v);
  }
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v !== undefined) params.append(k, v);
    }
  }
  return params;
}

export async function sbSelect<T = Record<string, unknown>>(
  table: string,
  options: {
    select?: string;
    filters?: FilterPair[];
    order?: string;
    limit?: number;
  } = {}
): Promise<T[]> {
  const { baseUrl, headers } = getSupabaseConfig();
  const params = buildParams(options.filters || [], {
    select: options.select || "*",
    order: options.order,
    limit: options.limit !== undefined ? String(options.limit) : undefined,
  });

  const res = await fetch(`${baseUrl}/${table}?${params.toString()}`, {
    method: "GET",
    headers,
    cache: "no-store",
  });
  await parseAndThrowIfError(res);
  return (await res.json()) as T[];
}

export async function sbCount(
  table: string,
  filters: FilterPair[] = []
): Promise<number> {
  const { baseUrl, headers } = getSupabaseConfig();
  const params = buildParams(filters, { select: "id" });

  const res = await fetch(`${baseUrl}/${table}?${params.toString()}`, {
    method: "HEAD",
    headers: { ...headers, Prefer: "count=exact" },
    cache: "no-store",
  });
  await parseAndThrowIfError(res);
  const contentRange = res.headers.get("Content-Range") || "*/0";
  const total = Number(contentRange.split("/").pop() || "0");
  return Number.isFinite(total) ? total : 0;
}

export async function sbInsert<T = Record<string, unknown>>(
  table: string,
  payload: Record<string, unknown> | Record<string, unknown>[]
): Promise<T[]> {
  const { baseUrl, headers } = getSupabaseConfig();
  const res = await fetch(`${baseUrl}/${table}`, {
    method: "POST",
    headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  await parseAndThrowIfError(res);
  return (await res.json()) as T[];
}

export async function sbUpsert<T = Record<string, unknown>>(
  table: string,
  payload: Record<string, unknown> | Record<string, unknown>[],
  onConflict: string
): Promise<T[]> {
  const { baseUrl, headers } = getSupabaseConfig();
  const params = new URLSearchParams({ on_conflict: onConflict });
  const res = await fetch(`${baseUrl}/${table}?${params.toString()}`, {
    method: "POST",
    headers: {
      ...headers,
      Prefer: "resolution=merge-duplicates,return=representation",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  await parseAndThrowIfError(res);
  return (await res.json()) as T[];
}

export async function sbUpdate<T = Record<string, unknown>>(
  table: string,
  filters: FilterPair[],
  payload: Record<string, unknown>
): Promise<T[]> {
  const { baseUrl, headers } = getSupabaseConfig();
  const params = buildParams(filters);
  const res = await fetch(`${baseUrl}/${table}?${params.toString()}`, {
    method: "PATCH",
    headers: { ...headers, Prefer: "return=representation" },
    body: JSON.stringify(payload),
    cache: "no-store",
  });
  await parseAndThrowIfError(res);
  return (await res.json()) as T[];
}

export async function sbDelete(
  table: string,
  filters: FilterPair[]
): Promise<void> {
  const { baseUrl, headers } = getSupabaseConfig();
  const params = buildParams(filters);
  const res = await fetch(`${baseUrl}/${table}?${params.toString()}`, {
    method: "DELETE",
    headers,
    cache: "no-store",
  });
  await parseAndThrowIfError(res);
}

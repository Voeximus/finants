import { getSupabaseClient } from "./supabaseClient";
import type { BankConnection, Owner } from "./types";

const LINK_TOKEN_KEY = "finants-plaid-link-token";
const LINK_CONN_KEY = "finants-plaid-link-conn";
const LINK_OWNER_KEY = "finants-plaid-link-owner";

const LOGIN_ERROR_RE =
  /ITEM_LOGIN_REQUIRED|INVALID_CREDENTIALS|INVALID_MFA|INSUFFICIENT_CREDENTIALS|ITEM_LOCKED|USER_SETUP_REQUIRED|ACCESS_NOT_GRANTED/i;

export function connectionNeedsRepair(c: BankConnection): boolean {
  return c.status === "needs_reauth" || (c.status === "error" && LOGIN_ERROR_RE.test(c.lastError ?? ""));
}

export function isPlaidOAuthReturn(): boolean {
  return typeof window !== "undefined" && window.location.search.includes("oauth_state_id=");
}

export function getStoredPlaidSession(): {
  token: string | null;
  connectionId: string | null;
  owner: Owner;
} {
  if (typeof window === "undefined") {
    return { token: null, connectionId: null, owner: "Joint" };
  }
  const ownerRaw = window.localStorage.getItem(LINK_OWNER_KEY);
  const owner: Owner = ownerRaw === "Gino" || ownerRaw === "Xinyan" ? ownerRaw : "Joint";
  return {
    token: window.localStorage.getItem(LINK_TOKEN_KEY),
    connectionId: window.localStorage.getItem(LINK_CONN_KEY),
    owner,
  };
}

export function clearStoredPlaidSession(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(LINK_TOKEN_KEY);
  window.localStorage.removeItem(LINK_CONN_KEY);
  window.localStorage.removeItem(LINK_OWNER_KEY);
}

/**
 * Calls the existing Supabase `plaid` Edge Function to mint a Plaid Link token.
 * Passing `connectionId` opens Link in UPDATE mode to repair an existing bank
 * login in place without duplicating accounts.
 */
export async function createPlaidLinkToken(params: {
  owner: Owner;
  connectionId?: string;
}): Promise<{ token?: string; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { error: "Not connected to live Supabase vault." };

  const body: Record<string, unknown> = {
    action: "link_token",
    owner: params.owner,
  };
  if (params.connectionId) {
    body.connection_id = params.connectionId;
  }

  const { data, error } = await client.functions.invoke("plaid", { body });
  if (error || !data?.link_token) {
    return { error: error?.message || data?.error || "Could not create Plaid Link token." };
  }

  if (typeof window !== "undefined") {
    window.localStorage.setItem(LINK_TOKEN_KEY, data.link_token);
    window.localStorage.setItem(LINK_OWNER_KEY, params.owner);
    if (params.connectionId) {
      window.localStorage.setItem(LINK_CONN_KEY, params.connectionId);
    } else {
      window.localStorage.removeItem(LINK_CONN_KEY);
    }
  }

  return { token: data.link_token as string };
}

export async function exchangePlaidPublicToken(params: {
  publicToken: string;
  owner: Owner;
  institution?: string;
}): Promise<{ ok: boolean; error?: string; accountsCount?: number }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Not connected to live Supabase vault." };

  const { data, error } = await client.functions.invoke("plaid", {
    body: {
      action: "exchange",
      public_token: params.publicToken,
      owner: params.owner,
      institution: params.institution ?? "Bank",
    },
  });
  clearStoredPlaidSession();

  if (error) return { ok: false, error: error.message };
  return {
    ok: true,
    accountsCount: Array.isArray(data?.accounts) ? data.accounts.length : undefined,
  };
}

export async function completePlaidRepair(connectionId: string): Promise<{ ok: boolean; error?: string }> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Not connected to live Supabase vault." };

  const { error } = await client.functions.invoke("plaid", {
    body: { action: "repaired", connection_id: connectionId },
  });
  clearStoredPlaidSession();

  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

export async function syncPlaidBanks(force = false): Promise<{
  ok: boolean;
  error?: string;
  summary?: string;
}> {
  const client = getSupabaseClient();
  if (!client) return { ok: false, error: "Not connected to live Supabase vault." };

  const { data, error } = await client.functions.invoke("plaid", {
    body: { action: "sync", force },
  });
  if (error) return { ok: false, error: error.message };

  const added = Number(data?.added ?? 0);
  const updated = Number(data?.modified ?? 0);
  const summary =
    added || updated
      ? `Synced ${added} new & ${updated} updated transactions`
      : "All connected banks are up to date";
  return { ok: true, summary };
}

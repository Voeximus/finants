import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export const DEFAULT_SUPABASE_URL = "https://ganzefaciiyibselizqi.supabase.co";
const CONFIG_STORAGE_KEY = "finants-supabase-config-v1";

export interface SupabaseConfig {
  url: string;
  publishableKey: string;
  source: "env" | "browser" | "none";
}

export function getSupabaseConfig(): SupabaseConfig {
  const envUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const envKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY?.trim();

  if (envUrl && envKey) {
    return { url: envUrl, publishableKey: envKey, source: "env" };
  }

  if (typeof window !== "undefined") {
    try {
      const raw = window.localStorage.getItem(CONFIG_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { url?: string; publishableKey?: string };
        if (parsed.url?.trim() && parsed.publishableKey?.trim()) {
          return {
            url: parsed.url.trim(),
            publishableKey: parsed.publishableKey.trim(),
            source: "browser",
          };
        }
      }
    } catch {
      // ignore corrupted local storage
    }
  }

  return {
    url: envUrl || DEFAULT_SUPABASE_URL,
    publishableKey: "",
    source: "none",
  };
}

export function saveBrowserSupabaseConfig(url: string, publishableKey: string): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    CONFIG_STORAGE_KEY,
    JSON.stringify({ url: url.trim(), publishableKey: publishableKey.trim() }),
  );
  cachedClient = null;
  cachedSig = "";
}

export function clearBrowserSupabaseConfig(): void {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(CONFIG_STORAGE_KEY);
  cachedClient = null;
  cachedSig = "";
}

let cachedClient: SupabaseClient | null = null;
let cachedSig = "";

export function getSupabaseClient(): SupabaseClient | null {
  const cfg = getSupabaseConfig();
  if (!cfg.url || !cfg.publishableKey) return null;
  const sig = `${cfg.url}::${cfg.publishableKey}`;
  if (cachedClient && cachedSig === sig) return cachedClient;
  cachedClient = createClient(cfg.url, cfg.publishableKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
    },
  });
  cachedSig = sig;
  return cachedClient;
}

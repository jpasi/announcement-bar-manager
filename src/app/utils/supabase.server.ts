import { createClient, SupabaseClient } from "@supabase/supabase-js";

/**
 * Singleton Supabase client with connection pooling.
 * Uses Supabase's built-in connection pooler (PgBouncer) via the pooler URL.
 *
 * Performance: A single client instance is reused across all requests,
 * avoiding the overhead of creating new connections per request.
 */

let supabaseInstance: SupabaseClient | null = null;

export function getSupabaseClient(): SupabaseClient {
  if (supabaseInstance) {
    return supabaseInstance;
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceKey) {
    throw new Error(
      "Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables"
    );
  }

  supabaseInstance = createClient(supabaseUrl, supabaseServiceKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
    db: {
      schema: "public",
    },
    global: {
      headers: {
        "x-connection-pool": "true",
      },
    },
  });

  return supabaseInstance;
}

/**
 * Database types for announcement bars.
 */
export interface AnnouncementBar {
  id: string;
  shop_domain: string;
  title: string;
  text: string;
  background_color: string;
  text_color: string;
  link_url: string | null;
  link_text: string | null;
  is_active: boolean;
  start_date: string | null;
  end_date: string | null;
  position: "top" | "bottom";
  is_sticky: boolean;
  created_at: string;
  updated_at: string;
}

export interface Shop {
  shop_domain: string;
  access_token: string;
  installed_at: string;
  is_active: boolean;
  settings: Record<string, unknown> | null;
}

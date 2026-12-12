import "server-only";
import { createClient } from "@supabase/supabase-js";
import { env } from "@/lib/env";

/** Cliente com service_role para storage e Auth admin. Só em ações de servidor já autorizadas. */
export function clienteServico() {
  return createClient(env.supabaseUrl(), env.supabaseServiceRoleKey(), { auth: { persistSession: false } });
}

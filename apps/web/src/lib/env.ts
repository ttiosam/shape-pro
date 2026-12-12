function obrigatoria(nome: string, valor: string | undefined): string {
  if (!valor) throw new Error(`Variável de ambiente ausente: ${nome}`);
  return valor;
}

export const env = {
  supabaseUrl: () => obrigatoria("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL),
  supabaseAnonKey: () =>
    obrigatoria("NEXT_PUBLIC_SUPABASE_ANON_KEY", process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY),
  /** Só no servidor: usada pelo despachante de push. */
  supabaseServiceRoleKey: () => obrigatoria("SUPABASE_SERVICE_ROLE_KEY", process.env.SUPABASE_SERVICE_ROLE_KEY),
  vapidPublica: () => process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "",
  vapidPrivada: () => obrigatoria("VAPID_PRIVATE_KEY", process.env.VAPID_PRIVATE_KEY),
  vapidContato: () => process.env.VAPID_SUBJECT ?? "mailto:contato@exemplo.com.br",
  cronSecret: () => obrigatoria("CRON_SECRET", process.env.CRON_SECRET),
};

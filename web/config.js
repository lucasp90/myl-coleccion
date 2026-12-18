// Configuración pública de la web. La anon key de Supabase es pública por diseño:
// la seguridad la dan las políticas RLS de supabase/migrations/20261218150000_collection.sql.
export const config = {
  title: 'Mi colección de Mitos y Leyendas',
  supabaseUrl: 'https://ntrpfwzqqmktkpkjvowc.supabase.co',
  supabaseAnonKey: 'sb_publishable_I5WzjCnEUDioUnaQ8tPG_g_xM10y1GF',
  // Dueño a mostrar (auth.users.id). Vacío = todas las filas visibles.
  ownerId: '13015e54-3c1d-4b6b-bfe5-4cdc1e069dae',
};

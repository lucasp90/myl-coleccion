// Configuración pública de la web. La anon key de Supabase es pública por diseño:
// la seguridad la dan las políticas RLS de supabase/schema.sql.
export const config = {
  title: 'Mi colección de Mitos y Leyendas',
  supabaseUrl: '',
  supabaseAnonKey: '',
  // Dueño a mostrar (auth.users.id). Vacío = todas las filas visibles.
  ownerId: '',
};

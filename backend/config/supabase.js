const { createClient } = require('@supabase/supabase-js');

let supabaseUrl = (process.env.SUPABASE_URL || '').trim();
if (supabaseUrl.startsWith('"') && supabaseUrl.endsWith('"')) supabaseUrl = supabaseUrl.slice(1, -1);
if (supabaseUrl.startsWith("'") && supabaseUrl.endsWith("'")) supabaseUrl = supabaseUrl.slice(1, -1);
if (supabaseUrl.endsWith('/')) supabaseUrl = supabaseUrl.slice(0, -1);

let supabaseKey = (process.env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
if (supabaseKey.startsWith('"') && supabaseKey.endsWith('"')) supabaseKey = supabaseKey.slice(1, -1);
if (supabaseKey.startsWith("'") && supabaseKey.endsWith("'")) supabaseKey = supabaseKey.slice(1, -1);

if (!supabaseUrl || !supabaseKey) {
  const msg = '🚨 [Supabase] SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY son obligatorias en el backend.';
  console.error(msg);
  if (process.env.NODE_ENV === 'production') {
    throw new Error(msg);
  }
}

const supabase = (supabaseUrl && supabaseKey)
  ? createClient(supabaseUrl, supabaseKey)
  : {
      storage: {
        from: () => ({
          upload: async () => ({ data: null, error: new Error('Supabase no configurado (faltan SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY)') }),
          createSignedUrl: async () => ({ data: null, error: new Error('Supabase no configurado') }),
          getPublicUrl: () => ({ data: { publicUrl: '' } })
        })
      }
    };

module.exports = supabase;

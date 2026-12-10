// Cria o primeiro admin. Correr UMA vez, no teu computador:
//   SUPABASE_URL=https://xxx.supabase.co SUPABASE_SERVICE_ROLE_KEY=xxx node supabase/create-admin.mjs
// A service role key nunca deve ir para dentro da app.
import { createClient } from '@supabase/supabase-js';

const url = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const username = process.argv[2] ?? 'Antonio.Pinto';
const password = process.argv[3] ?? 'Antonio#2995';

if (!url || !key) {
  console.error('Define SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY.');
  process.exit(1);
}

const toEmail = (id) =>
  id.includes('@') ? id.trim().toLowerCase() : `${id.trim().toLowerCase()}@users.tasqueiros.app`;

const supabase = createClient(url, key, { auth: { persistSession: false } });
const { data, error } = await supabase.auth.admin.createUser({
  email: toEmail(username),
  password,
  email_confirm: true,
  user_metadata: { username },
  app_metadata: { bootstrap_admin: true },
});

if (error) {
  console.error('Erro:', error.message);
  process.exit(1);
}
console.log(`Admin criado: ${username} (${data.user.id})`);

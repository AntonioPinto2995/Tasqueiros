-- Os Tasqueiros: esquema da base de dados (correr uma vez no SQL Editor do Supabase)

-- PERFIS ---------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- CONVITES (links de registo) -----------------------------------------
create table public.invites (
  token uuid primary key default gen_random_uuid(),
  created_by uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  revoked boolean not null default false
);

-- Quem entrou por cada convite
create table public.invite_uses (
  token uuid not null references public.invites(token) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  used_at timestamptz not null default now(),
  primary key (token, user_id)
);

-- JANTARES -------------------------------------------------------------
create table public.dinners (
  id bigint generated always as identity primary key,
  dinner_date date not null,
  restaurant text not null,
  city text,
  lat double precision,
  lng double precision,
  notes text,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.attendance (
  dinner_id bigint not null references public.dinners(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  primary key (dinner_id, user_id)
);

-- VOTAÇÕES -------------------------------------------------------------
create table public.polls (
  id bigint generated always as identity primary key,
  question text not null,
  closes_at timestamptz,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create table public.poll_options (
  id bigint generated always as identity primary key,
  poll_id bigint not null references public.polls(id) on delete cascade,
  label text not null
);

create table public.votes (
  poll_id bigint not null references public.polls(id) on delete cascade,
  option_id bigint not null references public.poll_options(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (poll_id, user_id)
);

-- FUNÇÕES AUXILIARES ---------------------------------------------------
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce((select is_admin from profiles where id = auth.uid()), false);
$$;

-- Registo: só passa com convite válido (ou com bootstrap do admin pelo script)
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_username text := nullif(trim(new.raw_user_meta_data->>'username'), '');
  v_token uuid;
  v_bootstrap boolean := coalesce((new.raw_app_meta_data->>'bootstrap_admin')::boolean, false);
begin
  if v_username is null then
    raise exception 'Nome de utilizador em falta';
  end if;

  if v_bootstrap then
    insert into profiles (id, username, is_admin) values (new.id, v_username, true);
    return new;
  end if;

  begin
    v_token := (new.raw_user_meta_data->>'invite_token')::uuid;
  exception when others then
    raise exception 'Convite inválido';
  end;

  if not exists (select 1 from invites
                 where token = v_token and not revoked and expires_at > now()) then
    raise exception 'Convite inválido, cancelado ou expirado';
  end if;

  insert into profiles (id, username) values (new.id, v_username);
  insert into invite_uses (token, user_id) values (v_token, new.id);
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Verificar convite antes do registo (acessível sem login)
create or replace function public.check_invite(p_token uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from invites
                 where token = p_token and not revoked and expires_at > now());
$$;
grant execute on function public.check_invite(uuid) to anon, authenticated;

-- Dar/retirar admin (só admins)
create or replace function public.set_admin(p_user uuid, p_admin boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not is_admin() then raise exception 'Sem permissão'; end if;
  if p_user = auth.uid() and not p_admin then
    raise exception 'Não pode retirar o seu próprio acesso de admin';
  end if;
  update profiles set is_admin = p_admin where id = p_user;
end $$;
grant execute on function public.set_admin(uuid, boolean) to authenticated;

-- Criar convite (só admins)
create or replace function public.create_invite() returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  if not is_admin() then raise exception 'Sem permissão'; end if;
  insert into invites (created_by) values (auth.uid()) returning token into v;
  return v;
end $$;
grant execute on function public.create_invite() to authenticated;

-- PERMISSÕES (RLS) -----------------------------------------------------
alter table profiles enable row level security;
alter table invites enable row level security;
alter table invite_uses enable row level security;
alter table dinners enable row level security;
alter table attendance enable row level security;
alter table polls enable row level security;
alter table poll_options enable row level security;
alter table votes enable row level security;

create policy "membros veem perfis" on profiles for select to authenticated using (true);

create policy "admins veem convites" on invites for select to authenticated using (is_admin());
create policy "admins cancelam convites" on invites for update to authenticated using (is_admin()) with check (is_admin());
create policy "admins veem usos de convites" on invite_uses for select to authenticated using (is_admin());

create policy "membros veem jantares" on dinners for select to authenticated using (true);
create policy "membros criam jantares" on dinners for insert to authenticated with check (created_by = auth.uid());
create policy "autor ou admin edita jantar" on dinners for update to authenticated using (created_by = auth.uid() or is_admin());
create policy "autor ou admin apaga jantar" on dinners for delete to authenticated using (created_by = auth.uid() or is_admin());

create policy "membros veem presencas" on attendance for select to authenticated using (true);
create policy "marcar presenca propria ou admin" on attendance for insert to authenticated with check (user_id = auth.uid() or is_admin());
create policy "desmarcar presenca propria ou admin" on attendance for delete to authenticated using (user_id = auth.uid() or is_admin());

create policy "membros veem votacoes" on polls for select to authenticated using (true);
create policy "membros criam votacoes" on polls for insert to authenticated with check (created_by = auth.uid());
create policy "autor ou admin apaga votacao" on polls for delete to authenticated using (created_by = auth.uid() or is_admin());

create policy "membros veem opcoes" on poll_options for select to authenticated using (true);
create policy "autor da votacao cria opcoes" on poll_options for insert to authenticated
  with check (exists (select 1 from polls p where p.id = poll_id and p.created_by = auth.uid()));

create policy "membros veem votos" on votes for select to authenticated using (true);
create policy "votar em votacao aberta" on votes for insert to authenticated with check (
  user_id = auth.uid()
  and exists (select 1 from polls p where p.id = poll_id and (p.closes_at is null or p.closes_at > now()))
  and exists (select 1 from poll_options o where o.id = option_id and o.poll_id = votes.poll_id)
);
create policy "retirar voto proprio" on votes for delete to authenticated using (user_id = auth.uid());

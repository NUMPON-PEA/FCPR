-- Data Users Fcpr : ฐานข้อมูลพนักงาน/สิทธิ์/ประวัติ ของ "ระบบงาน กฟภ. สาขาจอมพระ"
-- ตารางทั้งหมดขึ้นต้นด้วย fcpr_ และปิดการเข้าถึงตรง (RLS) เว็บเรียกผ่านฟังก์ชัน fcpr_* เท่านั้น
create extension if not exists pgcrypto with schema extensions;

create table if not exists public.fcpr_employees (
  id text primary key check (id ~ '^[A-Z0-9]{3,20}$'),
  name text not null, surname text not null, position text not null default '',
  role text not null default 'user' check (role in ('user','admin')),
  status text not null default 'active' check (status in ('active','blocked')),
  pw_hash text,
  created_at timestamptz not null default now(),
  last_login timestamptz
);
create table if not exists public.fcpr_links (
  id text primary key, name text not null, description text not null default '',
  icon text not null default '', url text not null default '', sort int not null default 0
);
create table if not exists public.fcpr_access (
  emp_id text not null references public.fcpr_employees(id) on delete cascade on update cascade,
  link_id text not null references public.fcpr_links(id) on delete cascade on update cascade,
  primary key (emp_id, link_id)
);
create table if not exists public.fcpr_history (
  id bigserial primary key, at timestamptz not null default now(),
  emp_id text not null, emp_name text not null default '', event text not null, detail text not null default ''
);
create index if not exists fcpr_history_at_idx on public.fcpr_history (at desc);
create index if not exists fcpr_history_emp_idx on public.fcpr_history (emp_id, at desc);

alter table public.fcpr_employees enable row level security;
alter table public.fcpr_links enable row level security;
alter table public.fcpr_access enable row level security;
alter table public.fcpr_history enable row level security;
revoke all on public.fcpr_employees, public.fcpr_links, public.fcpr_access, public.fcpr_history from anon, authenticated;
revoke all on sequence public.fcpr_history_id_seq from anon, authenticated;

-- ---------- ตรวจสิทธิ์ผู้ดูแล (ภายในเท่านั้น) ----------
create or replace function public.fcpr__admin(p_admin text, p_pw text) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare h text;
begin
  select pw_hash into h from fcpr_employees where id = upper(trim(p_admin)) and role = 'admin' and status = 'active';
  if h is not null and p_pw is not null and h = crypt(p_pw, h) then return true; end if;
  perform pg_sleep(1.5);  -- หน่วงเวลากันเดารหัส
  return false;
end $$;

create or replace function public.fcpr__session(p_id text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e fcpr_employees; v jsonb;
begin
  select * into e from fcpr_employees where id = p_id;
  select coalesce(jsonb_agg(jsonb_build_object('id', l.id, 'name', l.name, 'desc', l.description, 'icon', l.icon, 'url', l.url) order by l.sort, l.id), '[]'::jsonb)
    into v from fcpr_links l
    where e.role = 'admin' or exists (select 1 from fcpr_access a where a.emp_id = e.id and a.link_id = l.id);
  return jsonb_build_object('ok', true,
    'employee', jsonb_build_object('id', e.id, 'name', e.name, 'surname', e.surname, 'position', e.position, 'role', e.role),
    'links', v);
end $$;

-- ---------- ผู้ใช้ทั่วไป ----------
create or replace function public.fcpr_login(p_id text, p_silent boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e fcpr_employees; v_id text := upper(trim(coalesce(p_id, '')));
begin
  if v_id = '' or length(v_id) > 20 then return jsonb_build_object('ok', false, 'error', 'bad_id'); end if;
  select * into e from fcpr_employees where id = v_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if e.status = 'blocked' then return jsonb_build_object('ok', false, 'error', 'blocked'); end if;
  update fcpr_employees set last_login = now() where id = e.id;
  if not p_silent then insert into fcpr_history(emp_id, emp_name, event) values (e.id, e.name || ' ' || e.surname, 'เข้าสู่ระบบ'); end if;
  return fcpr__session(e.id);
end $$;

create or replace function public.fcpr_register(p_id text, p_name text, p_surname text, p_position text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_id text := upper(trim(coalesce(p_id, ''))); n text := left(trim(coalesce(p_name, '')), 60); s text := left(trim(coalesce(p_surname, '')), 60); p text := left(trim(coalesce(p_position, '')), 80);
begin
  if v_id !~ '^[A-Z0-9]{3,20}$' then return jsonb_build_object('ok', false, 'error', 'bad_id'); end if;
  if n = '' or s = '' or p = '' then return jsonb_build_object('ok', false, 'error', 'missing_fields'); end if;
  if exists (select 1 from fcpr_employees where id = v_id) then return jsonb_build_object('ok', false, 'error', 'exists'); end if;
  insert into fcpr_employees(id, name, surname, position, last_login) values (v_id, n, s, p, now());
  insert into fcpr_history(emp_id, emp_name, event, detail) values (v_id, n || ' ' || s, 'ลงทะเบียน', p);
  return fcpr__session(v_id);
end $$;

create or replace function public.fcpr_log(p_id text, p_event text, p_link_id text default null) returns jsonb
language plpgsql security definer set search_path = public as $$
declare e fcpr_employees; l fcpr_links;
begin
  select * into e from fcpr_employees where id = upper(trim(coalesce(p_id, '')));
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if e.status = 'blocked' then return jsonb_build_object('ok', false, 'error', 'blocked'); end if;
  if p_event = 'logout' then
    insert into fcpr_history(emp_id, emp_name, event) values (e.id, e.name || ' ' || e.surname, 'ออกจากระบบ');
  elsif p_event = 'open' then
    select * into l from fcpr_links where id = p_link_id;
    if not found or (e.role <> 'admin' and not exists (select 1 from fcpr_access a where a.emp_id = e.id and a.link_id = l.id)) then
      return jsonb_build_object('ok', false, 'error', 'no_access');
    end if;
    insert into fcpr_history(emp_id, emp_name, event, detail) values (e.id, e.name || ' ' || e.surname, 'เปิดระบบ', l.name);
  else return jsonb_build_object('ok', false, 'error', 'bad_event');
  end if;
  return jsonb_build_object('ok', true);
end $$;

-- ---------- ผู้ดูแล (ต้องส่งรหัสพนักงาน + รหัสผ่านทุกครั้ง) ----------
create or replace function public.fcpr_admin_login(p_admin text, p_pw text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare e fcpr_employees;
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  select * into e from fcpr_employees where id = upper(trim(p_admin));
  insert into fcpr_history(emp_id, emp_name, event) values (e.id, e.name || ' ' || e.surname, 'เข้าหน้า Admin');
  return jsonb_build_object('ok', true, 'employee', jsonb_build_object('id', e.id, 'name', e.name, 'surname', e.surname));
end $$;

create or replace function public.fcpr_admin_list(p_admin text, p_pw text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  return jsonb_build_object('ok', true,
    'employees', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'surname', surname, 'position', position, 'role', role, 'status', status,
        'created', to_char(created_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'), 'last', to_char(last_login at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI')) order by created_at), '[]'::jsonb) from fcpr_employees),
    'access', (select coalesce(jsonb_object_agg(emp_id, ids), '{}'::jsonb) from (select emp_id, jsonb_agg(link_id) ids from fcpr_access group by emp_id) x),
    'links', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'desc', description, 'icon', icon, 'url', url) order by sort, id), '[]'::jsonb) from fcpr_links));
end $$;

create or replace function public.fcpr_admin_set_links(p_admin text, p_pw text, p_links jsonb) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  if jsonb_typeof(p_links) <> 'array' or jsonb_array_length(p_links) > 200 then return jsonb_build_object('ok', false, 'error', 'bad_links'); end if;
  delete from fcpr_links where id not in (select left(e->>'id', 30) from jsonb_array_elements(p_links) e);
  insert into fcpr_links(id, name, description, icon, url, sort)
    select left(e->>'id', 30), left(coalesce(e->>'name', ''), 120), left(coalesce(e->>'desc', ''), 200), left(coalesce(e->>'icon', ''), 20), left(coalesce(e->>'url', ''), 500), (ord - 1)::int
    from jsonb_array_elements(p_links) with ordinality as t(e, ord)
  on conflict (id) do update set name = excluded.name, description = excluded.description, icon = excluded.icon, url = excluded.url, sort = excluded.sort;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fcpr_admin_update_employee(p_admin text, p_pw text, p_target text, p_name text, p_surname text, p_position text, p_role text, p_status text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  if upper(trim(p_target)) = upper(trim(p_admin)) and (p_role <> 'admin' or p_status <> 'active') then return jsonb_build_object('ok', false, 'error', 'cannot_demote_self'); end if;
  update fcpr_employees set name = coalesce(nullif(left(trim(p_name), 60), ''), name), surname = coalesce(nullif(left(trim(p_surname), 60), ''), surname),
    position = coalesce(nullif(left(trim(p_position), 80), ''), position),
    role = case when p_role = 'admin' then 'admin' else 'user' end, status = case when p_status = 'blocked' then 'blocked' else 'active' end
  where id = upper(trim(p_target));
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fcpr_admin_set_access(p_admin text, p_pw text, p_target text, p_link_ids text[]) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare v text := upper(trim(p_target));
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  if not exists (select 1 from fcpr_employees where id = v) then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  delete from fcpr_access where emp_id = v;
  insert into fcpr_access(emp_id, link_id) select v, id from fcpr_links where id = any(coalesce(p_link_ids, '{}'));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fcpr_admin_delete_employee(p_admin text, p_pw text, p_target text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  if upper(trim(p_target)) = upper(trim(p_admin)) then return jsonb_build_object('ok', false, 'error', 'cannot_delete_self'); end if;
  delete from fcpr_employees where id = upper(trim(p_target));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fcpr_admin_set_password(p_admin text, p_pw text, p_new text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  if length(coalesce(p_new, '')) < 8 then return jsonb_build_object('ok', false, 'error', 'weak_password'); end if;
  update fcpr_employees set pw_hash = crypt(p_new, gen_salt('bf')) where id = upper(trim(p_admin));
  return jsonb_build_object('ok', true);
end $$;

create or replace function public.fcpr_admin_history(p_admin text, p_pw text, p_filter_id text default null, p_event text default null, p_from date default null, p_to date default null, p_limit int default 300) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  return jsonb_build_object('ok', true, 'rows', (select coalesce(jsonb_agg(r order by (r->>'at') desc), '[]'::jsonb) from (
    select jsonb_build_object('at', to_char(at at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI:SS'), 'id', emp_id, 'name', emp_name, 'event', event, 'detail', detail) r
    from fcpr_history
    where (nullif(trim(p_filter_id), '') is null or emp_id = upper(trim(p_filter_id)))
      and (nullif(p_event, '') is null or event = p_event)
      and (p_from is null or (at at time zone 'Asia/Bangkok')::date >= p_from)
      and (p_to is null or (at at time zone 'Asia/Bangkok')::date <= p_to)
    order by at desc limit least(greatest(coalesce(p_limit, 300), 1), 2000)) x));
end $$;

create or replace function public.fcpr_admin_dashboard(p_admin text, p_pw text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare t date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  return jsonb_build_object('ok', true,
    'totals', jsonb_build_object(
      'employees', (select count(*) from fcpr_employees),
      'blocked', (select count(*) from fcpr_employees where status = 'blocked'),
      'links', (select count(*) from fcpr_links),
      'logins_today', (select count(*) from fcpr_history where event = 'เข้าสู่ระบบ' and (at at time zone 'Asia/Bangkok')::date = t),
      'users_today', (select count(distinct emp_id) from fcpr_history where event = 'เข้าสู่ระบบ' and (at at time zone 'Asia/Bangkok')::date = t),
      'opens_today', (select count(*) from fcpr_history where event = 'เปิดระบบ' and (at at time zone 'Asia/Bangkok')::date = t),
      'new_7d', (select count(*) from fcpr_employees where created_at > now() - interval '7 days')),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', d, 'logins', l, 'opens', o, 'users', u) order by d), '[]'::jsonb) from (
      select to_char(g::date, 'YYYY-MM-DD') d,
        (select count(*) from fcpr_history h where h.event = 'เข้าสู่ระบบ' and (h.at at time zone 'Asia/Bangkok')::date = g::date) l,
        (select count(*) from fcpr_history h where h.event = 'เปิดระบบ' and (h.at at time zone 'Asia/Bangkok')::date = g::date) o,
        (select count(distinct h.emp_id) from fcpr_history h where h.event = 'เข้าสู่ระบบ' and (h.at at time zone 'Asia/Bangkok')::date = g::date) u
      from generate_series(t - 13, t, interval '1 day') g) z),
    'top_links', (select coalesce(jsonb_agg(jsonb_build_object('name', detail, 'opens', c) order by c desc), '[]'::jsonb) from (
      select detail, count(*) c from fcpr_history where event = 'เปิดระบบ' and at > now() - interval '30 days' group by detail order by count(*) desc limit 8) y),
    'top_users', (select coalesce(jsonb_agg(jsonb_build_object('id', emp_id, 'name', n, 'opens', c) order by c desc), '[]'::jsonb) from (
      select emp_id, max(emp_name) n, count(*) c from fcpr_history where event = 'เปิดระบบ' and at > now() - interval '30 days' group by emp_id order by count(*) desc limit 8) w),
    'recent', (select coalesce(jsonb_agg(r order by (r->>'at') desc), '[]'::jsonb) from (
      select jsonb_build_object('at', to_char(at at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI:SS'), 'id', emp_id, 'name', emp_name, 'event', event, 'detail', detail) r
      from fcpr_history order by at desc limit 8) v));
end $$;

-- ---------- สิทธิ์การเรียกฟังก์ชัน ----------
-- เฉพาะฟังก์ชัน fcpr_ ของระบบนี้ (ไม่แตะฟังก์ชันของระบบอื่นในโปรเจคเดียวกัน)
revoke execute on function
  public.fcpr__admin(text, text), public.fcpr__session(text),
  public.fcpr_login(text, boolean), public.fcpr_register(text, text, text, text), public.fcpr_log(text, text, text),
  public.fcpr_admin_login(text, text), public.fcpr_admin_list(text, text), public.fcpr_admin_set_links(text, text, jsonb),
  public.fcpr_admin_update_employee(text, text, text, text, text, text, text, text), public.fcpr_admin_set_access(text, text, text, text[]),
  public.fcpr_admin_delete_employee(text, text, text), public.fcpr_admin_set_password(text, text, text),
  public.fcpr_admin_history(text, text, text, text, date, date, int), public.fcpr_admin_dashboard(text, text)
from public, anon, authenticated;
grant execute on function
  public.fcpr_login(text, boolean), public.fcpr_register(text, text, text, text), public.fcpr_log(text, text, text),
  public.fcpr_admin_login(text, text), public.fcpr_admin_list(text, text), public.fcpr_admin_set_links(text, text, jsonb),
  public.fcpr_admin_update_employee(text, text, text, text, text, text, text, text), public.fcpr_admin_set_access(text, text, text, text[]),
  public.fcpr_admin_delete_employee(text, text, text), public.fcpr_admin_set_password(text, text, text),
  public.fcpr_admin_history(text, text, text, text, date, date, int), public.fcpr_admin_dashboard(text, text)
to anon, authenticated;

-- นับปริมาณการค้นหาตำแหน่งอุปกรณ์ (แอปบันทึกเวร) เพื่อแสดงในแดชบอร์ด Admin ของ FCPR
-- เก็บ 1 แถวต่อการค้นหา 1 ครั้ง ทั้งที่ได้จากประวัติ (cache) และที่ส่งไป n8n webhook
-- ตารางเปิด RLS ไม่มี policy เขียนผ่าน duty_meter_hit อ่านผ่าน fcpr_admin_meter_stats (ต้องใช้รหัสผ่านผู้ดูแล)
create table if not exists public.duty_meter_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  emp_id text,                       -- null = ยังไม่ได้เข้าสู่ระบบ
  q text not null check (q ~ '^[0-9]{4,20}$'),
  found boolean not null,
  cached boolean not null
);
create index if not exists duty_meter_log_at_idx on public.duty_meter_log (at desc);
alter table public.duty_meter_log enable row level security;
revoke all on public.duty_meter_log from anon, authenticated;
revoke all on sequence public.duty_meter_log_id_seq from anon, authenticated;

-- บันทึกการค้นหา 1 ครั้ง (รหัสพนักงานที่ไม่มีในฐานข้อมูลจะเก็บเป็น null)
create or replace function public.duty_meter_hit(p_emp text, p_q text, p_found boolean, p_cached boolean)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e text;
begin
  if p_q is null or p_q !~ '^[0-9]{4,20}$' then return jsonb_build_object('ok', false, 'error', 'bad_q'); end if;
  select id into e from fcpr_employees where id = upper(trim(coalesce(p_emp, '')));
  insert into duty_meter_log(emp_id, q, found, cached) values (e, p_q, coalesce(p_found, false), coalesce(p_cached, false));
  return jsonb_build_object('ok', true);
end $$;

-- สถิติสำหรับแดชบอร์ด Admin
-- ต้องอ้างคอลัมน์ผ่าน alias (l.found) เพราะ found เป็นตัวแปรในตัวของ PL/pgSQL ถ้าเขียน found เฉยๆ จะ error "column reference is ambiguous"
create or replace function public.fcpr_admin_meter_stats(p_admin text, p_pw text) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
declare t date := (now() at time zone 'Asia/Bangkok')::date;
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  return jsonb_build_object('ok', true,
    'totals', (select jsonb_build_object(
        'today', count(*) filter (where (l.at at time zone 'Asia/Bangkok')::date = t),
        'users_today', count(distinct l.emp_id) filter (where (l.at at time zone 'Asia/Bangkok')::date = t),
        'd7', count(*) filter (where (l.at at time zone 'Asia/Bangkok')::date > t - 7),
        'd30', count(*),
        'notfound_30d', count(*) filter (where not l.found))
      from duty_meter_log l where (l.at at time zone 'Asia/Bangkok')::date > t - 30),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', to_char(g::date, 'YYYY-MM-DD'), 'n', coalesce(c.n, 0), 'users', coalesce(c.u, 0)) order by g), '[]'::jsonb)
      from generate_series(t - 13, t, interval '1 day') g
      left join (select (l.at at time zone 'Asia/Bangkok')::date d, count(*) n, count(distinct l.emp_id) u from duty_meter_log l
                 where l.at > now() - interval '15 days' group by 1) c on c.d = g::date),
    'top_users', (select coalesce(jsonb_agg(jsonb_build_object('id', coalesce(x.emp_id, '-'), 'name', coalesce(e.name || ' ' || e.surname, 'ไม่ได้เข้าสู่ระบบ'), 'n', x.n) order by x.n desc), '[]'::jsonb)
      from (select l.emp_id, count(*) n from duty_meter_log l where l.at > now() - interval '30 days' group by l.emp_id order by count(*) desc limit 8) x
      left join fcpr_employees e on e.id = x.emp_id));
end $$;

revoke all on function public.duty_meter_hit(text, text, boolean, boolean) from public;
revoke all on function public.fcpr_admin_meter_stats(text, text) from public;
grant execute on function public.duty_meter_hit(text, text, boolean, boolean) to anon, authenticated;
grant execute on function public.fcpr_admin_meter_stats(text, text) to anon, authenticated;

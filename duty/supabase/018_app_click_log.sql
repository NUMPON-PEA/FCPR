-- นับจำนวนครั้งที่กดเปิดระบบภายนอกจากแอปบันทึกเวร (ตอนนี้: ปุ่ม "บันทึกเวลาปฏิบัติงาน ETE")
-- แสดงในแดชบอร์ด Admin ของ FCPR ส่วน "ระบบที่ใช้มากที่สุด" ผ่าน fcpr_admin_meter_stats (คีย์ apps)
-- ตารางเปิด RLS ไม่มี policy เขียนผ่าน duty_app_hit เท่านั้น
create table if not exists public.duty_app_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  emp_id text,                       -- null = ยังไม่ได้เข้าสู่ระบบ (เช่น ผู้ช่วยช่าง)
  app text not null check (app in ('ete'))
);
create index if not exists duty_app_log_at_idx on public.duty_app_log (at desc);
alter table public.duty_app_log enable row level security;
revoke all on public.duty_app_log from anon, authenticated;
revoke all on sequence public.duty_app_log_id_seq from anon, authenticated;

create or replace function public.duty_app_hit(p_emp text, p_app text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e text;
begin
  if p_app is null or p_app not in ('ete') then return jsonb_build_object('ok', false, 'error', 'bad_app'); end if;
  select id into e from fcpr_employees where id = upper(trim(coalesce(p_emp, '')));
  insert into duty_app_log(emp_id, app) values (e, p_app);
  return jsonb_build_object('ok', true);
end $$;

-- เพิ่มคีย์ apps (จำนวนครั้ง 30 วัน แยกตามระบบ) ในสถิติของแดชบอร์ด
-- อ้างคอลัมน์ผ่าน alias เสมอ (found เป็นตัวแปรในตัวของ PL/pgSQL)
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
    'apps', (select coalesce(jsonb_object_agg(a.app, a.n), '{}'::jsonb) from (
      select l.app, count(*) n from duty_app_log l where (l.at at time zone 'Asia/Bangkok')::date > t - 30 group by l.app) a),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', to_char(g::date, 'YYYY-MM-DD'), 'n', coalesce(c.n, 0), 'users', coalesce(c.u, 0)) order by g), '[]'::jsonb)
      from generate_series(t - 13, t, interval '1 day') g
      left join (select (l.at at time zone 'Asia/Bangkok')::date d, count(*) n, count(distinct l.emp_id) u from duty_meter_log l
                 where l.at > now() - interval '15 days' group by 1) c on c.d = g::date),
    'top_users', (select coalesce(jsonb_agg(jsonb_build_object('id', coalesce(x.emp_id, '-'), 'name', coalesce(e.name || ' ' || e.surname, 'ไม่ได้เข้าสู่ระบบ'), 'n', x.n) order by x.n desc), '[]'::jsonb)
      from (select l.emp_id, count(*) n from duty_meter_log l where l.at > now() - interval '30 days' group by l.emp_id order by count(*) desc limit 8) x
      left join fcpr_employees e on e.id = x.emp_id));
end $$;

revoke all on function public.duty_app_hit(text, text) from public;
grant execute on function public.duty_app_hit(text, text) to anon, authenticated;

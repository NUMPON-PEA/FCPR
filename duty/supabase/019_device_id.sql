-- รหัสเครื่อง: แอปบันทึกเวรสร้างรหัสสุ่ม (UUID) เก็บใน localStorage ของเครื่องนั้น แล้วส่งมากับการค้นหาอุปกรณ์และการกดปุ่ม ETE
-- ไม่ใช่รหัสเครื่องจริง (เว็บอ่าน IMEI/MAC ไม่ได้) ล้างข้อมูลเบราว์เซอร์หรือเปลี่ยนเบราว์เซอร์จะนับเป็นเครื่องใหม่
-- แดชบอร์ดแสดงเป็น "จำนวนเครื่อง" ใน 30 วัน (นับเฉพาะรายการที่มีรหัสเครื่อง = ตั้งแต่แอป v1.32)
alter table public.duty_meter_log add column if not exists device text check (device ~ '^[0-9a-f-]{16,40}$');
alter table public.duty_app_log add column if not exists device text check (device ~ '^[0-9a-f-]{16,40}$');

-- เพิ่มพารามิเตอร์ p_dev (มีค่าเริ่มต้น แอปเวอร์ชันเก่าที่ไม่ส่งยังเรียกได้) ลบฟังก์ชันเดิมก่อนกันชื่อซ้ำ
drop function if exists public.duty_meter_hit(text, text, boolean, boolean);
create or replace function public.duty_meter_hit(p_emp text, p_q text, p_found boolean, p_cached boolean, p_dev text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e text; d text := lower(nullif(trim(coalesce(p_dev, '')), ''));
begin
  if p_q is null or p_q !~ '^[0-9]{4,20}$' then return jsonb_build_object('ok', false, 'error', 'bad_q'); end if;
  if d is not null and d !~ '^[0-9a-f-]{16,40}$' then d := null; end if;
  select id into e from fcpr_employees where id = upper(trim(coalesce(p_emp, '')));
  insert into duty_meter_log(emp_id, q, found, cached, device) values (e, p_q, coalesce(p_found, false), coalesce(p_cached, false), d);
  return jsonb_build_object('ok', true);
end $$;

drop function if exists public.duty_app_hit(text, text);
create or replace function public.duty_app_hit(p_emp text, p_app text, p_dev text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare e text; d text := lower(nullif(trim(coalesce(p_dev, '')), ''));
begin
  if p_app is null or p_app not in ('ete') then return jsonb_build_object('ok', false, 'error', 'bad_app'); end if;
  if d is not null and d !~ '^[0-9a-f-]{16,40}$' then d := null; end if;
  select id into e from fcpr_employees where id = upper(trim(coalesce(p_emp, '')));
  insert into duty_app_log(emp_id, app, device) values (e, p_app, d);
  return jsonb_build_object('ok', true);
end $$;

-- เพิ่มคีย์ devices (จำนวนเครื่องไม่ซ้ำ 30 วัน: find = ค้นหาอุปกรณ์, และแต่ละ app) ในสถิติของแดชบอร์ด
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
    'devices', (select jsonb_build_object('find', (select count(distinct l.device) from duty_meter_log l where (l.at at time zone 'Asia/Bangkok')::date > t - 30))
      || coalesce((select jsonb_object_agg(a.app, a.n) from (
           select l.app, count(distinct l.device) n from duty_app_log l where (l.at at time zone 'Asia/Bangkok')::date > t - 30 group by l.app) a), '{}'::jsonb)),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day', to_char(g::date, 'YYYY-MM-DD'), 'n', coalesce(c.n, 0), 'users', coalesce(c.u, 0)) order by g), '[]'::jsonb)
      from generate_series(t - 13, t, interval '1 day') g
      left join (select (l.at at time zone 'Asia/Bangkok')::date d, count(*) n, count(distinct l.emp_id) u from duty_meter_log l
                 where l.at > now() - interval '15 days' group by 1) c on c.d = g::date),
    'top_users', (select coalesce(jsonb_agg(jsonb_build_object('id', coalesce(x.emp_id, '-'), 'name', coalesce(e.name || ' ' || e.surname, 'ไม่ได้เข้าสู่ระบบ'), 'n', x.n) order by x.n desc), '[]'::jsonb)
      from (select l.emp_id, count(*) n from duty_meter_log l where l.at > now() - interval '30 days' group by l.emp_id order by count(*) desc limit 8) x
      left join fcpr_employees e on e.id = x.emp_id));
end $$;

revoke all on function public.duty_meter_hit(text, text, boolean, boolean, text) from public;
revoke all on function public.duty_app_hit(text, text, text) from public;
grant execute on function public.duty_meter_hit(text, text, boolean, boolean, text) to anon, authenticated;
grant execute on function public.duty_app_hit(text, text, text) to anon, authenticated;

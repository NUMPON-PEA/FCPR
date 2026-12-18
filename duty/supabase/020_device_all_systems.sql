-- รหัสเครื่องสำหรับทุกระบบ + กิจกรรมล่าสุดรวมทุกระบบในแดชบอร์ด
-- ทุกหน้าเว็บ (FCPR, แอปบันทึกเวร, Standby) ส่ง header x-device-id (UUID สุ่มที่เก็บใน localStorage key peaDuty.dev ใช้ร่วมกันทั้งโดเมน)
-- trigger เติมรหัสเครื่องลงทุกแถวใหม่ของ fcpr_history / duty_meter_log / duty_app_log เอง จึงไม่ต้องแก้ฟังก์ชันที่บันทึกประวัติทีละตัว
alter table public.fcpr_history add column if not exists device text check (device ~ '^[0-9a-f-]{16,40}$');

-- อ่านรหัสเครื่องจาก header ของคำขอ (PostgREST ใส่ไว้ใน request.headers) รูปแบบไม่ถูกต้อง = null
create or replace function public.fcpr__device() returns text
language plpgsql stable set search_path = public as $$
declare d text;
begin
  begin d := lower(trim(current_setting('request.headers', true)::json->>'x-device-id')); exception when others then return null; end;
  if d is null or d !~ '^[0-9a-f-]{16,40}$' then return null; end if;
  return d;
end $$;
revoke all on function public.fcpr__device() from public, anon, authenticated;

create or replace function public.fcpr__set_device() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.device is null then new.device := fcpr__device(); end if;
  return new;
end $$;
revoke all on function public.fcpr__set_device() from public, anon, authenticated;

drop trigger if exists set_device on public.fcpr_history;
create trigger set_device before insert on public.fcpr_history for each row execute function public.fcpr__set_device();
drop trigger if exists set_device on public.duty_meter_log;
create trigger set_device before insert on public.duty_meter_log for each row execute function public.fcpr__set_device();
drop trigger if exists set_device on public.duty_app_log;
create trigger set_device before insert on public.duty_app_log for each row execute function public.fcpr__set_device();

-- กิจกรรมล่าสุดรวมทุกระบบ: ประวัติ FCPR (เข้าสู่ระบบ/เปิดระบบ/บันทึกเวร/Admin ฯลฯ) + ค้นหาอุปกรณ์ + กดปุ่ม ETE
create or replace function public.fcpr_admin_recent(p_admin text, p_pw text, p_limit int default 8) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  return jsonb_build_object('ok', true, 'recent', (select coalesce(jsonb_agg(jsonb_build_object(
      'at', to_char(x.at at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI:SS'), 'id', x.id, 'name', x.name,
      'event', x.event, 'detail', x.detail, 'device', x.device) order by x.at desc), '[]'::jsonb)
    from (
      (select h.at, h.emp_id id, h.emp_name name, h.event, h.detail, h.device from fcpr_history h order by h.at desc limit 200)
      union all
      (select m.at, coalesce(m.emp_id, '-'), coalesce(e.name || ' ' || e.surname, 'ไม่ได้เข้าสู่ระบบ'), 'ค้นหาอุปกรณ์',
              m.q || case when m.found then '' else ' (ไม่พบ)' end, m.device
         from duty_meter_log m left join fcpr_employees e on e.id = m.emp_id order by m.at desc limit 200)
      union all
      (select a.at, coalesce(a.emp_id, '-'), coalesce(e.name || ' ' || e.surname, 'ไม่ได้เข้าสู่ระบบ'), 'เปิดระบบ',
              case a.app when 'ete' then 'บันทึกเวลาปฏิบัติงาน ETE' else a.app end, a.device
         from duty_app_log a left join fcpr_employees e on e.id = a.emp_id order by a.at desc limit 200)
      order by 1 desc limit least(greatest(coalesce(p_limit, 8), 1), 200)) x));
end $$;
revoke all on function public.fcpr_admin_recent(text, text, int) from public;
grant execute on function public.fcpr_admin_recent(text, text, int) to anon, authenticated;

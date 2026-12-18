-- ผู้ใช้งานมากที่สุด (แดชบอร์ด) นับทุกกิจกรรมจากทุกระบบ 30 วันล่าสุด:
-- ประวัติ FCPR (fcpr_history: เข้าสู่ระบบ/เปิดระบบ/บันทึกเวร/Admin ฯลฯ) + ค้นหาอุปกรณ์ (duty_meter_log) + กดปุ่ม ETE (duty_app_log)
-- คนที่ไม่ได้เข้าสู่ระบบ แยกตามรหัสเครื่อง (8 ตัวแรก) ถ้าไม่มีรหัสเครื่องรวมเป็นแถวเดียว
create or replace function public.fcpr_admin_top_users(p_admin text, p_pw text, p_limit int default 8) returns jsonb
language plpgsql security definer set search_path = public, extensions as $$
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  return jsonb_build_object('ok', true, 'top_users', (
    select coalesce(jsonb_agg(jsonb_build_object('id', y.id, 'name', y.name, 'n', y.n) order by y.n desc, y.name), '[]'::jsonb)
    from (
      select k.id, max(k.name) name, count(*) n
      from (
        select coalesce(x.emp_id, left(x.device, 8), '-') id,
               case when x.emp_id is not null then coalesce(e.name || ' ' || e.surname, nullif(x.emp_name, ''), x.emp_id)
                    when x.device is not null then 'ไม่ได้เข้าสู่ระบบ · เครื่อง'
                    else 'ไม่ได้เข้าสู่ระบบ' end name
        from (
          select h.emp_id, h.emp_name, h.device from fcpr_history h where h.at > now() - interval '30 days'
          union all select m.emp_id, null, m.device from duty_meter_log m where m.at > now() - interval '30 days'
          union all select a.emp_id, null, a.device from duty_app_log a where a.at > now() - interval '30 days'
        ) x left join fcpr_employees e on e.id = x.emp_id
      ) k
      group by k.id
      order by count(*) desc limit least(greatest(coalesce(p_limit, 8), 1), 50)) y));
end $$;
revoke all on function public.fcpr_admin_top_users(text, text, int) from public;
grant execute on function public.fcpr_admin_top_users(text, text, int) to anon, authenticated;

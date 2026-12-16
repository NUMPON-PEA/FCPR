-- 003: หมวดสิทธิ์ผู้ใช้งาน admin / technician (พนักงานช่าง) / employee (ลูกจ้าง) / assistant (ผู้ช่วยช่าง)
alter table public.fcpr_employees drop constraint if exists fcpr_employees_role_check;
update public.fcpr_employees set role = 'technician' where role = 'user';
alter table public.fcpr_employees add constraint fcpr_employees_role_check check (role in ('admin','technician','employee','assistant'));
alter table public.fcpr_employees alter column role set default 'technician';

create or replace function public.fcpr_admin_update_employee(p_admin text, p_pw text, p_target text, p_name text, p_surname text, p_position text, p_role text, p_status text, p_phone text default null)
 returns jsonb language plpgsql security definer set search_path to 'public','extensions' as $$
declare v_role text := case when p_role in ('admin','technician','employee','assistant') then p_role else 'technician' end;
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  if upper(trim(p_target)) = upper(trim(p_admin)) and (v_role <> 'admin' or p_status <> 'active') then return jsonb_build_object('ok', false, 'error', 'cannot_demote_self'); end if;
  if p_phone is not null and trim(p_phone) !~ '^[0-9+() -]{0,20}$' then return jsonb_build_object('ok', false, 'error', 'bad_phone'); end if;
  update fcpr_employees set name = coalesce(nullif(left(trim(p_name), 60), ''), name), surname = coalesce(nullif(left(trim(p_surname), 60), ''), surname),
    position = coalesce(nullif(left(trim(p_position), 80), ''), position),
    phone = coalesce(trim(p_phone), phone),
    role = v_role, status = case when p_status = 'blocked' then 'blocked' else 'active' end
  where id = upper(trim(p_target));
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  return jsonb_build_object('ok', true);
end $$;
grant execute on function public.fcpr_admin_update_employee(text,text,text,text,text,text,text,text,text) to anon, authenticated;

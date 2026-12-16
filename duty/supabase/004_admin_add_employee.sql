-- 004: ผู้ดูแลเพิ่มข้อมูลพนักงานเอง (ใช้ในหน้า employees.html)
create or replace function public.fcpr_admin_add_employee(p_admin text, p_pw text, p_id text, p_name text, p_surname text, p_position text default '', p_phone text default '', p_role text default 'technician')
 returns jsonb language plpgsql security definer set search_path to 'public','extensions' as $$
declare v_id text := upper(trim(coalesce(p_id, ''))); n text := left(trim(coalesce(p_name, '')), 60); s text := left(trim(coalesce(p_surname, '')), 60);
        v_role text := case when p_role in ('admin','technician','employee','assistant') then p_role else 'technician' end;
        v_phone text := trim(coalesce(p_phone, ''));
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  if v_id !~ '^[A-Z0-9]{3,20}$' then return jsonb_build_object('ok', false, 'error', 'bad_id'); end if;
  if n = '' or s = '' then return jsonb_build_object('ok', false, 'error', 'missing_fields'); end if;
  if v_phone !~ '^[0-9+() -]{0,20}$' then return jsonb_build_object('ok', false, 'error', 'bad_phone'); end if;
  if exists (select 1 from fcpr_employees where id = v_id) then return jsonb_build_object('ok', false, 'error', 'exists'); end if;
  insert into fcpr_employees(id, name, surname, position, phone, role) values (v_id, n, s, left(trim(coalesce(p_position, '')), 80), v_phone, v_role);
  insert into fcpr_history(emp_id, emp_name, event, detail) values (upper(trim(p_admin)), 'Admin', 'เพิ่มพนักงาน', v_id);
  return jsonb_build_object('ok', true);
end $$;
revoke all on function public.fcpr_admin_add_employee(text,text,text,text,text,text,text,text) from public;
grant execute on function public.fcpr_admin_add_employee(text,text,text,text,text,text,text,text) to anon, authenticated;

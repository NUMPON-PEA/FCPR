-- standby_init: เพิ่ม log_months = เดือนที่มีบันทึกเวรใน duty_logs (ใช้เลือกเดือนเริ่มต้นและแจ้งเมื่อเดือนที่เปิดไม่มีบันทึก)
create or replace function public.standby_init(p_admin text, p_pw text, p_month text)
returns jsonb language plpgsql security definer set search_path to 'public','extensions' as $$
declare v_from date; v_to date;
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  if p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then return jsonb_build_object('ok', false, 'error', 'bad_month'); end if;
  v_from := (p_month || '-01')::date; v_to := (v_from + interval '1 month')::date;
  return jsonb_build_object('ok', true, 'month', p_month,
    'cfg', coalesce((select value from duty_config where key = 'standby'), '{}'::jsonb),
    'employees', (select coalesce(jsonb_agg(jsonb_build_object(
        'id', e.id, 'name', e.name, 'surname', e.surname, 'position', e.position, 'role', e.role,
        'salary', coalesce(e.salary, (select s.salary from duty_salary s where s.emp_id = e.id))
      ) order by e.id), '[]'::jsonb)
      from fcpr_employees e where e.status = 'active'),
    'shifts', (select coalesce(jsonb_agg(jsonb_build_object('date', to_char(l.date, 'YYYY-MM-DD'), 'shift', l.shift, 'head_id', l.head_id) order by l.date, l.shift), '[]'::jsonb)
      from duty_logs l where l.date >= v_from and l.date < v_to),
    'doc', (select m.doc from standby_months m where m.month = p_month),
    'saved', (select jsonb_build_object('at', to_char(m.updated_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'), 'by', m.updated_by) from standby_months m where m.month = p_month),
    'months', (select coalesce(jsonb_agg(m.month order by m.month desc), '[]'::jsonb) from standby_months m),
    'log_months', (select coalesce(jsonb_agg(jsonb_build_object('month', x.m, 'count', x.c) order by x.m desc), '[]'::jsonb)
      from (select to_char(date, 'YYYY-MM') m, count(*) c from duty_logs group by 1) x));
end $$;

-- ระบบขอเบิกค่าอยู่เวร Standby (เฉพาะผู้ดูแล role = admin ยืนยันด้วยรหัสผ่านเดียวกับหน้า Admin ของ FCPR)
-- พนักงาน + เงินเดือน มาจาก fcpr_employees (คอลัมน์ salary) ไม่เก็บซ้ำ
-- เวรที่บันทึกในระบบบันทึกเวร (duty_logs) ส่งให้หน้าเว็บใช้เติมตารางเวรอัตโนมัติ
-- เอกสารรายเดือน (ตารางเวร, ข้อมูลหนังสือ, รายชื่อที่เลือก) เก็บใน standby_months เป็น jsonb

create table if not exists public.standby_months (
  month text primary key check (month ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'),
  doc jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by text not null default ''
);
alter table public.standby_months enable row level security;
revoke all on public.standby_months from anon, authenticated;

-- โหลดข้อมูลเดือนที่เลือก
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
    'months', (select coalesce(jsonb_agg(m.month order by m.month desc), '[]'::jsonb) from standby_months m));
end $$;

-- บันทึกเอกสารของเดือน
create or replace function public.standby_save(p_admin text, p_pw text, p_month text, p_doc jsonb)
returns jsonb language plpgsql security definer set search_path to 'public','extensions' as $$
declare v_by text;
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  if p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then return jsonb_build_object('ok', false, 'error', 'bad_month'); end if;
  if jsonb_typeof(p_doc) <> 'object' or length(p_doc::text) > 200000 then return jsonb_build_object('ok', false, 'error', 'bad_doc'); end if;
  select e.name || ' ' || e.surname into v_by from fcpr_employees e where e.id = upper(trim(p_admin));
  insert into standby_months(month, doc, updated_at, updated_by) values (p_month, p_doc, now(), coalesce(v_by, ''))
    on conflict (month) do update set doc = excluded.doc, updated_at = now(), updated_by = excluded.updated_by;
  return jsonb_build_object('ok', true, 'saved', jsonb_build_object('at', to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'), 'by', coalesce(v_by, '')));
end $$;

-- ลบเอกสารของเดือน
create or replace function public.standby_delete(p_admin text, p_pw text, p_month text)
returns jsonb language plpgsql security definer set search_path to 'public','extensions' as $$
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  delete from standby_months where month = p_month;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.standby_init(text,text,text) from public;
revoke all on function public.standby_save(text,text,text,jsonb) from public;
revoke all on function public.standby_delete(text,text,text) from public;
grant execute on function public.standby_init(text,text,text) to anon, authenticated;
grant execute on function public.standby_save(text,text,text,jsonb) to anon, authenticated;
grant execute on function public.standby_delete(text,text,text) to anon, authenticated;

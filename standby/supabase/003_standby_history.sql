-- ประวัติการบันทึกเอกสาร Standby: ทุกครั้งที่กดบันทึกจะเก็บสำเนาเอกสาร + ยอดรวม + จำนวนกะ
create table if not exists public.standby_history (
  id bigserial primary key,
  month text not null,
  doc jsonb not null,
  total numeric(12,2),
  shifts int,
  saved_at timestamptz not null default now(),
  saved_by text not null default ''
);
create index if not exists standby_history_month_idx on public.standby_history (month, saved_at desc);
alter table public.standby_history enable row level security;
revoke all on public.standby_history from anon, authenticated;
revoke all on sequence public.standby_history_id_seq from anon, authenticated;

drop function if exists public.standby_save(text,text,text,jsonb);
create or replace function public.standby_save(p_admin text, p_pw text, p_month text, p_doc jsonb, p_total numeric default null, p_shifts int default null)
returns jsonb language plpgsql security definer set search_path to 'public','extensions' as $$
declare v_by text;
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  if p_month !~ '^[0-9]{4}-(0[1-9]|1[0-2])$' then return jsonb_build_object('ok', false, 'error', 'bad_month'); end if;
  if jsonb_typeof(p_doc) <> 'object' or length(p_doc::text) > 200000 then return jsonb_build_object('ok', false, 'error', 'bad_doc'); end if;
  select e.name || ' ' || e.surname into v_by from fcpr_employees e where e.id = upper(trim(p_admin));
  v_by := coalesce(v_by, '');
  insert into standby_months(month, doc, updated_at, updated_by) values (p_month, p_doc, now(), v_by)
    on conflict (month) do update set doc = excluded.doc, updated_at = now(), updated_by = excluded.updated_by;
  insert into standby_history(month, doc, total, shifts, saved_by) values (p_month, p_doc, p_total, p_shifts, v_by);
  -- เก็บประวัติล่าสุด 100 ครั้งต่อเดือน
  delete from standby_history where month = p_month and id not in (select id from standby_history where month = p_month order by saved_at desc limit 100);
  return jsonb_build_object('ok', true, 'saved', jsonb_build_object('at', to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'), 'by', v_by));
end $$;

-- รายการประวัติของเดือน (ไม่รวมตัวเอกสาร)
create or replace function public.standby_history(p_admin text, p_pw text, p_month text)
returns jsonb language plpgsql security definer set search_path to 'public','extensions' as $$
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  return jsonb_build_object('ok', true, 'rows', (select coalesce(jsonb_agg(jsonb_build_object(
      'id', h.id, 'at', to_char(h.saved_at at time zone 'Asia/Bangkok', 'YYYY-MM-DD HH24:MI'), 'by', h.saved_by, 'total', h.total, 'shifts', h.shifts)
      order by h.saved_at desc), '[]'::jsonb) from standby_history h where h.month = p_month));
end $$;

-- เอกสารของประวัติหนึ่งรายการ (ใช้เปิดดู/กู้คืน)
create or replace function public.standby_history_get(p_admin text, p_pw text, p_id bigint)
returns jsonb language plpgsql security definer set search_path to 'public','extensions' as $$
begin
  if not fcpr__admin(p_admin, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
  return coalesce((select jsonb_build_object('ok', true, 'month', h.month, 'doc', h.doc) from standby_history h where h.id = p_id),
                  jsonb_build_object('ok', false, 'error', 'not_found'));
end $$;

revoke all on function public.standby_save(text,text,text,jsonb,numeric,int) from public;
revoke all on function public.standby_history(text,text,text) from public;
revoke all on function public.standby_history_get(text,text,bigint) from public;
grant execute on function public.standby_save(text,text,text,jsonb,numeric,int) to anon, authenticated;
grant execute on function public.standby_history(text,text,text) to anon, authenticated;
grant execute on function public.standby_history_get(text,text,bigint) to anon, authenticated;

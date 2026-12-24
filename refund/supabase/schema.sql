-- ตารางเก็บข้อมูลแอปคำร้องขอถอนคืนค่าประกัน (Supabase: NUMPON-PEA Project)
-- ไม่มี PIN: ใครมีลิงก์หน้าเว็บก็อ่าน/เขียนได้
create table if not exists public.refund_docs (
  col text not null check (col in ('records','history','agents','settings')),
  id text not null check (id ~ '^[A-Za-z0-9_\-.~:@+]{1,200}$'),
  data jsonb not null check (jsonb_typeof(data) = 'object' and octet_length(data::text) <= 100000),
  updated bigint not null default (extract(epoch from now()) * 1000)::bigint,
  primary key (col, id)
);
alter table public.refund_docs enable row level security;
drop policy if exists refund_docs_anon on public.refund_docs;
create policy refund_docs_anon on public.refund_docs for all to anon using (true) with check (true);
grant select, insert, update, delete on public.refund_docs to anon;

-- รายชื่อ ผจก./พชง. จากฐานข้อมูลพนักงาน (คืนเฉพาะชื่อ-นามสกุลและตำแหน่ง ไม่คืนเบอร์โทร เงินเดือน หรือรหัส)
create or replace function public.refund_staff()
returns table (kind text, full_name text, job_title text)
language sql stable security definer set search_path = public
as $$
  select case when e.role = 'manager' or e.position like 'ผจก%' then 'mgr' else 'emp' end,
         trim(e.name || ' ' || coalesce(e.surname, '')),
         e.position
  from public.fcpr_employees e
  where e.status = 'active' and (e.role = 'manager' or e.position like 'ผจก%' or e.position like 'พชง%')
  order by 1, e.position, e.name;
$$;
revoke all on function public.refund_staff() from public;
grant execute on function public.refund_staff() to anon, authenticated;

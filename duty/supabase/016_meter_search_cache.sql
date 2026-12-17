-- ประวัติการค้นหาตำแหน่งอุปกรณ์ 10 รายการล่าสุด (ใช้ร่วมกันทุกเครื่อง)
-- ค้นเลขที่อยู่ในประวัติแล้ว หน้าเว็บอ่านจากที่นี่ ไม่ต้องส่งคำขอไป n8n webhook (GIS LOAD) ซ้ำ
-- ตารางเปิด RLS ไม่มี policy เข้าถึงผ่านฟังก์ชัน duty_meter_* เท่านั้น
create table if not exists public.duty_meter_cache (
  q text primary key check (q ~ '^[0-9]{4,20}$'),
  locations jsonb not null,
  searched_at timestamptz not null default now()
);
alter table public.duty_meter_cache enable row level security;
revoke all on public.duty_meter_cache from anon, authenticated;

-- 10 รายการล่าสุด
create or replace function public.duty_meter_recent()
returns jsonb language sql stable security definer set search_path = public as $$
  select coalesce(jsonb_agg(jsonb_build_object('q', q, 'locations', locations, 'at', searched_at) order by searched_at desc), '[]'::jsonb)
  from (select * from duty_meter_cache order by searched_at desc limit 10) t;
$$;

-- เก็บผลค้นหา (เฉพาะที่พบพิกัดในประเทศไทย) แล้วตัดให้เหลือ 10 รายการล่าสุด
create or replace function public.duty_meter_put(p_q text, p_locations jsonb)
returns jsonb language plpgsql security definer set search_path = public as $$
declare l jsonb; clean jsonb := '[]'::jsonb; la float8; ln float8;
begin
  if p_q is null or p_q !~ '^[0-9]{4,20}$' then return jsonb_build_object('ok', false, 'error', 'bad_q'); end if;
  if jsonb_typeof(p_locations) <> 'array' or jsonb_array_length(p_locations) not between 1 and 5 then
    return jsonb_build_object('ok', false, 'error', 'bad_data'); end if;
  for l in select * from jsonb_array_elements(p_locations) loop
    begin la := (l->>'lat')::float8; ln := (l->>'lng')::float8; exception when others then return jsonb_build_object('ok', false, 'error', 'bad_data'); end;
    if la is null or ln is null or la not between 5 and 21 or ln not between 97 and 106 then
      return jsonb_build_object('ok', false, 'error', 'bad_data'); end if;
    clean := clean || jsonb_build_array(jsonb_build_object(
      'title', left(coalesce(l->>'title', ''), 120),
      'address', left(coalesce(l->>'address', ''), 400),
      'lat', la, 'lng', ln));
  end loop;
  insert into duty_meter_cache(q, locations, searched_at) values (p_q, clean, now())
    on conflict (q) do update set locations = excluded.locations, searched_at = now();
  delete from duty_meter_cache where q not in (select q from duty_meter_cache order by searched_at desc limit 10);
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.duty_meter_recent() from public;
revoke all on function public.duty_meter_put(text, jsonb) from public;
grant execute on function public.duty_meter_recent() to anon, authenticated;
grant execute on function public.duty_meter_put(text, jsonb) to anon, authenticated;

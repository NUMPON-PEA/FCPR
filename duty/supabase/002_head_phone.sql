-- 002: แสดงเบอร์โทร พชง.เวร ในรายงาน (ใต้บรรทัด พชง.เวร)
-- ต้องรัน 001_duty_log_app.sql ก่อน
alter table public.fcpr_employees add column if not exists phone text not null default '';
alter table public.fcpr_employees drop constraint if exists fcpr_employees_phone_check;
alter table public.fcpr_employees add constraint fcpr_employees_phone_check check (phone ~ '^[0-9+() -]{0,20}$');
alter table public.duty_logs add column if not exists head_phone text not null default '';

create or replace function public.duty__rec(r public.duty_logs) returns jsonb
language sql immutable set search_path to 'public' as $$
  select jsonb_build_object('id', r.id, 'date', to_char(r.date,'YYYY-MM-DD'), 'dayType', r.day_type, 'shift', r.shift,
    'head', r.head, 'headId', r.head_id, 'headPhone', r.head_phone, 'reporter', r.reporter, 'assistants', r.assistants, 'weather', r.weather,
    'items', r.items, 'text', r.text, 'sent', r.sent, 'sentAt', r.sent_at, 'updatedAt', r.updated_at)
$$;

create or replace function public.duty__text(r public.duty_logs) returns text
language plpgsql immutable set search_path to 'public' as $$
declare
  months text[] := array['มกราคม','กุมภาพันธ์','มีนาคม','เมษายน','พฤษภาคม','มิถุนายน','กรกฎาคม','สิงหาคม','กันยายน','ตุลาคม','พฤศจิกายน','ธันวาคม'];
  keys text[] := array['radio','carRadio','tot','net','cctv','light'];
  labs text[] := array['📻 วิทยุสื่อสาร รับ-ส่ง','📻 วิทยุรถแก้ไฟ รับ-ส่ง','☎️ โทรศัพท์พื้นฐาน TOT','🌐 Internet','📷 กล้อง CCTV','💡 ไฟส่องสว่างรอบสนง'];
  t text; i int; v jsonb; ok boolean; note text; asst text;
begin
  t := '📝 รายงานเหตุการณ์ประจำวัน' || E'\n' ||
       '📆 วันที่ : ' || extract(day from r.date)::int || ' ' || months[extract(month from r.date)::int] || ' ' || (extract(year from r.date)::int + 543) || E'\n' ||
       '⏰ เวลา : ' || r.shift || ' น.';
  for i in 1..6 loop
    v := r.items -> keys[i];
    ok := coalesce((v->>'ok')::boolean, true);
    note := coalesce(v->>'note','');
    t := t || E'\n' || labs[i] || ' : ' || case when ok then 'ปกติ' else 'ผิดปกติ' || case when note <> '' then ' (' || note || ')' else '' end end;
  end loop;
  select coalesce(string_agg(x, ' , '), '-') into asst from jsonb_array_elements_text(r.assistants) x;
  t := t || E'\n' || '👷 พชง.เวร : ' || r.head || E'\n' ||
       '📱 เบอร์โทร : ' || coalesce(nullif(trim(r.head_phone), ''), '-') || E'\n' ||
       '👷‍♀️ ผู้ช่วยช่าง : ' || asst || E'\n' || '🌏 สภาพอากาศ : ' || r.weather;
  return t;
end $$;

create or replace function public.duty_init(p_id text, p_pw text default null) returns jsonb
language plpgsql security definer set search_path to 'public','extensions' as $$
declare e fcpr_employees; v_admin boolean := false;
begin
  select * into e from fcpr_employees where id = upper(trim(coalesce(p_id,'')));
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if e.status = 'blocked' then return jsonb_build_object('ok', false, 'error', 'blocked'); end if;
  if p_pw is not null then
    if e.role <> 'admin' or not fcpr__admin(e.id, p_pw) then return jsonb_build_object('ok', false, 'error', 'bad_admin_password'); end if;
    v_admin := true;
  end if;
  return jsonb_build_object('ok', true,
    'me', jsonb_build_object('id', e.id, 'name', e.name || ' ' || e.surname, 'position', e.position, 'phone', e.phone, 'role', e.role, 'admin', v_admin),
    'weather', coalesce((select value from duty_config where key = 'weather'), '["ปกติ"]'::jsonb),
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', case when v_admin then s.id else null end, 'name', s.name || ' ' || s.surname, 'phone', case when v_admin then s.phone else null end) order by s.name), '[]'::jsonb)
              from fcpr_employees s where s.status = 'active'),
    'lineReady', exists (select 1 from duty_config where key = 'line_group'),
    'logs', (select coalesce(jsonb_agg(duty__rec(l) order by l.date desc, l.shift desc), '[]'::jsonb)
             from (select * from duty_logs order by date desc, shift desc limit 500) l));
end $$;

create or replace function public.duty_save(p_id text, p_rec jsonb, p_pw text default null) returns jsonb
language plpgsql security definer set search_path to 'public','extensions' as $$
declare
  e fcpr_employees; h fcpr_employees; v_admin boolean := false; r duty_logs; old duty_logs;
  k text; v jsonb; asst jsonb := '[]'::jsonb; a text; items jsonb := '{}'::jsonb;
begin
  select * into e from fcpr_employees where id = upper(trim(coalesce(p_id,''))) and status = 'active';
  if not found then return jsonb_build_object('ok', false, 'error', 'not_found'); end if;
  if e.role = 'admin' and p_pw is not null then v_admin := fcpr__admin(e.id, p_pw); end if;

  r.date := (p_rec->>'date')::date;
  r.day_type := case when p_rec->>'dayType' = 'holiday' then 'holiday' else 'normal' end;
  r.shift := p_rec->>'shift';
  if r.shift not in ('08:30-16:30','16:30-00:30') or (r.day_type = 'normal' and r.shift <> '16:30-00:30') then
    return jsonb_build_object('ok', false, 'error', 'bad_shift'); end if;
  r.id := to_char(r.date,'YYYY-MM-DD') || '_' || replace(replace(r.shift,':',''),'-','_');

  select * into old from duty_logs where id = r.id;
  if found and not v_admin and old.head_id <> e.id and old.reporter_id <> e.id then
    return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;

  r.head_id := e.id; r.head := e.name || ' ' || e.surname; r.head_phone := e.phone;
  if v_admin and coalesce(p_rec->>'headId','') <> '' then
    select * into h from fcpr_employees where id = upper(trim(p_rec->>'headId')) and status = 'active';
    if found then r.head_id := h.id; r.head := h.name || ' ' || h.surname; r.head_phone := h.phone; end if;
  end if;
  r.reporter_id := e.id; r.reporter := e.name || ' ' || e.surname;

  for a in select left(trim(x), 80) from jsonb_array_elements_text(coalesce(p_rec->'assistants','[]'::jsonb)) x loop
    if a <> '' and jsonb_array_length(asst) < 8 then asst := asst || to_jsonb(a); end if;
  end loop;
  r.assistants := asst;
  r.weather := coalesce(nullif(left(trim(p_rec->>'weather'), 40), ''), 'ปกติ');
  foreach k in array array['radio','carRadio','tot','net','cctv','light'] loop
    v := p_rec->'items'->k;
    items := items || jsonb_build_object(k, jsonb_build_object(
      'ok', coalesce((v->>'ok')::boolean, true),
      'note', case when coalesce((v->>'ok')::boolean, true) then '' else left(trim(coalesce(v->>'note','')), 100) end));
  end loop;
  r.items := items;
  r.text := duty__text(r);

  insert into duty_logs(id, date, day_type, shift, head_id, head, head_phone, reporter_id, reporter, assistants, weather, items, text)
  values (r.id, r.date, r.day_type, r.shift, r.head_id, r.head, r.head_phone, r.reporter_id, r.reporter, r.assistants, r.weather, r.items, r.text)
  on conflict (id) do update set day_type = excluded.day_type, head_id = excluded.head_id, head = excluded.head, head_phone = excluded.head_phone,
    reporter_id = excluded.reporter_id, reporter = excluded.reporter, assistants = excluded.assistants,
    weather = excluded.weather, items = excluded.items, text = excluded.text, updated_at = now();
  insert into fcpr_history(emp_id, emp_name, event, detail) values (e.id, e.name || ' ' || e.surname, 'บันทึกเวร', r.id);
  select * into r from duty_logs where id = r.id;
  return jsonb_build_object('ok', true, 'rec', duty__rec(r));
end $$;

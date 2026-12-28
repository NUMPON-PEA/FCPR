-- ค้นหาตำแหน่งอุปกรณ์ในแอปบันทึกเวร จากฐานข้อมูลผู้ใช้ไฟ DATA_CA_FCPR (หน้า data.html ของ FCPR)
-- ค้นด้วยเลข CA, PEA มิเตอร์ (ไม่ต้องพิมพ์ *), PEANO หรือ INSTALL ต้องตรงทั้งหมด สูงสุด 20 แถว
-- ไม่ล็อกข้อมูล (ตามที่ผู้ดูแลระบบกำหนด): ทุกคนที่เปิดหน้าค้นหาเห็นทุกช่อง ไม่ต้องเข้าระบบ
-- ชื่อผู้ใช้ไฟ: คำนำหน้า ชื่อ นามสกุล
-- p_emp ไม่ได้ใช้แล้ว คงไว้เพื่อให้หน้าเว็บเดิมเรียกได้; staff = true เสมอ
create or replace function public.duty_ca_find(p_emp text, p_q text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare q text := ltrim(regexp_replace(coalesce(p_q, ''), '\s', '', 'g'), '*'); res jsonb;
begin
  if length(q) < 4 or length(q) > 30 then return jsonb_build_object('ok', false, 'error', 'short_query'); end if;
  select coalesce(jsonb_agg(jsonb_build_object(
             'ca', ca, 'pea_meter', pea_meter, 'phase_system', phase_system, 'install_phase', install_phase,
             'moo', moo, 'village', village_building, 'tumbol', tumbol, 'amphoe', amphoe, 'changwat', changwat,
             'lat', latitude, 'lng', longitude,
             'address', address, 'address_no', address_no, 'mobile_no', mobile_no,
             'name', concat_ws(' ', nullif(trim(prefix), ''), nullif(trim(customer_name), ''), nullif(trim(customer_surname), '')))
           order by ca, pea_meter), '[]'::jsonb)
    into res
    from (select * from "DATA_CA_FCPR"
          where ca = q or ltrim(pea_meter, '*') = q or ltrim(peano, '*') = q or install = q
          limit 20) t;
  return jsonb_build_object('ok', true, 'staff', true, 'rows', res);
end $$;

revoke all on function public.duty_ca_find(text, text) from public;
grant execute on function public.duty_ca_find(text, text) to anon, authenticated;

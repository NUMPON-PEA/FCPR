-- โทรศัพท์สำนักงาน (คงที่ในรายงานเวร) เฉพาะ Admin แก้ได้
insert into duty_config(key, value) values ('office_phone', to_jsonb('044-581-296'::text)) on conflict (key) do nothing;
-- duty_set_office_phone(p_id, p_pw, p_phone): ตรวจ fcpr__admin แล้วบันทึกลง duty_config
-- duty_init คืนค่า 'officePhone' ให้หน้าแอป

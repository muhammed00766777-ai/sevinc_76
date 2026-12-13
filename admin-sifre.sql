-- Supabase > SQL Editor > New query. Aşağıdaki 2 yeri değiştirip Run'a bas.
-- Bu dosyayı şifre yazılmış halde GitHub'a YÜKLEME (şifreyi sadece Supabase'de çalıştır).
update settings
   set admin_tel  = '05449751403',                       -- yönetici telefonu
       admin_hash = extensions.crypt('BURAYA_YENI_SIFRE_YAZ', extensions.gen_salt('bf'))  -- en az 8 karakter
 where id = 1;

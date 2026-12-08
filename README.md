# ARISAN.
1. Untuk proyek baru, jalankan `supabase/schema.sql`, lalu `supabase/migration.sql` dan `supabase/payment_reminder_upgrade.sql` di Supabase SQL Editor.
2. Untuk proyek yang sudah memakai skema dasar, jalankan hanya `supabase/migration.sql` dan `supabase/payment_reminder_upgrade.sql`. Migration menambahkan status keanggotaan dan fungsi pengurus untuk mengeluarkan anggota.
3. Salin `.env.example` menjadi `.env.local`, isi URL dan publishable key.
4. `npm install` lalu `npm run dev`.
5. Deploy ke Vercel, isi environment variables yang sama.

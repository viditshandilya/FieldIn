INSERT INTO users (email, mobile, password_hash, full_name, last_seen_at)
SELECT 'user'||g||'@load.test', (6+(g%4))::text||lpad(g::text,9,'0'), '$2a$12$QX9TMtDu/3WcV7Qek5uQJeUCo8YVN2bSJxlo40oVn3XHnT.upFI9q', 'Player '||g, now() - (random()*interval '2 hours')
FROM generate_series(1,10000) g;
INSERT INTO profiles (user_id, city, area, solo_available)
SELECT id, (ARRAY['Jaipur','Delhi','Mumbai'])[1+(row_number() over ())%3], (ARRAY['Vaishali Nagar','Mansarovar','Malviya Nagar','C-Scheme'])[1+(row_number() over ())%4], (row_number() over ())%5=0 FROM users;
INSERT INTO profile_sports SELECT p.user_id, 1+(row_number() over ())%7 FROM profiles p;
INSERT INTO venues (owner_id, name, city, area, address, price_paise, status)
SELECT (SELECT id FROM users LIMIT 1), 'Venue '||g, 'Jaipur', (ARRAY['Vaishali Nagar','Mansarovar','Malviya Nagar','C-Scheme'])[1+g%4], 'addr', 80000, 'APPROVED' FROM generate_series(1,60) g;
INSERT INTO venue_sports SELECT id, 1+(row_number() over ())%7 FROM venues;
INSERT INTO bookings (venue_id, host_id, starts_at, ends_at, status, base_paise, total_paise)
SELECT v.id, (SELECT id FROM users OFFSET (g*7)%10000 LIMIT 1), now() - (g||' days')::interval - interval '1 hour', now() - (g||' days')::interval, 'COMPLETED', 80000, 80000
FROM venues v, generate_series(1,200) g;
INSERT INTO attendance (booking_id, user_id, status, marked_by)
SELECT b.id, u.id, CASE WHEN random()<0.9 THEN 'ATTENDED'::attendance_status ELSE 'NO_SHOW'::attendance_status END, b.host_id
FROM bookings b JOIN LATERAL (SELECT id FROM users ORDER BY random() LIMIT 8) u ON true ON CONFLICT DO NOTHING;
ANALYZE;

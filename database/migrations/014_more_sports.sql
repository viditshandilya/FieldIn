-- FieldIn migration 014: Pickleball and Padel. Both are among the most-listed sports on competing booking sites in Jaipur.
INSERT INTO sports (slug, name, team_size) VALUES ('pickleball','Pickleball',4), ('padel','Padel',4)
ON CONFLICT (slug) DO NOTHING;

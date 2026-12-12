-- FieldIn migration 022: women-only open games.
-- Gender is OPTIONAL and self-declared on the player's own profile. It is not identity-verified, and the app says so.
ALTER TABLE profiles ADD COLUMN gender varchar(10) CHECK (gender IN ('FEMALE','MALE','OTHER'));
ALTER TABLE pickup_games ADD COLUMN women_only boolean NOT NULL DEFAULT false;

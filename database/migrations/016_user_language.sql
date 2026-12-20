-- The language a person chose, saved on their account so it follows them to a new phone.
ALTER TABLE users ADD COLUMN preferred_language varchar(8);

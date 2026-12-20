CREATE TABLE emergency_contacts (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  name varchar(60) NOT NULL,
  mobile varchar(10) NOT NULL
);
CREATE TABLE sos_alerts (
  id serial PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);

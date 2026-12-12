CREATE TABLE news_posts (
  id serial PRIMARY KEY,
  title varchar(140) NOT NULL,
  body varchar(5000) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

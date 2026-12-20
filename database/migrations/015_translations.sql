-- Languages other than English/Hindi stay hidden from users until a native speaker has reviewed them.
CREATE TABLE translation_languages (
  lang          varchar(8) PRIMARY KEY,
  status        varchar(10) NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','reviewed')),
  reviewer_name varchar(100),
  reviewed_by   uuid REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at   timestamptz,
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE translations (
  lang       varchar(8) NOT NULL REFERENCES translation_languages(lang) ON DELETE CASCADE,
  source     text NOT NULL,         -- the English text
  value      text NOT NULL,
  updated_by uuid REFERENCES users(id) ON DELETE SET NULL,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (lang, source)
);

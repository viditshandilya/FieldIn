-- FieldIn migration 006: venue photos and owner-written FAQs.
CREATE TABLE IF NOT EXISTS venue_images (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id   uuid NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  file       varchar(80) NOT NULL UNIQUE,
  position   smallint NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS venue_images_venue_idx ON venue_images (venue_id, position);
CREATE TABLE IF NOT EXISTS venue_faqs (
  id        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  venue_id  uuid NOT NULL REFERENCES venues(id) ON DELETE CASCADE,
  preset_id varchar(40),
  question  varchar(150) NOT NULL,
  answer    varchar(400) NOT NULL,
  position  smallint NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS venue_faqs_venue_idx ON venue_faqs (venue_id, position);

-- Remove translations that were uploaded from a badly encoded file (letters replaced by "?"), and take those languages off the live site.
WITH bad AS (
  DELETE FROM translations
   WHERE length(regexp_replace(value, '[^?]', '', 'g')) >= 3
     AND length(regexp_replace(value, '[^?]', '', 'g')) * 2 > length(regexp_replace(value, '\s', '', 'g'))
  RETURNING lang
)
UPDATE translation_languages
   SET status = 'draft', reviewed_at = NULL, reviewed_by = NULL, reviewer_name = NULL, updated_at = now()
 WHERE lang IN (SELECT lang FROM bad);

-- Remove redundant Drive file names only. The encrypted title is authoritative.
UPDATE public.activities
SET raw_metadata = raw_metadata - 'name'
WHERE source = 'drive'
  AND jsonb_typeof(raw_metadata) = 'object'
  AND raw_metadata ? 'name';

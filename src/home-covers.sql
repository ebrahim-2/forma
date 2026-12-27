-- Pick one image per state, prioritizing the displayed direction starts.
-- The caller validates file existence until three distinct images are found.
WITH captures AS (
  SELECT c.key AS position, json_extract(c.value, '$.key') AS state,
         json_extract(c.value, '$.screenshot') AS file,
         json_extract(c.value, '$.target.width') AS width,
         json_extract(c.value, '$.target.height') AS height
  FROM json_each(?1, '$.cases') AS c
  WHERE coalesce(json_extract(?1, '$.revision'), ?2) = ?2
    AND json_extract(c.value, '$.status') = 'passed'
)
SELECT file, width, height, state
FROM captures LEFT JOIN json_each(?3) AS starts ON state = starts.value
WHERE typeof(width) = 'integer' AND width > 0 AND typeof(height) = 'integer' AND height > 0
  AND typeof(state) = 'text' AND length(file) BETWEEN 5 AND 200
  AND file GLOB '[a-zA-Z0-9_-]*.png' AND file NOT GLOB '*[^a-zA-Z0-9_.-]*'
ORDER BY starts.key IS NULL, starts.key, position

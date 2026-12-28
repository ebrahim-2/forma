-- Shared by Tauri and the browser studio. Read only the design head and
-- current choice. Never include a project's source, brief or review log.
WITH head AS (
  SELECT revision, at, request, project, json_extract(project, '$.id') AS id
  FROM revisions ORDER BY seq DESC LIMIT 1
), choice AS (
  SELECT CASE WHEN kind = 'approval' THEN substr(json_extract(data, '$.scope'), 11) END AS id
  FROM events
  WHERE kind = 'checkpoint'
     OR (kind = 'approval' AND json_extract(data, '$.scope') LIKE 'direction:%')
  ORDER BY seq DESC LIMIT 1
)
SELECT json_object(
  'id', id, 'name', json_extract(project, '$.name'), 'revision', revision, 'updated', at,
  'screens', coalesce(json_array_length(project, '$.screens'), 0),
  'platforms', json(coalesce(json_extract(project, '$.platforms'), '[]')),
  'briefOnly', json(CASE WHEN json_array_length(project, '$.directions') = 1
    AND json_extract(project, '$.directions[0].id') = 'discovery' THEN 'true' ELSE 'false' END),
  'example', json(CASE WHEN id IN ('wayfare', 'roster', 'service', 'field-notes', 'paper-post', 'relay', 'meridian')
    AND request = 'example-' || id
    AND NOT EXISTS (SELECT 1 FROM events WHERE kind IN ('approval', 'layout', 'comment', 'evidence'))
    THEN 'true' ELSE 'false' END)
) AS card,
(SELECT json_group_array(start) FROM (
  SELECT json_extract(d.value, '$.start') AS start
  FROM json_each(head.project, '$.directions') AS d
  ORDER BY json_extract(d.value, '$.id') = (SELECT id FROM choice) DESC, d.key
)) AS starts
FROM head

-- Merge organizations of the same user whose names differ only by case
-- ("Foo" / "FOO"). Names are canonical uppercase from now on.
-- Idempotent: a second run finds nothing to merge. Losers and their links are
-- tombstoned (not deleted) so sync propagates the merge to clients.

CREATE TEMP TABLE org_merge ON COMMIT DROP AS
SELECT organization_id AS old_id, keeper_id
FROM (
    SELECT organization_id,
           FIRST_VALUE(organization_id) OVER (
               PARTITION BY user_id, upper(name)
               ORDER BY (name = upper(name)) DESC, organization_id
           ) AS keeper_id
    FROM organizations
    WHERE COALESCE(deleted, 0) = 0
) t
WHERE organization_id <> keeper_id;

-- Move each live link to the keeper; a live keeper link wins over a deleted one.
INSERT INTO contact_organizations (user_id, contact_id, organization_id, achievement, date, updated_at, deleted)
SELECT co.user_id, co.contact_id, m.keeper_id, co.achievement, co.date,
       (extract(epoch FROM clock_timestamp()) * 1000)::bigint, 0
FROM contact_organizations co
JOIN org_merge m ON m.old_id = co.organization_id
WHERE COALESCE(co.deleted, 0) = 0
ON CONFLICT (user_id, contact_id, organization_id) DO UPDATE
SET achievement = EXCLUDED.achievement,
    date = EXCLUDED.date,
    updated_at = EXCLUDED.updated_at,
    deleted = 0
WHERE COALESCE(contact_organizations.deleted, 0) = 1;

UPDATE contact_organizations co
SET deleted = 1, updated_at = (extract(epoch FROM clock_timestamp()) * 1000)::bigint
FROM org_merge m
WHERE m.old_id = co.organization_id AND COALESCE(co.deleted, 0) = 0;

UPDATE organizations o
SET deleted = 1, updated_at = (extract(epoch FROM clock_timestamp()) * 1000)::bigint
FROM org_merge m
WHERE m.old_id = o.organization_id;

-- Uppercase the survivors, unless a tombstone already holds the uppercase name.
UPDATE organizations o
SET name = upper(o.name), updated_at = (extract(epoch FROM clock_timestamp()) * 1000)::bigint
WHERE COALESCE(o.deleted, 0) = 0
  AND o.name <> upper(o.name)
  AND NOT EXISTS (
      SELECT 1 FROM organizations x
      WHERE x.user_id = o.user_id AND x.name = upper(o.name)
  );

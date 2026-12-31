-- Read-only inventory; run only on the later isolated performance database.
SELECT VERSION() AS mysql_version, @@session.time_zone AS session_timezone;
SELECT 'accounts' AS entity, COUNT(*) AS rows_count FROM user_account
UNION ALL SELECT 'activities',COUNT(*) FROM activity
UNION ALL SELECT 'versions',COUNT(*) FROM activity_version
UNION ALL SELECT 'registrations',COUNT(*) FROM registration
UNION ALL SELECT 'service_records',COUNT(*) FROM service_record;
SELECT COUNT(*) AS published_activities FROM activity WHERE effective_version_id IS NOT NULL;
-- Record and freeze the selected published activity/version and organization-owned dashboard values.
-- Do not reset, seed, UPDATE or DELETE any shared/demo database from this preparation package.

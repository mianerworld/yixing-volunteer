SELECT a.id, a.registered_count, COUNT(r.id) AS registrations,
       COUNT(DISTINCT r.volunteer_id) AS volunteers, v.capacity, v.title, v.location
FROM activity a JOIN activity_version v ON v.id=a.effective_version_id
LEFT JOIN registration r ON r.activity_id=a.id
GROUP BY a.id,v.id ORDER BY a.id;

SELECT DATE_FORMAT(v.end_time,'%Y-%m') AS service_month,
       SUM(s.minutes) AS total_minutes, SUM(s.minutes)/60 AS hours,
       COUNT(DISTINCT r.volunteer_id) AS people, COUNT(*) AS visits,
       COUNT(DISTINCT a.id) AS activities
FROM service_record s JOIN registration r ON r.id=s.registration_id
JOIN activity a ON a.id=r.activity_id JOIN activity_version v ON v.id=a.effective_version_id
WHERE r.status='CONFIRMED' GROUP BY service_month;

-- Expect zero rows
SELECT r.id FROM registration r LEFT JOIN service_record s ON s.registration_id=r.id
WHERE (r.status='CONFIRMED') <> (s.id IS NOT NULL);

-- #26: demo identities by role. Never print names, credentials or proof identifiers.
SELECT role, COUNT(*) AS accounts,
       SUM(verification_status='APPROVED') AS verified,
       SUM(password_hash='!') AS unset_passwords
FROM user_account GROUP BY role ORDER BY role;

-- Trace service -> registration -> stable activity -> organizer, including non-attendance.
SELECT r.id AS registration_id, r.volunteer_id, a.id AS activity_id, a.organization_id,
       r.status, s.id AS service_id, s.minutes, s.confirmed_by
FROM registration r JOIN activity a ON a.id=r.activity_id
LEFT JOIN service_record s ON s.registration_id=r.id
ORDER BY r.id;

-- T02-2: show both versions for the demo only. Public queries use effective_version_id.
SET time_zone = '+08:00';
SELECT a.id, v.id AS version_id, v.title, v.location, app.status,
       v.id=a.effective_version_id AS is_effective,
       (v.id=a.effective_version_id AND NOW(6)<v.registration_deadline
        AND a.registered_count<v.capacity) AS has_open_seats
FROM activity a JOIN activity_version v ON v.activity_id=a.id
JOIN activity_review_application app ON app.candidate_version_id=v.id
WHERE a.id=103 ORDER BY v.version_no;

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

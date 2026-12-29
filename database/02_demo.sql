-- Only for an empty demo database. All identities are fictitious.
SET time_zone = '+08:00';
SET NAMES utf8mb4;
START TRANSACTION;
INSERT INTO user_account(id,username,password_hash,display_name,role,verification_status) VALUES
(1,'admin_demo','!','演示管理员','ADMIN','UNSUBMITTED'),
(11,'vol_a','!','志愿者甲','VOLUNTEER','APPROVED'),
(12,'vol_b','!','志愿者乙','VOLUNTEER','APPROVED'),
(13,'vol_c','!','志愿者丙','VOLUNTEER','APPROVED'),
(21,'org_a','!','青协','ORGANIZATION','APPROVED'),
(22,'org_b','!','读书社','ORGANIZATION','APPROVED');
INSERT INTO volunteer_profile VALUES (11,'志愿者甲','TEST-A'),(12,'志愿者乙','TEST-B'),(13,'志愿者丙','TEST-C');
INSERT INTO organization_profile VALUES (21,'青协','演示负责人甲',NULL),(22,'读书社','演示负责人乙',NULL);
INSERT INTO activity(id,organization_id,registered_count) VALUES (101,21,3),(102,22,1),(103,21,0);
SET @past = TIMESTAMP(DATE_FORMAT(CURRENT_DATE - INTERVAL 1 MONTH,'%Y-%m-10'),'09:00:00');
SET @next = TIMESTAMP(CURRENT_DATE + INTERVAL 7 DAY,'09:00:00');
INSERT INTO activity_version(id,activity_id,version_no,base_version_id,source_version_id,title,location,category,description_html,capacity,registration_deadline,start_time,end_time) VALUES
(1001,101,1,NULL,NULL,'图书整理','图书馆','公益阅读','<p>整理图书</p>',10,@past,@past,@past + INTERVAL 2 HOUR),
(1002,102,1,NULL,NULL,'陪伴阅读','阅览室','公益阅读','<p>绘本导读</p>',8,@past + INTERVAL 1 DAY,@past + INTERVAL 1 DAY,@past + INTERVAL 26 HOUR),
(1003,103,1,NULL,NULL,'校园公益集市','图书馆','社区服务','<p>协助布展和引导</p>',20,@next - INTERVAL 1 DAY,@next,@next + INTERVAL 2 HOUR),
(1004,103,2,1003,1003,'校园公益义卖','体育馆','社区服务','<p>协助布展和引导</p>',20,@next - INTERVAL 1 DAY,@next,@next + INTERVAL 2 HOUR);
INSERT INTO activity_review_application(activity_id,candidate_version_id,status,expires_at,reviewer_id,decided_at)
SELECT activity_id,id,'APPROVED',registration_deadline,1,registration_deadline - INTERVAL 8 DAY
FROM activity_version WHERE id IN (1001,1002,1003);
INSERT INTO activity_review_application(activity_id,candidate_version_id,expires_at) VALUES (103,1004,@next + INTERVAL 2 HOUR);
UPDATE activity SET effective_version_id=id+900 WHERE id IN (101,102,103);
INSERT INTO registration(id,activity_id,volunteer_id,registered_at,status,handled_by,handled_at) VALUES
(498,101,11,@past - INTERVAL 1 DAY,'CONFIRMED',21,@past + INTERVAL 3 HOUR),
(499,101,12,@past - INTERVAL 1 DAY,'CONFIRMED',21,@past + INTERVAL 3 HOUR),
(500,101,13,@past - INTERVAL 1 DAY,'ABSENT',21,@past + INTERVAL 3 HOUR),
(501,102,11,@past,'REGISTERED',NULL,NULL);
INSERT INTO service_record(id,registration_id,minutes,content,confirmed_by,confirmed_at) VALUES
(699,498,120,'图书归架',21,@past + INTERVAL 3 HOUR),(700,499,90,'书目核对',21,@past + INTERVAL 3 HOUR);
COMMIT;

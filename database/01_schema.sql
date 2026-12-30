-- MySQL 8.4, empty schema. Store local civil times in Asia/Shanghai.
SET time_zone = '+08:00';
SET NAMES utf8mb4;
SET default_storage_engine = InnoDB;

CREATE TABLE user_account (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '账号编号',
  username VARCHAR(32) NOT NULL UNIQUE COMMENT '登录名',
  password_hash VARCHAR(255) NOT NULL COMMENT '密码摘要，! 表示未设置',
  display_name VARCHAR(50) NOT NULL COMMENT '显示名',
  contact VARCHAR(100) COMMENT '联系方式',
  role ENUM('ADMIN','VOLUNTEER','ORGANIZATION') NOT NULL COMMENT '角色',
  status ENUM('ACTIVE','DISABLED') NOT NULL DEFAULT 'ACTIVE' COMMENT '账号状态',
  token_version BIGINT NOT NULL DEFAULT 0 COMMENT '会话版本',
  verification_status ENUM('UNSUBMITTED','PENDING','APPROVED','REJECTED') NOT NULL DEFAULT 'UNSUBMITTED' COMMENT '实名状态',
  verification_revision BIGINT NOT NULL DEFAULT 0 COMMENT '实名提交修订号',
  rejection_reason VARCHAR(500) COMMENT '实名退回原因'
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE file_asset (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '文件编号',
  owner_user_id BIGINT NOT NULL COMMENT '上传账号',
  purpose ENUM('PROOF','DESCRIPTION','SUMMARY') NOT NULL COMMENT '用途',
  storage_key VARCHAR(255) NOT NULL UNIQUE COMMENT '私有存储键',
  mime_type VARCHAR(100) NOT NULL COMMENT '文件格式',
  UNIQUE (owner_user_id,id),
  FOREIGN KEY (owner_user_id) REFERENCES user_account(id)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE volunteer_profile (
  user_id BIGINT PRIMARY KEY COMMENT '志愿者账号',
  real_name VARCHAR(100) NOT NULL COMMENT '姓名',
  student_number VARCHAR(100) NOT NULL UNIQUE COMMENT '学号',
  FOREIGN KEY (user_id) REFERENCES user_account(id)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE organization_profile (
  user_id BIGINT PRIMARY KEY COMMENT '组织账号',
  organization_name VARCHAR(200) NOT NULL COMMENT '组织名称',
  leader_name VARCHAR(100) NOT NULL COMMENT '负责人',
  proof_id BIGINT COMMENT '本组织证明',
  FOREIGN KEY (user_id) REFERENCES user_account(id),
  FOREIGN KEY (user_id,proof_id) REFERENCES file_asset(owner_user_id,id)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE activity (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '稳定活动编号',
  organization_id BIGINT NOT NULL COMMENT '主办方',
  registered_count INT NOT NULL DEFAULT 0 COMMENT '已报人数',
  effective_version_id BIGINT COMMENT '生效版本，空为未发布',
  draft_version_id BIGINT COMMENT '当前可编辑草稿',
  summary_html TEXT COMMENT '活动总结',
  summary_updated_at DATETIME(6) COMMENT '总结更新时间',
  CHECK (registered_count >= 0),
  FOREIGN KEY (organization_id) REFERENCES organization_profile(user_id)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE activity_version (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '版本编号',
  activity_id BIGINT NOT NULL COMMENT '所属活动',
  version_no INT NOT NULL COMMENT '场内版本号',
  base_version_id BIGINT COMMENT '送审基线',
  draft_revision INT NOT NULL DEFAULT 1 COMMENT '草稿修订号',
  source_version_id BIGINT COMMENT '复制来源，首次创建为空',
  edit_state ENUM('DRAFT','FROZEN') NOT NULL DEFAULT 'FROZEN' COMMENT '仅草稿允许编辑',
  draft_activity_id BIGINT GENERATED ALWAYS AS (IF(edit_state='DRAFT',activity_id,NULL)) STORED UNIQUE COMMENT '同场唯一草稿',
  frozen_activity_id BIGINT GENERATED ALWAYS AS (IF(edit_state='FROZEN',activity_id,NULL)) STORED COMMENT '同场冻结版本引用',
  title VARCHAR(100) NOT NULL COMMENT '标题',
  location VARCHAR(200) NOT NULL COMMENT '集合点',
  category VARCHAR(50) NOT NULL COMMENT '类别',
  description_html MEDIUMTEXT NOT NULL COMMENT '受限图文',
  capacity INT NOT NULL COMMENT '名额',
  registration_deadline DATETIME(6) NOT NULL COMMENT '报名截止',
  start_time DATETIME(6) NOT NULL COMMENT '开始时间',
  end_time DATETIME(6) NOT NULL COMMENT '结束时间',
  UNIQUE (activity_id,version_no),
  UNIQUE (activity_id,id),
  UNIQUE (draft_activity_id,id),
  UNIQUE (frozen_activity_id,id),
  KEY idx_end_category (end_time,category),
  KEY idx_start (start_time),
  CHECK (capacity > 0 AND version_no > 0 AND draft_revision > 0),
  CHECK (registration_deadline <= start_time AND end_time >= start_time + INTERVAL 1 MINUTE),
  FOREIGN KEY (activity_id) REFERENCES activity(id),
  FOREIGN KEY (activity_id,source_version_id) REFERENCES activity_version(frozen_activity_id,id),
  FOREIGN KEY (activity_id,base_version_id) REFERENCES activity_version(frozen_activity_id,id)
) DEFAULT CHARSET=utf8mb4;

ALTER TABLE activity ADD FOREIGN KEY (id,effective_version_id)
  REFERENCES activity_version(frozen_activity_id,id),
  ADD FOREIGN KEY (id,draft_version_id) REFERENCES activity_version(draft_activity_id,id);

CREATE TABLE activity_review_application (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '申请编号',
  activity_id BIGINT NOT NULL COMMENT '所属活动',
  candidate_version_id BIGINT NOT NULL UNIQUE COMMENT '候选快照',
  status ENUM('PENDING','APPROVED','REJECTED','EXPIRED') NOT NULL DEFAULT 'PENDING' COMMENT '审核状态及决定',
  pending_activity_id BIGINT GENERATED ALWAYS AS (IF(status='PENDING',activity_id,NULL)) STORED UNIQUE COMMENT '待审活动唯一键',
  expires_at DATETIME(6) NOT NULL COMMENT '失效时刻',
  reviewer_id BIGINT COMMENT '审核人',
  decided_at DATETIME(6) COMMENT '决定时间',
  reason VARCHAR(500) COMMENT '决定原因',
  CHECK (status <> 'REJECTED' OR COALESCE(CHAR_LENGTH(TRIM(reason)),0) > 0),
  KEY idx_pending (status,expires_at),
  FOREIGN KEY (activity_id,candidate_version_id) REFERENCES activity_version(frozen_activity_id,id),
  FOREIGN KEY (reviewer_id) REFERENCES user_account(id)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE activity_image (
  activity_id BIGINT NOT NULL COMMENT '活动编号',
  version_id BIGINT COMMENT '介绍版本，空为总结',
  file_id BIGINT NOT NULL COMMENT '图片编号',
  reference_slot BIGINT GENERATED ALWAYS AS (COALESCE(version_id,0)) STORED COMMENT '引用槽',
  UNIQUE (activity_id,reference_slot,file_id),
  FOREIGN KEY (activity_id) REFERENCES activity(id),
  FOREIGN KEY (activity_id,version_id) REFERENCES activity_version(activity_id,id),
  FOREIGN KEY (file_id) REFERENCES file_asset(id)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE registration (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '报名编号',
  activity_id BIGINT NOT NULL COMMENT '稳定活动编号',
  volunteer_id BIGINT NOT NULL COMMENT '志愿者',
  registered_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '报名时间',
  status ENUM('REGISTERED','CONFIRMED','ABSENT') NOT NULL DEFAULT 'REGISTERED' COMMENT '出勤状态',
  handled_by BIGINT COMMENT '处理组织',
  handled_at DATETIME(6) COMMENT '处理时间',
  UNIQUE (activity_id,volunteer_id),
  KEY idx_mine (volunteer_id,registered_at),
  KEY idx_roster (activity_id,status,id),
  FOREIGN KEY (activity_id) REFERENCES activity(id),
  FOREIGN KEY (volunteer_id) REFERENCES volunteer_profile(user_id),
  FOREIGN KEY (handled_by) REFERENCES organization_profile(user_id)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE service_record (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '服务编号',
  registration_id BIGINT NOT NULL UNIQUE COMMENT '对应报名',
  minutes INT NOT NULL COMMENT '实际服务分钟',
  content VARCHAR(2000) NOT NULL COMMENT '服务内容',
  confirmed_by BIGINT NOT NULL COMMENT '确认组织',
  confirmed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '确认时间',
  CHECK (minutes > 0 AND CHAR_LENGTH(TRIM(content)) > 0),
  FOREIGN KEY (registration_id) REFERENCES registration(id),
  FOREIGN KEY (confirmed_by) REFERENCES organization_profile(user_id)
) DEFAULT CHARSET=utf8mb4;

CREATE TABLE user_role_change (
  id BIGINT PRIMARY KEY AUTO_INCREMENT COMMENT '角色变更编号',
  user_id BIGINT NOT NULL COMMENT '被变更账号',
  changed_by BIGINT NOT NULL COMMENT '操作管理员',
  from_role VARCHAR(20) NOT NULL COMMENT '原角色',
  to_role VARCHAR(20) NOT NULL COMMENT '新角色',
  previous_verification_status VARCHAR(20) NOT NULL COMMENT '原实名状态',
  previous_rejection_reason VARCHAR(500) COMMENT '原退回原因',
  previous_profile_json MEDIUMTEXT NOT NULL COMMENT '原实名资料私有快照',
  changed_at DATETIME(6) NOT NULL DEFAULT CURRENT_TIMESTAMP(6) COMMENT '变更时间',
  KEY idx_role_change_user (user_id,id),
  CHECK (from_role IN ('VOLUNTEER','ORGANIZATION') AND to_role IN ('VOLUNTEER','ORGANIZATION') AND from_role <> to_role),
  FOREIGN KEY (user_id) REFERENCES user_account(id),
  FOREIGN KEY (changed_by) REFERENCES user_account(id)
) DEFAULT CHARSET=utf8mb4;

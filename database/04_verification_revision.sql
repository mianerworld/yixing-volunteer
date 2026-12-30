-- Issue #12: execute once on an existing schema, after backup and column inspection.
-- Empty installations already have this column in 01_schema.sql; do not run both.
ALTER TABLE user_account ADD COLUMN verification_revision BIGINT NOT NULL DEFAULT 0
  COMMENT '实名提交修订号';

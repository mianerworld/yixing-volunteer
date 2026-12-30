-- Existing schemas: apply once after 04; empty schemas already include this table in 01.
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

-- 阶段 3：达人粉丝门槛
-- 独立建表而不是给 errand 加列：门槛只在"发布写一次、抢单读一次"，
-- 不进入 Errand 聚合、缓存序列化和状态机，改动面最小。
CREATE TABLE IF NOT EXISTS creator_profile (
  user_id        BIGINT      NOT NULL,
  follower_count INT         NOT NULL DEFAULT 0 COMMENT '粉丝数快照，生产由平台授权同步，这里为演示数据',
  updated_at     DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='达人档案（粉丝数）';

CREATE TABLE IF NOT EXISTS campaign_requirement (
  errand_id     BIGINT      NOT NULL,
  min_followers INT         NOT NULL DEFAULT 0 COMMENT '报名所需最低粉丝数，0 表示不限',
  created_at    DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  PRIMARY KEY (errand_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COMMENT='活动报名门槛';

-- 演示达人：2001 有 1.2 万粉，2002 只有 800 粉
INSERT INTO creator_profile (user_id, follower_count) VALUES
  (2001, 12000),
  (2002, 800)
ON DUPLICATE KEY UPDATE user_id = user_id;

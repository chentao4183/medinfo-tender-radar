CREATE TABLE IF NOT EXISTS tender.bots (
  id uuid PRIMARY KEY,
  name text NOT NULL,
  channel text NOT NULL,            -- wechat_uos | webhook
  enabled boolean NOT NULL DEFAULT true,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,   -- 通道配置(凭据/白名单等)
  state jsonb NOT NULL DEFAULT '{}'::jsonb,    -- 运行态(qr码/登录状态/最近错误,worker 写)
  created_at timestamptz NOT NULL DEFAULT now()
);

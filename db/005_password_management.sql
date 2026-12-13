-- Existing passwords and accounts are left alone. Only newly issued credentials
-- are marked temporary by the application.
ALTER TABLE users ADD COLUMN must_change_password boolean NOT NULL DEFAULT false;

CREATE TABLE password_recovery_tokens (
  token_hash text PRIMARY KEY CHECK (token_hash ~ '^[0-9a-f]{64}$'),
  org_id uuid NOT NULL,
  user_id uuid NOT NULL,
  expires_at timestamptz NOT NULL,
  FOREIGN KEY (org_id,user_id) REFERENCES users(org_id,id) ON DELETE CASCADE
);
CREATE INDEX password_recovery_account ON password_recovery_tokens(org_id,user_id);
CREATE INDEX password_recovery_expiry ON password_recovery_tokens(expires_at);
REVOKE ALL ON TABLE password_recovery_tokens FROM PUBLIC;

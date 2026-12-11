CREATE TABLE login_attempts (
  bucket text PRIMARY KEY,
  attempts integer NOT NULL CHECK(attempts > 0),
  reset_at timestamptz NOT NULL
);
CREATE INDEX login_expiry ON login_attempts(reset_at);

BEGIN IMMEDIATE;
CREATE TABLE soulseek_downloads(token TEXT PRIMARY KEY, payload TEXT NOT NULL);
PRAGMA user_version=2;
COMMIT;

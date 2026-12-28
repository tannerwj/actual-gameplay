-- One ticket per daily run started; spent when its score is handed in.
CREATE TABLE runs (id TEXT PRIMARY KEY, player TEXT NOT NULL, day INTEGER NOT NULL, started INTEGER NOT NULL);
CREATE INDEX runs_started ON runs (started);
-- Best verified run per player per day. player is a hash of a random key kept in their browser.
CREATE TABLE scores (day INTEGER NOT NULL, player TEXT NOT NULL, name INTEGER NOT NULL, score INTEGER NOT NULL, sector INTEGER NOT NULL, kills INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (day, player)) WITHOUT ROWID;
CREATE INDEX scores_rank ON scores (day, score DESC, at);

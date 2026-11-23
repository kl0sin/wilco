-- Runs once, when the data volume is empty. The passwords below are development values only; a real deployment sets its own.
CREATE ROLE wilco_migrator LOGIN PASSWORD 'wilco_migrator';
CREATE ROLE wilco_app LOGIN PASSWORD 'wilco_app';

CREATE DATABASE wilco OWNER wilco_migrator;
CREATE DATABASE wilco_test OWNER wilco_migrator;
-- The end-to-end flows' own database. scripts/e2e.sh drops and creates it again on every run, with the same statements, so an older volume needs no change.
CREATE DATABASE wilco_e2e OWNER wilco_migrator;

-- A temporary table can shadow a real one within a session, so the application role may not create them.
REVOKE TEMPORARY ON DATABASE wilco FROM PUBLIC;
REVOKE TEMPORARY ON DATABASE wilco_test FROM PUBLIC;
REVOKE TEMPORARY ON DATABASE wilco_e2e FROM PUBLIC;

\connect wilco
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO wilco_app;

\connect wilco_test
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO wilco_app;

\connect wilco_e2e
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO wilco_app;

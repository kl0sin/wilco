-- Creates wilco's two database roles and its database, with the grants docker/postgres/init.sql gives the database wilco. The postgres image runs it once, when the data volume is empty, with ON_ERROR_STOP. The passwords come from .env through compose.yml; :'name' quotes each one as a literal, and a missing one stops it.
-- A .sql file, not a shell script: the image runs it whatever its file mode, so a download with curl works as a clone does.
\getenv migrator_password WILCO_MIGRATOR_PASSWORD
\getenv app_password WILCO_APP_PASSWORD

CREATE ROLE wilco_migrator LOGIN PASSWORD :'migrator_password';
CREATE ROLE wilco_app LOGIN PASSWORD :'app_password';

CREATE DATABASE wilco OWNER wilco_migrator;

-- A temporary table can shadow a real one within a session, so the application role may not create them.
REVOKE TEMPORARY ON DATABASE wilco FROM PUBLIC;

\connect wilco
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO wilco_app;

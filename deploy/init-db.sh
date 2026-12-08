#!/bin/sh
# Creates wilco's two database roles and its database, with the grants of docker/postgres/init.sql. The postgres image runs it once, when the data volume is empty; the passwords come from .env through compose.yml. psql's :'name' quotes each one as a literal.
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname postgres \
  -v migrator_password="$WILCO_MIGRATOR_PASSWORD" \
  -v app_password="$WILCO_APP_PASSWORD" <<'SQL'
CREATE ROLE wilco_migrator LOGIN PASSWORD :'migrator_password';
CREATE ROLE wilco_app LOGIN PASSWORD :'app_password';

CREATE DATABASE wilco OWNER wilco_migrator;

-- A temporary table can shadow a real one within a session, so the application role may not create them.
REVOKE TEMPORARY ON DATABASE wilco FROM PUBLIC;

\connect wilco
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO wilco_app;
SQL

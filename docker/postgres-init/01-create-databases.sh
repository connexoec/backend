#!/bin/sh
# La imagen oficial crea POSTGRES_DB; aquí se crea la segunda base.
set -e
psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" <<-SQL
  CREATE DATABASE connexo_sellers;
SQL

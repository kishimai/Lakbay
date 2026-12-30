#!/bin/sh
# Checks the migration on a throwaway local database. Never connects to the live
# project. Needs a local Postgres and a superuser: sudo -u postgres ./run.sh
set -eu
cd "$(dirname "$0")"
db="lakbay_test_$$"
createdb "$db"
trap 'dropdb "$db"' EXIT
psql -X -q -v ON_ERROR_STOP=1 -d "$db" -f base_schema.sql -f ../migrations/20261230080000_trips_review_and_account_deletion.sql
psql -X -q -t -v ON_ERROR_STOP=1 -d "$db" -f trips_review_deletion.test.sql

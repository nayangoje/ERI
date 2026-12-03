# Staging deployment and handoff

## Deploy

Use a team Linux Docker host and point the approved DNS name at it. Permit inbound TCP 80 and 443 for Caddy and outbound traffic to the Group 4 broker. Choose a stable project name, a unique MQTT client ID, and keep the staging environment file private. The PostgreSQL container and worker remain on the Compose network.

Set `API_DOMAIN`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, a random `JWT_SECRET` of at least 32 bytes, and Group 4’s `MQTT_URL` (an `mqtts://` URL), `MQTT_CLIENT_ID`, `MQTT_TOPIC_PREFIX`, and broker credentials. For an internal CA or mutual TLS, add a Compose override that mounts the approved files read-only and sets `MQTT_CA_FILE`, `MQTT_CERT_FILE` and `MQTT_KEY_FILE` on the worker as needed. Do not include the local Compose override in staging.

```sh
eri() {
  docker compose -p eri-staging --env-file .env.staging -f docker-compose.yml -f compose.staging.yml "$@"
}
eri config --quiet
eri up --build -d --wait
eri ps --all
```

Migrations are applied under a transaction and database lock before the services start. For an existing database, take a backup first. The baseline assumes the schema shipped on `integrated-backend`. If a legacy database has case-insensitive duplicate emails, resolve those conflicts before attempting the migration.

## Verify from another machine

Open `https://<API_DOMAIN>/docs` and verify HTTPS, `/health`, and `/ready`. Register an evaluator account, bootstrap a separate admin, and assign the Group 4 device ID to a registered vehicle. Use an approved Group 4 publisher to send a test packet. Verify the telemetry appears under the correct vehicle and that a different regular user receives `404`. Record the deployed commit, URLs, sample message ID, the relevant test results, and backup restore evidence.

## Operate and recover

- Check `/status` for broker connectivity and time of the last stored event. Check each device’s last heartbeat against the agreed interval. Use `eri logs worker` for disconnects, rejection reasons and storage retries. `/ready` isolates database connectivity from broker connectivity. Review `audit_events` with read-only operator access.
- Retain staging history through evaluation. Check database size with `SELECT pg_size_pretty(pg_database_size(current_database()));` before and during the evaluation. Review storage capacity before expanding the fleet.
- Back up from the Linux host using `umask 077` and `eri exec -T db sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > eri-staging.dump`. Secure the dump as it contains user and vehicle data.
- Rehearse the restore into a temporary database with `eri exec -T db sh -c 'createdb -U "$POSTGRES_USER" eri_restore_check'` and `eri exec -T db sh -c 'pg_restore -e -U "$POSTGRES_USER" -d eri_restore_check' < eri-staging.dump`. Inspect row counts and migration versions in the restored database, then drop only the temporary database.
- For rollback, stop API and worker, restore the prior application revision and Compose configuration, and restart against the upgraded database only if the old revision supports it. Otherwise restore the pre-deploy dump to a fresh database and switch the application to it. Preserve the failed deployment’s volume and dump for recovery. Never remove volumes as part of a routine restart or rollback.

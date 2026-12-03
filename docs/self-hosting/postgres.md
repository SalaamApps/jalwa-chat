---
title: Postgres
sidebar_position: 2
---

# Postgres

Jalwa needs Postgres 18 or later, since its tables use `uuidv7()`.

## The app database

In Coolify, add a PostgreSQL database with the image `postgres:18-alpine`, and a database named `jalwa`. Leave it off the public internet. The backend and PowerSync reach it on Coolify's internal network.

PowerSync reads changes through logical replication, so add these lines to the database's custom PostgreSQL configuration and restart it:

```ini
wal_level = logical
# Keeps a stopped PowerSync from filling the disk with WAL it has not read yet. Half the free disk or less.
max_slot_wal_keep_size = 10GB
# Drops a replication slot nothing has read for two days, such as one left by a PowerSync that was removed
idle_replication_slot_timeout = 2d
```

While PowerSync is stopped, its replication slot keeps every change for it. Without a limit, Postgres keeps WAL until the disk is full and the app database stops. Set `max_slot_wal_keep_size` to half the free disk or less.

If PowerSync falls further behind than either limit allows, Postgres invalidates its slot. PowerSync then has to replicate everything again, and every device downloads all of its data again.

The backend connects as the database's owner, so its migrations can create schemas, tables and the publication.

## The PowerSync role

PowerSync needs a role that can replicate and read the `sync` schema, and nothing else. Run this as the database owner, with a password of your own:

```sql
CREATE ROLE powersync WITH LOGIN REPLICATION PASSWORD 'a-long-random-password';
GRANT USAGE ON SCHEMA sync TO powersync;
GRANT SELECT ON ALL TABLES IN SCHEMA sync TO powersync;
-- Tables later migrations add, which the owner creates
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA sync GRANT SELECT ON TABLES TO powersync;
```

Replace `postgres` in the last line with the owner role if yours is different. The `sync` schema must exist first, so run this after the backend's first deploy.

## PowerSync's storage database

PowerSync keeps its buckets in a Postgres database of its own. Add a second PostgreSQL database in Coolify for it, named `powersync`. It needs no special configuration and no backups, since PowerSync rebuilds it from the app database.

## Backups

Back up the app database. In Coolify, turn on scheduled backups for it, sent to S3-compatible storage outside the server.

A backup of one database does not hold its server's roles. Before restoring onto a new server, run the `CREATE ROLE` line from [The PowerSync role](#the-powersync-role) there.

After restoring a backup, PowerSync's storage no longer matches the app database. Stop PowerSync, empty its storage database, drop its replication slot in the app database, and start it again:

```sql
-- In the app database
SELECT pg_drop_replication_slot(slot_name) FROM pg_replication_slots WHERE slot_name LIKE 'powersync%';
```

PowerSync then replicates everything again, and every device downloads its data again.

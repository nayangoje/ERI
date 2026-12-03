const fs = require("node:fs/promises");
const path = require("node:path");
const pool = require("./database");
const { transaction } = require("../services/audit");

async function migrate() {
    const database = path.join(__dirname, "../../database");
    const migrations = ["schema.sql", ...(await fs.readdir(path.join(database, "migrations")))
        .filter(file => /^\d+_.*\.sql$/.test(file))
        .sort()
        .map(file => path.join("migrations", file))];
    await transaction(async client => {
        await client.query("SELECT pg_advisory_xact_lock($1)", [581603202]);
        await client.query("CREATE TABLE IF NOT EXISTS schema_migrations (name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP)");
        const applied = new Set((await client.query("SELECT name FROM schema_migrations")).rows.map(row => row.name));
        for (const file of migrations) {
            const name = path.basename(file);
            if (applied.has(name)) continue;
            await client.query(await fs.readFile(path.join(database, file), "utf8"));
            await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
        }
    });
}

if (require.main === module) {
    migrate().then(() => console.log("Database migrations complete"))
        .catch(error => {
            console.error("Database migration failed:", error.message);
            process.exitCode = 1;
        }).finally(() => pool.end());
}

module.exports = migrate;

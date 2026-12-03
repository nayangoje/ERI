const { Pool } = require("pg");
require("dotenv").config({ quiet: true });

// pg uses PGHOST, PGPORT, PGUSER, PGPASSWORD and PGDATABASE when no URL is set.
const pool = new Pool({
    connectionString: process.env.DATABASE_URL || undefined,
    ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: true } : false,
    connectionTimeoutMillis: 3000,
    statement_timeout: 5000
});

pool.on("error", error => console.error(JSON.stringify({ event: "database.connection_error", code: error.code })));

module.exports = pool;

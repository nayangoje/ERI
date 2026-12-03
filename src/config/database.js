const { Pool } = require("pg");
require("dotenv").config();

// pg uses PGHOST, PGPORT, PGUSER, PGPASSWORD and PGDATABASE when no URL is set.
const pool = new Pool({
    connectionString: process.env.DATABASE_URL || undefined,
    ssl: process.env.DB_SSL === "true" ? { rejectUnauthorized: true } : false
});

module.exports = pool;

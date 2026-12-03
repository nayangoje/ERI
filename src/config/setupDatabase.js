const pool = require("./database");
const fs = require("fs");
const path = require("path");

const schemaPath = path.join(__dirname, "../../database/schema.sql");
const schema = fs.readFileSync(schemaPath, "utf8");

const setupDatabase = async () => {
    try {
        await pool.query(schema);
        console.log("Database tables created successfully.");
    } catch (error) {
        console.error("Database setup failed:", error);
        process.exitCode = 1;
    } finally {
        await pool.end();
    }
};

setupDatabase();

require("dotenv").config({ quiet: true });
const express = require("express");
const cookieParser = require("cookie-parser");
const swagger = require("swagger-ui-dist");
const pool = require("./src/config/database");
const migrate = require("./src/config/setupDatabase");
const authRoutes = require("./src/routes/auth.routes");
const vehicleRoutes = require("./src/routes/vehicle.routes");
const historyRoutes = require("./src/routes/history.routes");
const adminRoutes = require("./src/routes/admin.routes");
const authenticate = require("./src/middleware/auth.middleware");
const { errorHandler } = require("./src/utils/errors");
const openapi = require("./src/openapi");

const app = express();
app.disable("x-powered-by");
app.use(express.json({ limit: "64kb", inflate: false }));
app.use(cookieParser());

app.get("/health", (req, res) => res.json({ status: "ok" }));
async function databaseReady() {
    try {
        await pool.query("SELECT 1");
        return true;
    } catch {
        return false;
    }
}

app.get("/ready", async (req, res) => {
    const ready = await databaseReady();
    res.status(ready ? 200 : 503).json({ status: ready ? "ready" : "unavailable" });
});

async function ingestionStatus() {
    try {
        const worker = process.env.WORKER_STATUS_URL || "http://127.0.0.1:3001/status";
        const response = await fetch(worker, { signal: AbortSignal.timeout(1500) });
        if (response.ok) return await response.json();
    } catch {
        // The API can serve stored history while the worker is unavailable.
    }
    return { connected: false, lastStoredAt: null };
}

app.get("/status", async (req, res) => {
    const [database, ingestion] = await Promise.all([databaseReady(), ingestionStatus()]);
    res.json({ database, ingestion });
});

app.get("/openapi.json", (req, res) => res.json(openapi));
app.get("/docs/", (req, res) => res.type("html").send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>ERI API</title><link rel="stylesheet" href="/docs/swagger-ui.css"></head>
<body><div id="swagger-ui"></div><script src="/docs/swagger-ui-bundle.js"></script>
<script>SwaggerUIBundle({url:"/openapi.json",dom_id:"#swagger-ui",validatorUrl:null});</script></body></html>`));
app.use("/docs", express.static(swagger.getAbsoluteFSPath(), { index: false, redirect: false }));

app.use("/auth", authRoutes);
app.get("/users/me", authenticate, (req, res) => res.json({ user: req.user }));
app.use("/vehicles", authenticate, vehicleRoutes, historyRoutes);
app.use("/admin", authenticate, adminRoutes);
app.use((req, res) => res.status(404).json({ message: "Not found" }));
app.use(errorHandler);

async function start() {
    const secret = process.env.JWT_SECRET;
    if (!secret || secret === "replace-with-a-long-random-secret" ||
        (process.env.NODE_ENV === "production" && Buffer.byteLength(secret) < 32)) {
        throw new Error("Set JWT_SECRET to a long random value");
    }
    await migrate();
    const port = Number(process.env.PORT || 3000);
    const server = app.listen(port, process.env.HOST || "127.0.0.1", () => console.log("API listening on port " + port));
    function shutdown() {
        server.close(() => pool.end());
    }
    process.once("SIGTERM", shutdown);
    process.once("SIGINT", shutdown);
}

start().catch(error => {
    console.error("API startup failed:", error.message);
    process.exitCode = 1;
    return pool.end();
});

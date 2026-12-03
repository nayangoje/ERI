const express = require("express");
const pool = require("../config/database");
const { audit, transaction } = require("../services/audit");
const { httpError } = require("../utils/errors");
const { deviceIdPattern, positiveId } = require("../utils/inputs");

const router = express.Router();
router.use((req, res, next) => {
    if (req.user.role !== "admin") return next(httpError(403, "Administrator access required"));
    next();
});

router.get("/users", async (req, res) => {
    const after = req.query.after === undefined ? 0 : positiveId(req.query.after, "user");
    const { rows } = await pool.query(
        "SELECT id, email, username, role, is_active, created_at FROM users WHERE id > $1 ORDER BY id LIMIT 101",
        [after]
    );
    const users = rows.slice(0, 100);
    res.json({ users, nextAfter: rows.length > 100 ? users.at(-1).id : null });
});

router.patch("/users/:id", async (req, res) => {
    const id = positiveId(req.params.id, "user");
    const active = req.body?.is_active;
    if (typeof active !== "boolean") throw httpError(400, "Provide is_active as a boolean");
    const user = await transaction(async client => {
        const { rows } = await client.query(
            "UPDATE users SET is_active = $1 WHERE id = $2 AND role = 'user' RETURNING id, email, username, role, is_active",
            [active, id]
        );
        if (!rows.length) throw httpError(404, "Manageable user not found");
        await audit(client, active ? "user.activate" : "user.deactivate", req.user.id, "user", id);
        return rows[0];
    });
    res.json({ user });
});

router.put("/vehicles/:id/device", async (req, res) => {
    const vehicleId = positiveId(req.params.id, "vehicle");
    const deviceId = req.body?.deviceId;
    if (typeof deviceId !== "string" || !deviceIdPattern.test(deviceId)) throw httpError(400, "Invalid device ID");
    const result = await transaction(async client => {
        const vehicle = await client.query("SELECT id FROM vehicles WHERE id = $1 FOR UPDATE", [vehicleId]);
        if (!vehicle.rowCount) throw httpError(404, "Vehicle not found");
        const inserted = await client.query(
            "INSERT INTO devices (id, vehicle_id) VALUES ($1, $2) ON CONFLICT DO NOTHING RETURNING id, vehicle_id",
            [deviceId, vehicleId]
        );
        if (inserted.rowCount) {
            await audit(client, "device.assign", req.user.id, "device", deviceId);
            return { status: 201, device: inserted.rows[0] };
        }
        const existing = await client.query("SELECT id, vehicle_id FROM devices WHERE id = $1 AND vehicle_id = $2", [deviceId, vehicleId]);
        if (!existing.rowCount) throw httpError(409, "Device or vehicle already assigned");
        return { status: 200, device: existing.rows[0] };
    });
    res.status(result.status).json({ device: result.device });
});

module.exports = router;

const express = require("express");
const pool = require("../config/database");
const { httpError } = require("../utils/errors");
const router = express.Router();
const columns = "id, owner_id, vin, name, model, status, created_at, updated_at";

function text(value, field, max, required = false) {
    if (value === undefined && !required) return null;
    if (typeof value !== "string" || !value.trim() || value.trim().length > max) {
        throw httpError(400, `${field} must be a nonempty string of at most ${max} characters`);
    }
    return value.trim();
}

function vehicleId(value) {
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(Number(value)) || Number(value) < 1 || Number(value) > 2147483647) {
        throw httpError(400, "Invalid vehicle ID");
    }
    return Number(value);
}

async function queryVehicle(sql, params) {
    try {
        return await pool.query(sql, params);
    } catch (error) {
        if (error.code === "23505") throw httpError(409, "Vehicle identifier already registered");
        throw error;
    }
}

router.post("/", async (req, res) => {
    const data = req.body || {};
    const vin = text(data.vin, "vin", 32, true).toUpperCase();
    const name = text(data.name, "name", 100);
    const model = text(data.model, "model", 100);
    const result = await queryVehicle(
        `INSERT INTO vehicles (owner_id, vin, name, model) VALUES ($1, $2, $3, $4) RETURNING ${columns}`,
        [req.user.id, vin, name, model]
    );
    res.status(201).json({ vehicle: result.rows[0] });
});

router.get("/", async (req, res) => {
    const result = await pool.query(
        `SELECT ${columns} FROM vehicles WHERE owner_id = $1 OR $2 = 'admin' ORDER BY id`,
        [req.user.id, req.user.role]
    );
    res.json({ vehicles: result.rows });
});

router.get("/:id", async (req, res) => {
    const result = await pool.query(
        `SELECT ${columns} FROM vehicles WHERE id = $1 AND (owner_id = $2 OR $3 = 'admin')`,
        [vehicleId(req.params.id), req.user.id, req.user.role]
    );
    if (!result.rows[0]) throw httpError(404, "Vehicle not found");
    res.json({ vehicle: result.rows[0] });
});

router.patch("/:id", async (req, res) => {
    const data = req.body || {};
    const keys = Object.keys(data);
    if (!keys.length || keys.some(key => !["name", "model", "status"].includes(key))) {
        throw httpError(400, "Provide name, model, or status");
    }
    const name = text(data.name, "name", 100);
    const model = text(data.model, "model", 100);
    const status = text(data.status, "status", 20);
    if (status !== null && !["active", "inactive"].includes(status)) throw httpError(400, "Invalid status");
    const result = await pool.query(
        `UPDATE vehicles SET name = COALESCE($1, name), model = COALESCE($2, model),
         status = COALESCE($3, status), updated_at = CURRENT_TIMESTAMP
         WHERE id = $4 AND (owner_id = $5 OR $6 = 'admin') RETURNING ${columns}`,
        [name, model, status, vehicleId(req.params.id), req.user.id, req.user.role]
    );
    if (!result.rows[0]) throw httpError(404, "Vehicle not found");
    res.json({ vehicle: result.rows[0] });
});

module.exports = router;

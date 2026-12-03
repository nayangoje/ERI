const express = require("express");
const pool = require("../config/database");
const { httpError } = require("../utils/errors");
const { audit, transaction } = require("../services/audit");
const { positiveId } = require("../utils/inputs");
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
    return positiveId(value, "vehicle");
}

async function createVehicle(owner, vin, name, model) {
    try {
        return await transaction(async client => {
            const { rows } = await client.query(
                `INSERT INTO vehicles (owner_id, vin, name, model) VALUES ($1, $2, $3, $4) RETURNING ${columns}`,
                [owner, vin, name, model]
            );
            await audit(client, "vehicle.create", owner, "vehicle", rows[0].id);
            return rows[0];
        });
    } catch (error) {
        if (error.code === "23505") throw httpError(409, "Vehicle identifier already registered");
        throw error;
    }
}

router.post("/", async (req, res) => {
    const data = req.body || {};
    const vin = text(text(data.vin, "vin", 32, true).toUpperCase(), "vin", 32, true);
    const name = text(data.name, "name", 100);
    const model = text(data.model, "model", 100);
    const vehicle = await createVehicle(req.user.id, vin, name, model);
    res.status(201).json({ vehicle });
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
    const id = vehicleId(req.params.id);
    const vehicle = await transaction(async client => {
        const { rows } = await client.query(
            `UPDATE vehicles SET name = COALESCE($1, name), model = COALESCE($2, model),
             status = COALESCE($3, status), updated_at = CURRENT_TIMESTAMP
             WHERE id = $4 AND (owner_id = $5 OR $6 = 'admin') RETURNING ${columns}`,
            [name, model, status, id, req.user.id, req.user.role]
        );
        if (!rows.length) throw httpError(404, "Vehicle not found");
        await audit(client, "vehicle.update", req.user.id, "vehicle", id);
        return rows[0];
    });
    res.json({ vehicle });
});

module.exports = router;

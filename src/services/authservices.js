const pool = require("../config/database");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { httpError } = require("../utils/errors");
const { audit, transaction } = require("./audit");

function requiredText(value, name, maxLength) {
    if (typeof value !== "string" || !value.trim() || value.trim().length > maxLength) {
        throw httpError(400, `${name} is required and must be at most ${maxLength} characters`);
    }
    return value.trim();
}

async function register(data = {}) {
    const email = requiredText(data.email, "Email", 255).toLowerCase();
    const username = requiredText(data.username, "Username", 50);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw httpError(400, "Invalid email");
    if (typeof data.password !== "string" || data.password.length < 8 || Buffer.byteLength(data.password, "utf8") > 72) {
        throw httpError(400, "Password must be at least 8 characters and at most 72 UTF-8 bytes");
    }
    const hash = await bcrypt.hash(data.password, 10);
    try {
        const user = await transaction(async client => {
            const { rows } = await client.query(
                `INSERT INTO users (email, username, password_hash) VALUES ($1, $2, $3)
                 RETURNING id, email, username, role, is_active, created_at`,
                [email, username, hash]
            );
            await audit(client, "auth.register", rows[0].id, "user", rows[0].id);
            return rows[0];
        });
        return { message: "User registered successfully", user };
    } catch (error) {
        if (error.code === "23505") throw httpError(409, "Email or username already exists");
        throw error;
    }
}

async function login(data = {}) {
    if (typeof data.email !== "string" || typeof data.password !== "string" ||
        !data.email.trim() || !data.password || Buffer.byteLength(data.password, "utf8") > 72) {
        throw httpError(400, "Email and password are required");
    }
    const result = await pool.query("SELECT * FROM users WHERE lower(email) = $1", [data.email.trim().toLowerCase()]);
    const user = result.rows[0];
    if (!user || !user.is_active || !(await bcrypt.compare(data.password, user.password_hash))) {
        await audit(pool, "auth.login_failed");
        throw httpError(401, "Invalid email or password");
    }
    await audit(pool, "auth.login", user.id, "user", user.id);
    return jwt.sign({ userId: user.id }, process.env.JWT_SECRET, {
        expiresIn: process.env.JWT_EXPIRES_IN || "1h"
    });
}

module.exports = { register, login };

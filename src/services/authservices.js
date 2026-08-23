const pool = require("../config/database");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");


const register = async (userData) => {

    try {

        const { email, username, password } = userData;

        if (!email || !username || !password) {
            throw new Error("Email, username and password are required");
        }

        const existingUser = await pool.query(
            "SELECT id FROM users WHERE email = $1 OR username = $2",
            [email, username]
        );

        if (existingUser.rows.length > 0) {
            throw new Error("Email or username already exists");
        }

        const passwordHash = await bcrypt.hash(password, 10);

        const result = await pool.query(
            `INSERT INTO users
            (email, username, password_hash)
            VALUES ($1, $2, $3)
            RETURNING id, email, username, role, is_active, created_at`,
            [email, username, passwordHash]
        );

        return {
            message: "User registered successfully",
            user: result.rows[0]
        };

    } catch (error) {

        throw error;

    }
};


const login = async (loginData) => {

    try {

        const { email, password } = loginData;

        if (!email || !password) {
            throw new Error("Email and password are required");
        }

        const result = await pool.query(
            "SELECT * FROM users WHERE email = $1",
            [email]
        );

        if (result.rows.length === 0) {
            throw new Error("Invalid email or password");
        }

        const user = result.rows[0];

        if (!user.is_active) {
            throw new Error("User account is inactive");
        }

        const passwordMatch = await bcrypt.compare(
            password,
            user.password_hash
        );

        if (!passwordMatch) {
            throw new Error("Invalid email or password");
        }

        // Create JWT
        const token = jwt.sign(
            {
                userId: user.id,
                email: user.email,
                role: user.role
            },
            process.env.JWT_SECRET,
            {
                expiresIn: process.env.JWT_EXPIRES_IN || "1h"
            }
        );

        return {
            message: "Login successful",
            token
        };

    } catch (error) {

        throw error;

    }
};


module.exports = {
    register,
    login
};
const authService = require("../services/authservices");

async function register(req, res) {
    res.status(201).json(await authService.register(req.body));
}

async function login(req, res) {
    const token = await authService.login(req.body);
    res.cookie("token", token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        maxAge: 60 * 60 * 1000
    });
    res.json({ message: "Login successful", token });
}

function logout(req, res) {
    res.clearCookie("token", {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax"
    });
    res.json({ message: "Logged out" });
}

module.exports = { register, login, logout };

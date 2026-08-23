const authService = require("../services/authservices");


const register = async (req, res) => {

    try {

        const result = await authService.register(req.body);

        res.status(201).json(result);

    } catch (error) {

        res.status(400).json({
            message: error.message
        });

    }

};


const login = async (req, res) => {

    try {

        const result = await authService.login(req.body);

        // Store JWT in an HTTP-only cookie
        res.cookie("token", result.token, {
            httpOnly: true,
            secure: process.env.NODE_ENV === "production",
            sameSite: "lax",
            maxAge: 60 * 60 * 1000
        });

        res.status(200).json({
            message: "Login successful"
        });

    } catch (error) {

        res.status(401).json({
            message: error.message
        });

    }

};


module.exports = {
    register,
    login
};
require("dotenv").config();
const express = require("express");
const cookieParser = require("cookie-parser");
const authRoutes = require("./src/routes/auth.routes");
const vehicleRoutes = require("./src/routes/vehicle.routes");
const authenticate = require("./src/middleware/auth.middleware");
const { errorHandler } = require("./src/utils/errors");

if (!process.env.JWT_SECRET || process.env.JWT_SECRET === "replace-with-a-long-random-secret") {
    throw new Error("Set JWT_SECRET to a long random value");
}

const server = express();
server.use(express.json({ limit: "64kb" }));
server.use(cookieParser());
server.get("/health", (req, res) => res.json({ status: "ok" }));
server.use("/auth", authRoutes);
server.get("/users/me", authenticate, (req, res) => res.json({ user: req.user }));
server.use("/vehicles", authenticate, vehicleRoutes);
server.use((req, res) => res.status(404).json({ message: "Not found" }));
server.use(errorHandler);

const port = process.env.PORT || 3000;
server.listen(port, () => console.log(`Server listening on port ${port}`));

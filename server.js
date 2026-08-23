const express = require("express");
const cookieParser = require("cookie-parser");

const authRoutes = require("./src/routes/auth.routes");

require("dotenv").config();

const server = express();

const port = process.env.PORT;

server.use(express.json());
server.use(cookieParser());

server.use("/auth", authRoutes);

server.listen(port, () => {
    console.log("Server started...");
});
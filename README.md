# 🚀 ERI Backend
 
Backend API for the **ERI project**, built with Node.js, Express.js, PostgreSQL, Neon, bcrypt, and JWT-based authentication.
 
---
 
## 🛠️ Tech Stack
 
![Node.js](https://img.shields.io/badge/Node.js-24.x-green?logo=node.js)
![Express.js](https://img.shields.io/badge/Express.js-Backend-black?logo=express)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-Database-blue?logo=postgresql)
![Neon](https://img.shields.io/badge/Neon-PostgreSQL-brightgreen)
![JWT](https://img.shields.io/badge/JWT-Authentication-purple?logo=jsonwebtokens)
![bcrypt](https://img.shields.io/badge/bcrypt-Password%20Hashing-orange)
![Nodemon](https://img.shields.io/badge/Nodemon-Development-green?logo=nodemon)
 
### Technologies Used
 
- 🟢 **Node.js**
- 🚂 **Express.js**
- 🐘 **PostgreSQL**
- ☁️ **Neon PostgreSQL**
- 🔌 **pg**
- 🔐 **bcrypt**
- 🎟️ **JSON Web Token (JWT)**
- 🍪 **cookie-parser**
- 🔄 **Nodemon**
- 📮 **Postman**
---
 
## 📁 Project Structure
 
```text
ERI/
│
├── database/
│   └── schema.sql
│
├── src/
│   ├── config/
│   │   ├── database.js
│   │   └── setupDatabase.js
│   │
│   ├── controllers/
│   │   └── authcontroller.js
│   │
│   ├── middleware/
│   │   └── auth.middleware.js
│   │
│   ├── routes/
│   │   └── auth.routes.js
│   │
│   └── services/
│       └── authservices.js
│
├── .env.example
├── .gitignore
├── package.json
├── package-lock.json
├── server.js
└── README.md
```
 
---
 
## 🏗️ Backend Architecture
 
The backend follows a layered structure:
 
```text
Client
  │
  ▼
Routes
  │
  ▼
Controllers
  │
  ▼
Services
  │
  ▼
PostgreSQL
  │
  ▼
Neon
```
 
### Authentication Architecture
 
```text
             ┌───────────────┐
             │    Client     │
             └───────┬───────┘
                     │
                     ▼
             ┌───────────────┐
             │     Route     │
             └───────┬───────┘
                     │
                     ▼
             ┌───────────────┐
             │  Controller   │
             └───────┬───────┘
                     │
                     ▼
             ┌───────────────┐
             │    Service    │
             └───────┬───────┘
                     │
                     ▼
             ┌───────────────┐
             │ PostgreSQL    │
             │    / Neon     │
             └───────────────┘
```
 
---
 
## 🗄️ Database
 
The project uses PostgreSQL hosted on Neon.
 
The Node.js application connects to Neon using the `pg` package.
 
The connection string is stored securely inside the environment variables.
 
```text
DATABASE_URL
      │
      ▼
Node.js
      │
      ▼
pg Pool
      │
      ▼
Neon PostgreSQL
```
 
### 👤 Users Table
 
The current database contains a `users` table.
 
```sql
CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    email VARCHAR(255) NOT NULL UNIQUE,
    username VARCHAR(50) NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role VARCHAR(20) NOT NULL DEFAULT 'user',
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);
```
 
### User Fields
 
| Field | Description |
|---|---|
| `id` | Unique user ID |
| `email` | User email |
| `username` | Unique username |
| `password_hash` | Bcrypt hashed password |
| `role` | User role |
| `is_active` | Account status |
| `created_at` | Account creation time |
 
🔐 Passwords are never stored as plain text.
 
---
 
## 🔐 Authentication
 
The authentication system currently uses:
 
- 🔐 bcrypt for password hashing
- 🎟️ JWT for authentication
- 🍪 HTTP-only cookies for storing the JWT
- 🐘 PostgreSQL/Neon for user data
### 📝 Register API
 
**Endpoint**
 
```
POST /auth/register
```
 
**Request Body**
 
```json
{
    "email": "test@example.com",
    "username": "testuser",
    "password": "test123"
}
```
 
**Registration Flow**
 
```text
User
  │
  ▼
POST /auth/register
  │
  ▼
Validate input
  │
  ▼
Check existing user
  │
  ▼
Hash password with bcrypt
  │
  ▼
Save user in PostgreSQL
  │
  ▼
Return success response
```
 
**Example Response**
 
```json
{
    "message": "User registered successfully",
    "user": {
        "id": 1,
        "email": "test@example.com",
        "username": "testuser",
        "role": "user",
        "is_active": true
    }
}
```
 
### 🔑 Login API
 
**Endpoint**
 
```
POST /auth/login
```
 
**Request Body**
 
```json
{
    "email": "test@example.com",
    "password": "test123"
}
```
 
**Login Flow**
 
```text
Email + Password
       │
       ▼
Find User
       │
       ▼
Check Account
       │
       ▼
bcrypt.compare()
       │
       ▼
Password Correct?
       │
       ▼
Generate JWT
       │
       ▼
Store JWT in HTTP-only Cookie
       │
       ▼
Login Successful
```
 
**Example Response**
 
```json
{
    "message": "Login successful"
}
```
 
> The JWT is stored in an HTTP-only cookie instead of being returned in the JSON response.
 
---
 
## 🍪 JWT Cookie Authentication
 
After successful login, the backend creates a JWT and stores it in a cookie.
 
```
token = JWT
```
 
The cookie is configured using:
 
```js
res.cookie("token", result.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 60 * 60 * 1000
});
```
 
### Why HTTP-only?
 
The `HttpOnly` flag prevents JavaScript running in the browser from directly accessing the JWT cookie.
 
The browser handles the cookie automatically.
 
---
 
## 🛡️ Protected APIs
 
After login, the user does not need to send their email and password with every request.
 
Instead:
 
```text
Login
  │
  ▼
JWT generated
  │
  ▼
JWT stored in cookie
  │
  ▼
Protected API request
  │
  ▼
Browser sends cookie
  │
  ▼
JWT middleware
  │
  ▼
Verify JWT
  │
  ├── ❌ Invalid → 401 Unauthorized
  │
  └── ✅ Valid → Continue
```
 
---
 
## 📮 Testing with Postman
 
### Register
 
```
POST http://localhost:3000/auth/register
```
 
Body → raw → JSON
 
```json
{
    "email": "test@example.com",
    "username": "testuser",
    "password": "test123"
}
```
 
### Login
 
```
POST http://localhost:3000/auth/login
```
 
Body:
 
```json
{
    "email": "test@example.com",
    "password": "test123"
}
```
 
After successful login, Postman receives the JWT cookie.
 
---
 
## 🌐 Frontend Usage
 
Once the backend is deployed, the frontend communicates with the backend using the public API URL.
 
For example:
 
```
https://api.example.com
```
 
### Login from Frontend
 
```js
const response = await fetch(
    "https://api.example.com/auth/login",
    {
        method: "POST",
        headers: {
            "Content-Type": "application/json"
        },
        credentials: "include",
        body: JSON.stringify({
            email: "test@example.com",
            password: "test123"
        })
    }
);
 
const data = await response.json();
```
 
The important part is:
 
```
credentials: "include"
```
 
This allows the browser to include cookies with the request when the backend is configured for cross-origin credentials.
 
---
 
## ⚙️ Environment Variables
 
Create a `.env` file locally:
 
```
PORT=3000
 
DATABASE_URL=your_neon_database_url
 
JWT_SECRET=your_long_random_secret
 
JWT_EXPIRES_IN=1h
```
 
⚠️ **Never commit `.env`**
 
The following information must remain private:
 
- Database URL
- Database credentials
- JWT secret
- Production secrets
Use `.env.example` for sharing the required environment variable names.
 
### 📄 .env.example
 
```
PORT=3000
 
DATABASE_URL=your_neon_database_url
 
JWT_SECRET=your_jwt_secret
 
JWT_EXPIRES_IN=1h
```
 
---
 
## 📦 Installation
 
Clone the repository:
 
```bash
git clone <your-repository-url>
```
 
Enter the project:
 
```bash
cd ERI
```
 
Install dependencies:
 
```bash
npm install
```
 
---
 
## ▶️ Run the Server
 
### Development
 
```bash
npx nodemon server.js
```
 
Or if a development script is configured:
 
```bash
npm run dev
```
 
### Production
 
```bash
node server.js
```
 
---
 
## 🗄️ Database Setup
 
The database schema is located at:
 
```
database/schema.sql
```
 
The database setup script can be run using:
 
```bash
node src/config/setupDatabase.js
```
 
The application connects to the Neon PostgreSQL database using:
 
```
DATABASE_URL
```
 
---
 
## 📂 Important Files
 
| File | Purpose |
|---|---|
| `server.js` | Starts the Express server |
| `src/config/database.js` | PostgreSQL connection pool |
| `src/config/setupDatabase.js` | Database setup |
| `database/schema.sql` | Database schema |
| `src/routes/auth.routes.js` | Authentication routes |
| `src/controllers/authcontroller.js` | Request/response handling |
| `src/services/authservices.js` | Authentication business logic |
| `src/middleware/auth.middleware.js` | JWT authentication |
| `.env` | Local environment variables |
| `.env.example` | Environment variable template |
 
---
 
## 🔄 API Flow
 
### Register
 
```text
POST /auth/register
        │
        ▼
Auth Route
        │
        ▼
Auth Controller
        │
        ▼
Auth Service
        │
        ▼
bcrypt
        │
        ▼
PostgreSQL
        │
        ▼
Neon
```
 
### Login
 
```text
POST /auth/login
        │
        ▼
Auth Route
        │
        ▼
Auth Controller
        │
        ▼
Auth Service
        │
        ▼
Find User
        │
        ▼
bcrypt.compare()
        │
        ▼
jwt.sign()
        │
        ▼
HTTP-only Cookie
```
 
### Protected Request
 
```text
GET /protected-route
        │
        ▼
JWT Cookie
        │
        ▼
JWT Middleware
        │
        ▼
jwt.verify()
        │
        ▼
Controller
        │
        ▼
Response
```
 
---
 
## 🔒 Security
 
Current security measures include:
 
- 🔐 Password hashing with bcrypt
- 🚫 No plain-text passwords
- 🎟️ Signed JWT authentication
- 🍪 HTTP-only JWT cookie
- 🔑 Environment variables for secrets
- 🚫 `.env` excluded from Git
- 🛡️ JWT middleware for protected routes
- 🔎 Parameterized PostgreSQL queries
---
 
## 📌 Current Progress
 
### Authentication
 
- [x] Express server
- [x] PostgreSQL connection
- [x] Neon PostgreSQL integration
- [x] Users table
- [x] User registration
- [x] Input validation
- [x] Duplicate user checking
- [x] Password hashing with bcrypt
- [x] User login
- [x] Password verification
- [x] JWT generation
- [x] JWT stored in HTTP-only cookie
- [x] Cookie parsing
### Coming Next
 
- [ ] JWT authentication middleware
- [ ] Protected routes
- [ ] Logout
- [ ] Role-based authorization
- [ ] User profile APIs
- [ ] Vehicle APIs
- [ ] Telemetry APIs
- [ ] Centralized error handling
- [ ] Automated tests
- [ ] CORS configuration
- [ ] Backend deployment
- [ ] API documentation
---
 
## 🚀 Future Architecture
 
```text
                    ┌───────────────┐
                    │   Frontend    │
                    └───────┬───────┘
                            │
                            │ HTTPS
                            ▼
                    ┌───────────────┐
                    │ Express API   │
                    │   Backend     │
                    └───────┬───────┘
                            │
                            │ pg
                            ▼
                    ┌───────────────┐
                    │     Neon      │
                    │  PostgreSQL   │
                    └───────────────┘
```
 
---
 
## 👨‍💻 Development
 
This project is currently under active development.
 
The backend is being built using a modular structure with separate:
 
- Routes
- Controllers
- Services
- Middleware
- Database configuration
This structure will make it easier to add additional APIs and authentication features as the project grows.
 

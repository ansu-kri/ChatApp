# Chatty backend

The backend is an Express API backed by MongoDB. It also attaches authenticated WebSocket endpoints for live chat, presence, group events, and WebRTC call signaling. Uploaded files are stored under <code>private_uploads</code> and served only after access checks.

For the full application overview, route table, database notes, security details, and end-to-end setup, see the [root README](../README.md).

## Local development

Create <code>backend/.env</code> with a MongoDB connection string and JWT secret. For example:

~~~dotenv
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/chatty
JWT_SECRET=replace-with-a-long-random-secret
FRONTEND_URL=http://localhost:5173
CLIENT_URL=http://localhost:5173
~~~

<code>MONGO_URL</code> is also accepted in place of <code>MONGO_URI</code>, and <code>FASTAPI_JWT_SECRET</code> is accepted in place of <code>JWT_SECRET</code>. Optional <code>TURN_URLS</code> and <code>TURN_SHARED_SECRET</code> configure TURN credentials for calls.

Install dependencies and start the development server:

~~~bash
npm ci
npm run dev
~~~

The default port is <code>5000</code>; <code>GET /health</code> is the health check. Run <code>npm start</code> for the non-watch server process and <code>npm test</code> for the backend JWT and Bearer middleware tests.

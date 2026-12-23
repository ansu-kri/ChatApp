# Chatty

<p align="center"><strong>A full-stack real-time messaging app built with React, TypeScript, Node.js, Express, and MongoDB.</strong></p>
<p align="center">
<img alt="React" src="https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=black">
<img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-6-3178C6?logo=typescript&logoColor=white">
<img alt="Vite" src="https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white">
<img alt="Node.js" src="https://img.shields.io/badge/Node.js-20-339933?logo=nodedotjs&logoColor=white">
<img alt="Express" src="https://img.shields.io/badge/Express-5-000000?logo=express&logoColor=white">
<img alt="MongoDB" src="https://img.shields.io/badge/MongoDB-Mongoose-47A248?logo=mongodb&logoColor=white">
<img alt="Tailwind CSS" src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white">
<img alt="WebSocket" src="https://img.shields.io/badge/Real--time-WebSocket-333333">
</p>

Chatty brings direct and group conversations, live presence, notifications, media sharing, and browser-based audio/video calls into one responsive web application. The repository contains a React client and an Express API that share MongoDB and use authenticated WebSockets for real-time events.

## Project overview

Chatty gives users one place to coordinate private and group conversations. Users can create an account, find other users, start one-to-one chats, create groups, share messages and supported media, and make calls from the chat interface.

The frontend is a single-page application. REST endpoints handle account, conversation, group, notification, upload, and call-history operations. A separate WebSocket connection carries live chat, typing, presence, notification, and WebRTC signaling events.

## Key features

- Signup and login with validated forms and protected chat access.
- Direct conversations with message history, editing, deletion, unread counts, and seen updates.
- Group creation, member management, group messages, and membership updates.
- Live online/offline presence, last-seen activity, and typing indicators.
- In-app notification center, read/clear actions, and browser notifications when permission is granted and the app is not focused.
- Attachments and avatars uploaded to the backend, with upload progress and authenticated media access.
- Voice message recording and speech-to-text controls using browser media APIs.
- One-to-one audio and video calls using WebRTC, with WebSocket signaling, call controls, and call history.
- Light and dark themes with persisted preference and system-preference support.
- Responsive chat layout for narrower screens.

## Technology stack

### Frontend

| Area | Technologies |
| --- | --- |
| UI | React 18, TypeScript 6, Vite 8 |
| Routing | React Router |
| State and server data | Redux Toolkit, React Redux, RTK Query |
| Styling and interaction | Tailwind CSS 4, Chakra UI, Framer Motion |
| Forms and validation | React Hook Form, Zod |
| Real-time and calling | Browser WebSocket API, WebRTC |
| Utilities | Lucide React, React Icons, Emoji Mart, React Hot Toast |

### Backend

| Area | Technologies |
| --- | --- |
| Runtime and HTTP | Node.js, Express 5 |
| Persistence | MongoDB, Mongoose connection and MongoDB collection operations |
| Authentication | JSON Web Tokens (<code>jsonwebtoken</code>), <code>bcryptjs</code> password hashing |
| Real-time transport | <code>ws</code> WebSocket server |
| Uploads | Multer memory parsing and authenticated local file storage |
| Configuration and diagnostics | dotenv, Winston |

The repository contains additional packages and older integration code. The tables above describe the implementation currently mounted and used by the application.

## System architecture

~~~mermaid
flowchart LR
    U[Browser] -->|React UI and RTK Query| FE[Frontend: React + TypeScript + Vite]
    FE -->|REST /api/* with Bearer JWT| API[Express API]
    FE <-->|Authenticated WebSocket| WS[WebSocket handlers]
    FE <-->|WebRTC media stream| PEER[Other browser]
    WS -->|Call signaling, chat, presence| FE
    API --> DB[(MongoDB)]
    WS --> DB
    API -->|Private media files| FS[(backend/private_uploads)]
    API -->|ICE server configuration| FE
~~~

REST and WebSocket requests use the same backend origin. The client reads that origin from <code>VITE_API_BASE_URL</code>. WebRTC carries audio/video between browsers; the backend relays signaling messages and provides STUN configuration plus optional TURN credentials.

## Application workflow

1. A visitor signs up or logs in. The backend validates credentials, stores a bcrypt hash for new accounts, and returns a signed access token.
2. The client stores the token and Redux authentication state, then opens the protected <code>/chat</code> route.
3. RTK Query sends authenticated REST requests to load the profile, users, conversations, groups, messages, and notifications.
4. The client opens an authenticated private WebSocket and, when a group is selected, a group WebSocket. The server validates the token and verifies group membership before joining the connection.
5. REST mutations update durable records; WebSocket events update active clients with messages, presence, typing, notifications, and call signaling.
6. Media uploads are written to backend storage and returned as protected media URLs. The API checks that the requesting account belongs to the related message/group or owns the profile reference before serving a file.

## Project structure

~~~text
.
├── README.md
├── backend/
│   ├── server.js
│   ├── Dockerfile
│   ├── tests/
│   └── src/
│       ├── app.js
│       ├── routes/
│       ├── controllers/
│       ├── middleware/
│       ├── models/
│       ├── services/
│       ├── websocket/
│       └── lib/
└── frontend/
    ├── .env.example
    ├── package.json
    └── src/
        ├── App.tsx
        ├── Routes/
        ├── pages/
        ├── components/
        ├── app/
        ├── socket/
        └── assets/
~~~

## Database design and integration

The backend connects to MongoDB through Mongoose, then uses MongoDB collection operations for the active API and WebSocket workflows. Documents use MongoDB identifiers and timestamps where applicable; relationship checks are performed in controller and WebSocket logic.

| Collection | Purpose |
| --- | --- |
| <code>users</code> | Account details, profile fields, online state, and last-seen time |
| <code>direct_conversations</code> | Direct conversation records |
| <code>messages</code> | Direct messages and message delivery/read state |
| <code>groups</code> | Group metadata, membership, and admin information |
| <code>group_messages</code> | Group message history |
| <code>uploads</code> | Media metadata, owner, purpose, and local file path |
| <code>notifications</code> | Per-user chat and group notification records |
| <code>calls</code> | Call participants, status, timestamps, and duration |

The <code>backend/src/models</code> directory also defines Mongoose schemas for <code>User</code>, <code>Message</code>, and <code>Channel</code>. The currently mounted controllers use collection-based documents, so those schema files are not a complete schema diagram for every active collection.

## API documentation

All endpoints are relative to the backend origin. Unless marked **Public**, send <code>Authorization: Bearer &lt;access_token&gt;</code>.

| Method | Endpoint | Access | Purpose |
| --- | --- | --- | --- |
| GET | <code>/health</code> | Public | Health check |
| POST | <code>/api/auth/signup</code> | Public | Create an account |
| POST | <code>/api/auth/login</code> | Public | Authenticate and issue a token |
| POST | <code>/api/auth/logout</code> | Bearer | Update offline/last-seen state |
| GET | <code>/api/user</code> | Bearer | List users and conversation summaries |
| GET | <code>/api/user/conversations</code> | Bearer | List direct conversations |
| GET | <code>/api/user/me</code> | Bearer | Get the current profile |
| PATCH | <code>/api/user/me</code> | Bearer | Update name, email, or avatar |
| POST | <code>/api/messages/conversations</code> | Bearer | Start or retrieve a direct conversation |
| GET | <code>/api/messages/:senderId/:receiverId</code> | Bearer | Load direct message history |
| PATCH | <code>/api/messages/read-all</code> | Bearer | Mark direct messages read |
| PUT | <code>/api/messages/edit/:message_id</code> | Bearer | Edit an owned message |
| DELETE | <code>/api/messages/delete/:message_id</code> | Bearer | Delete an owned message |
| POST | <code>/api/group/create</code> | Bearer | Create a group |
| GET | <code>/api/group/user/:user_id</code> | Bearer | List groups for a user |
| GET | <code>/api/group/messages/:groupId</code> | Bearer | Load group message history |
| POST | <code>/api/group/:group_id/messages</code> | Bearer | Send a group message |
| POST | <code>/api/group/:group_id/members</code> | Bearer | Add group members |
| DELETE | <code>/api/group/:group_id/members/me</code> | Bearer | Leave a group |
| DELETE | <code>/api/group/:group_id/members/:member_id</code> | Bearer | Remove a group member |
| DELETE | <code>/api/group/:group_id</code> | Bearer | Delete a group |
| GET | <code>/api/notifications</code> | Bearer | List notifications |
| PATCH | <code>/api/notifications/read-all</code> | Bearer | Mark notifications read |
| PATCH | <code>/api/notifications/group/:group_id/read</code> | Bearer | Mark a group's notifications read |
| PATCH | <code>/api/notifications/:notification_id/read</code> | Bearer | Mark one notification read |
| DELETE | <code>/api/notifications</code> | Bearer | Clear notifications |
| POST | <code>/api/upload/</code> | Bearer | Upload one multipart <code>file</code> |
| GET | <code>/api/upload/media/:media_id</code> | Bearer | Fetch authorized media |
| GET | <code>/api/calls/history</code> | Bearer | Get recent call history |
| GET | <code>/api/calls/ice-servers</code> | Bearer | Get STUN and optional TURN configuration |

### WebSocket endpoints

- <code>ws(s)://&lt;backend-origin&gt;/ws/chat?token=&lt;access_token&gt;</code> — private messages, typing, presence, read/seen updates, notifications, and call signaling.
- <code>ws(s)://&lt;backend-origin&gt;/ws/group/&lt;group_id&gt;?token=&lt;access_token&gt;</code> — group messages and typing events; membership is checked during connection authorization.

Call media uses browser WebRTC APIs. The WebSocket transports signaling such as offers, answers, and ICE candidates; it does not carry the audio/video stream.

## Authentication and security

- Passwords are hashed with <code>bcryptjs</code> before storage.
- Access tokens use HS256 and a seven-day lifetime.
- Protected API routes verify Bearer tokens. WebSocket connections validate the supplied token before becoming active.
- Group WebSocket access and protected media delivery include membership and ownership checks.
- Upload handling enforces a 25 MB request limit, checks media signatures, and limits profile/group avatars to 5 MB.
- CORS accepts local development origins and optional <code>FRONTEND_URL</code>/<code>CLIENT_URL</code> values.
- Express centralizes handling for malformed JSON, invalid uploads, application errors, unknown routes, and unexpected server errors.

## Screenshots and application preview

No application screenshot is currently checked into the repository. The existing <code>frontend/src/assets/hero.png</code> is decorative artwork, not a capture of the product UI. Add current screenshots under a documentation or <code>frontend/public</code> image path and link them here when available.

## Installation and setup

### Prerequisites

- Node.js and npm versions compatible with the dependencies in the lockfiles.
- A reachable MongoDB deployment or local MongoDB instance.
- Optional TURN service credentials if calls need TURN relaying in addition to the default STUN server.

### Configure the backend

From the repository root, create <code>backend/.env</code> with your own values:

~~~dotenv
PORT=5000
MONGO_URI=mongodb://127.0.0.1:27017/chatty
DATABASE_NAME=chatty
JWT_SECRET=replace-with-a-long-random-secret
FRONTEND_URL=http://localhost:5173
CLIENT_URL=http://localhost:5173
~~~

Use either <code>MONGO_URI</code> or <code>MONGO_URL</code>. Use either <code>JWT_SECRET</code> or <code>FASTAPI_JWT_SECRET</code>; <code>JWT_SECRET</code> is the straightforward choice for a new local setup. Keep secrets out of source control.

### Configure the frontend

The frontend includes <code>.env.example</code> with the local API default. Copy it to <code>.env.local</code> if you need to change the backend origin:

~~~dotenv
VITE_API_BASE_URL=http://127.0.0.1:5000
~~~

Only put browser-safe configuration in Vite variables. Backend secrets belong in <code>backend/.env</code>.

## Run frontend and backend

Open two terminals from the repository root.

**Terminal 1 — backend**

~~~bash
cd backend
npm ci
npm run dev
~~~

The API listens on <code>http://localhost:5000</code> by default. Check <code>http://localhost:5000/health</code>.

**Terminal 2 — frontend**

~~~bash
cd frontend
npm ci
npm run dev
~~~

Vite prints the local frontend URL when it starts (normally <code>http://localhost:5173</code>). Create an account at <code>/signup</code>, then use the chat at <code>/chat</code>.

For a production frontend bundle, run <code>npm run build</code> from <code>frontend</code>. The backend also has <code>npm start</code> for a non-watch server process and includes a Dockerfile.

## Environment variables

| Variable | Required | Description |
| --- | --- | --- |
| <code>PORT</code> | No | Backend port; defaults to <code>5000</code>. |
| <code>MONGO_URI</code> or <code>MONGO_URL</code> | Yes, one | MongoDB connection string. |
| <code>DATABASE_NAME</code> | No | Explicit MongoDB database name. |
| <code>JWT_SECRET</code> or <code>FASTAPI_JWT_SECRET</code> | Yes, one | HS256 signing and verification secret. |
| <code>FRONTEND_URL</code> | No | Additional allowed browser origin for CORS. |
| <code>CLIENT_URL</code> | No | Additional allowed browser origin for CORS. |
| <code>VITE_API_BASE_URL</code> | No | Frontend API origin; defaults to <code>http://127.0.0.1:5000</code>. |
| <code>TURN_URLS</code> | No | Comma-separated TURN URLs; used with <code>TURN_SHARED_SECRET</code>. |
| <code>TURN_SHARED_SECRET</code> | No | Shared secret used to generate time-limited TURN credentials. |

The backend has a built-in Google STUN server configuration. TURN variables are only needed when you provide a TURN service.

## Testing and quality checks

The backend contains Node.js test-runner tests for JWT token creation/verification and Bearer middleware:

~~~bash
cd backend
npm test
~~~

The frontend does not currently define an automated test script. Its available checks are:

~~~bash
cd frontend
npm run lint
npm run build
~~~

## Future improvements

Potential next steps, separate from current functionality:

- Add frontend component and end-to-end tests for authentication, messaging, groups, uploads, and calls.
- Publish an OpenAPI or equivalent API reference with request/response examples.
- Add documented pagination and retention policies for conversation and notification history.
- Add deployment configuration and operational guidance for MongoDB, persistent uploads, and TURN infrastructure.
- Add product screenshots and a short walkthrough video.

## Author

**Author:** Repository owner

**GitHub profile:** Add the maintainer's public profile link here.

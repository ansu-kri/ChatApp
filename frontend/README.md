# Chatty frontend

The frontend is the React and TypeScript single-page client for Chatty. It uses Vite, React Router, Redux Toolkit/RTK Query, Tailwind CSS, and browser WebSocket/WebRTC APIs.

For the full project overview, system architecture, API reference, environment setup, and backend instructions, see the [root README](../README.md).

## Local development

1. Install Node.js and npm versions compatible with the package lockfile.
2. Set <code>VITE_API_BASE_URL</code> in <code>.env.local</code> if the backend is not at <code>http://127.0.0.1:5000</code>. The repository's <code>.env.example</code> contains this default.
3. Install and run the app:

~~~bash
npm ci
npm run dev
~~~

Run <code>npm run lint</code> for ESLint or <code>npm run build</code> for the TypeScript and Vite production build.

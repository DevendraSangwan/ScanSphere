# ScanSphere

AI-powered universal information sharing platform built with MERN.

## Run locally

1. Copy `server/.env.example` to `server/.env`, then set a valid MongoDB URI, a unique JWT secret of at least 32 characters, and a Gemini API key.
2. Install and start the API:

   ```bash
   cd server
   npm install
   npm start
   ```

3. Install and start the React app:

   ```bash
   cd client
   npm install
   npm run dev
   ```

The client runs at `http://localhost:5173` and the API at `http://localhost:5000`.

## Features

- JWT authentication
- Dynamic public and password-protected pages
- AI page generation, including interactive forms with short/long text, email, phone, number, date, dropdown, and checkbox fields
- PDF and text AI extraction
- Prompt-to-PDF generation with a saved QR code and PDF download
- Clickable links and uploaded JPG, PNG, WEBP, or GIF images in page content (2 MB per image, 8 MB per page)
- Dynamic QR codes
- Standalone QR generation for website links and uploaded PDFs, with public or password-protected access, saved to the account dashboard
- Owner-only form responses with CSV export
- Uploaded and AI-generated PDFs are served from `server/uploads` by default; set `UPLOAD_DIR` to persistent storage on deployments
- Scan event analytics
- Expiry and scan-limit controls

## Deploy with Docker

The project ships as one web service: the Express API serves the built React app, and PDF uploads use a persistent volume. Docker Compose also starts a private MongoDB container for a self-contained deployment.

1. Copy `.env.deploy.example` to `.env`.
2. Set `JWT_SECRET` to a unique random value of at least 32 characters (for example, generate one with `openssl rand -base64 48`). For AI features, set `GEMINI_API_KEY`.
3. Start the app:

   ```bash
   docker compose up --build -d
   ```

4. Open `http://localhost:5000` on the computer. For QR scans from phones on the same Wi-Fi, open the app using the computer's LAN IP (for example, `http://192.168.1.7:5000`) before creating QR codes; localhost is only reachable on that computer. Allow port `5000` in the computer firewall.

For a public deployment, point an HTTPS-enabled host/reverse proxy at port `5000`; keep `/data/uploads` on persistent storage and use a managed MongoDB URI if the platform does not provide persistent container volumes. Set `TRUST_PROXY=true` only when running behind a trusted reverse proxy.

The API and frontend use the same origin in the production image, so generated links use the deployed host instead of `localhost`. Public QR codes open directly; password-protected QR codes always require the owner's password and cannot be bypassed by choosing another phone or network. Use Public mode when no password should be required. A deployed HTTPS URL works on phones over Wi-Fi or mobile data.

AI-created PDFs are generated from the prompt, stored with the QR code, and downloadable. AI forms become interactive after the page is published; their responses are visible only to the page owner. The AI key is required for generation. AI-generated content should be reviewed before publishing, especially for factual material.

Password-protected pages and PDF QR codes use hashed passwords, rate-limited password checks, and short-lived access tokens. The QR destination only opens after the password succeeds.

Link blocks accept `http`, `https`, `mailto`, and `tel` URLs.

The QR Generator accepts `http` and `https` links directly. PDF uploads are limited to 7 MB and stored on the API server so their QR codes can open the document on another device. For deployments, configure `UPLOAD_DIR` to persistent storage and set the client's `VITE_API_URL` to the public API origin.

To scan QR codes from the client dev server on a phone on the same Wi-Fi, set `VITE_PUBLIC_URL` to the laptop's LAN address and `VITE_API_URL` to that address on port `5000`. The client dev server binds to LAN interfaces; restart it after changing these values. The phone and laptop must be on the same network, and the firewall must allow ports `5173` and `5000`.
# ScanSphere

# DocPilot

An AI-powered, real-time collaborative rich-text document editor with an integrated conversational AI & research chatbot, role-based access control, and local `.DOCX` / `.PDF` export.

- **Frontend:** React, Vite, TipTap (TextStyle, Color, FontFamily, Table, Image, Custom Shapes), `docx`, `jspdf`, Zod
- **Backend:** Node.js, Express, WebSockets (`ws`), MongoDB (Mongoose), JWT in httpOnly cookie, bcrypt
- **AI & Research Engine:** Works out-of-the-box with zero API keys using a built-in research & command engine, or connects to **Groq (Free Tier, no credit card)**, OpenAI, or Anthropic when an API key is configured.

## Quick Start

You need **Node 18+** and a **MongoDB running locally** at `mongodb://127.0.0.1:27017` (or start one with `docker compose up -d`).

```bash
npm run setup     # installs backend & frontend packages and creates backend/.env
npm run dev       # starts backend (port 4000 + WebSocket) and frontend (port 5173)
```

Open **http://localhost:5173**, register an account, and start collaborating.

## GitHub and Vercel Security

Never commit `.env` files or credentials. The repository ignores local environment files and build dependencies. Configure production secrets in the Vercel project or your backend hosting provider instead.

The Vercel configuration builds the React frontend. Deploy the Express backend separately (or adapt it to Vercel serverless functions), set `VITE_API_URL` to the public HTTPS backend URL at build time, and set these backend variables in the backend hosting environment:

- `NODE_ENV=production`
- `MONGODB_URI`
- `JWT_SECRET` (at least 32 random characters)
- `CLIENT_ORIGINS` (exact HTTPS Vercel frontend origins)
- `COOKIE_SAMESITE=lax` or `none` only when cross-site cookies are required
- `TRUST_PROXY=1` only when behind a trusted reverse proxy
- Provider key: `GROQ_API_KEY`, `OPENAI_API_KEY`, or `ANTHROPIC_API_KEY`

Rotate every key that was previously written to `backend/.env` or committed to Git. Deleting a secret from a file is not sufficient; it must be revoked and replaced at the provider.

## Enabling Free Real AI (Groq — No Credit Card Required)

1. Get a free API key at **https://console.groq.com/keys**.
2. Open `backend/.env` and paste your key:
   ```env
   AI_PROVIDER=groq
   GROQ_API_KEY=gsk_your_free_groq_key_here
   AI_MODEL=openai/gpt-oss-120b
   ```
3. Restart `npm run dev`.

## Features Included

1. **Conversational AI Chatbot & Research Assistant (`Chat & Edit` / `Research & Draft`):**
   - Ask questions about your document or chat naturally.
   - Switch to **Research & Draft** (or type *"Research quantum computing"*) to generate structured sections and insert them directly into your document.
   - Control formatting via chat: *"change font to Times New Roman for all text"*, *"make the heading blue"*, *"insert a 3x4 table"*, *"add a red circle"*, *"center this"*.
2. **Real-Time Collaboration via WebSockets (`/ws/collab`) & Admin Access Control:**
   - Live presence avatars show active collaborators on the same document.
   - Real-time document edits broadcast immediately across all connected editors and viewers.
   - **Admin Access Control (`Share & Access`):** Document owners (`admin`) can invite collaborators by email with **`editor`** or **`viewer`** permissions, change roles live, revoke access, or copy one-click **Localhost** and **LAN** shareable links (`Join Link / Code`).
3. **Typography, Color & Local Computer Export (`.DOCX` / `.PDF`):**
   - Toolbar & AI controls for **Font Family** (`Times New Roman`, `Georgia`, `Arial`, `Courier New`, `Public Sans`, `Newsreader`, `Inter`, `Roboto`) and **Text Color** (full color picker + quick swatches).
   - Click **Save .DOCX** or **Save .PDF** in the toolbar to download your formatted document directly to your computer.

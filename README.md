# Equipment Tracker

A full-stack app for managing and monitoring equipment from one dashboard. You can add, view, edit and delete equipment, and change its status. When anyone changes something, **every connected user and browser tab updates instantly** over WebSockets, with no refresh needed.

| Layer     | Tech                                                                       |
| --------- | -------------------------------------------------------------------------- |
| Frontend  | Angular 22 (standalone components, signals), Angular Material, Tailwind 4  |
| Backend   | Node.js, Express 5, Socket.IO 4                                            |
| Database  | MongoDB 8 (Mongoose)                                                       |
| Auth      | JWT (bcrypt-hashed passwords)                                              |
| Dev env   | Docker Compose (hot reload); production-like stack with nginx              |

## Quick start (Docker)

```bash
docker compose up --build
```

- App: http://localhost:4200. Create an account on the sign-up page.
- API docs (Swagger): http://localhost:4000/api/docs
- MongoDB: `localhost:27018`. It uses this port so it doesn't clash with a local MongoDB.

Edits to `backend/` and `frontend/` reload automatically inside the containers.

**Production-like stack** (optimized build served by nginx on a single origin):

```bash
cp .env.example .env          # set JWT_SECRET (see the file for a generator command)
docker compose -f docker-compose.prod.yml up --build -d
# → http://localhost:8080
```

## Running without Docker

Requires Node 20+ and a MongoDB on `localhost:27017`.

```bash
# backend
cd backend
cp .env.example .env          # set JWT_SECRET
npm install
npm run dev                   # http://localhost:4000

# frontend (second terminal)
cd frontend
npm install
npm start                     # http://localhost:4200 (proxies /api and /socket.io to :4000)
```

## Deploying (Vercel + Render + MongoDB Atlas)

Vercel serves static sites and short-lived functions, so it can't keep Socket.IO connections open. The app is therefore split across three hosts:

| Part                     | Host                                | Config                       |
| ------------------------ | ----------------------------------- | ---------------------------- |
| Angular frontend         | Vercel                              | `frontend/vercel.json`       |
| Express + Socket.IO API  | Render (free web service)           | `render.yaml` (Blueprint)    |
| Database                 | MongoDB Atlas (free M0 cluster)     | connection string in Render  |

1. **MongoDB Atlas:** create a free cluster and a database user. Under *Network Access* allow `0.0.0.0/0` (Render's free tier has no fixed IPs). Copy the connection string and add a database name, for example `.../equipment_tracker?retryWrites=true&w=majority`.
2. **Render:** *New → Blueprint* and pick this repo. When asked, set `MONGO_URI` to the Atlas string, and `CLIENT_ORIGIN` to the Vercel URL from step 3 (put a placeholder for now and update it after). `JWT_SECRET` is generated for you. When it's live, `https://<service>.onrender.com/api/health` returns `{"status":"ok"}`.
3. **Vercel:** *Add New → Project*, import this repo, set **Root Directory** to `frontend`, and add the environment variable `API_ORIGIN=https://<service>.onrender.com`. The build (`npm run build:vercel`) writes that origin into the bundle, and `vercel.json` handles the build command, output folder and SPA routing.
4. Back in Render, set `CLIENT_ORIGIN` to the Vercel URL (for example `https://equipment-tracker.vercel.app`). Render redeploys on its own. Several origins can be listed, separated by commas.

Pushing to `main` redeploys both. Free Render instances sleep after about 15 minutes idle, so the first request after that takes around 50 seconds.

## Seeing real-time sync

1. Sign in, then open the dashboard in **two tabs**, or in a normal and a private window signed in as two different users.
2. Change an item's status from the dropdown in one tab.
3. The other tab updates immediately: the row, the summary counts and the sidebar counts. A toast also appears, such as *"Bob set 'Forklift' to Maintenance"*.

The **Live** badge in the top bar shows the socket state (Live, Reconnecting…, Offline).

**Connection recovery:**
- After a network drop or server restart, Socket.IO reconnects with exponential backoff (1 s up to 10 s). An attempt that stalls is abandoned after 5 s.
- If the server disconnects the client on purpose, Socket.IO doesn't retry, so the app reconnects itself while the session is still valid.
- After any reconnect the list is re-fetched, because events sent while offline aren't replayed.

All of this is covered by browser tests in `frontend/e2e/realtime.e2e.ts`.

## How it works

```
 Browser tab ──HTTP (JWT)──▶ Express API ──▶ MongoDB
      ▲                           │
      └──── Socket.IO (JWT) ◀─────┘  emits equipmentCreated | equipmentUpdated | equipmentDeleted to every client
```

- **One store on the client.** `EquipmentService` holds all equipment in Angular signals, and every page reads from it. Two sources update it: the tab's own HTTP responses (instant feedback) and socket events (changes from anywhere else). Updates are idempotent upserts by `_id`, and the newest `updatedAt` wins, so duplicate or out-of-order events can't corrupt state.
- **Echo detection.** Each tab sends a random `X-Client-Id` header. The server includes it in the event, so the tab that made a change doesn't toast its own action.
- **Concurrent edits.** If someone saves an item while you're editing it, the edit page warns you and offers **Load latest**.
- **Cross-tab sessions.** Signing in or out in one tab applies to every tab.

### Real-time event contract

| Event               | Payload                              | Sent after                    |
| ------------------- | ------------------------------------ | ----------------------------- |
| `equipmentCreated` | `{ record, by, clientId }`           | `POST /api/equipment`         |
| `equipmentUpdated` | `{ record, by, clientId }`           | `PUT /:id`, `PATCH /:id/status` |
| `equipmentDeleted` | `{ id, name, by, clientId }`         | `DELETE /:id`                 |

`by` is `{ id, name }` of the user who made the change.

## API

All `/api/equipment` routes require `Authorization: Bearer <jwt>`. The full interactive docs are at `/api/docs`.

| Method | Path                          | Description                                     |
| ------ | ----------------------------- | ----------------------------------------------- |
| POST   | `/api/auth/register`          | Create an account → `{ token, user }`           |
| POST   | `/api/auth/login`             | Sign in → `{ token, user }`                     |
| GET    | `/api/auth/me`                | Current user                                    |
| POST   | `/api/auth/logout`            | Sign out: revokes this token on the server (204) |
| GET    | `/api/equipment`              | List (`?status=`, `?type=`, `?search=`)         |
| GET    | `/api/equipment/:id`          | Details                                         |
| POST   | `/api/equipment`              | Create `{ name, type, status }`                 |
| PUT    | `/api/equipment/:id`          | Edit `{ name, type, status }`                   |
| PATCH  | `/api/equipment/:id/status`   | Change status `{ status }`                      |
| DELETE | `/api/equipment/:id`          | Delete (204)                                    |
| GET    | `/api/health`                 | Health and DB status (503 if the DB is down)    |

`status` is one of `Available`, `In Use` or `Maintenance`. Errors use the envelope `{ success: false, message, errors?: [{ field, message }] }`.

## Security

- JWT auth on every equipment endpoint **and** on the WebSocket handshake. A socket is disconnected when its token expires.
- Logout really ends the session: the token's ID is put on a server-side denylist, which a TTL index clears automatically once the token would have expired. A copied token stops working, and that session's live sockets are disconnected. The user's other devices stay signed in.
- Passwords are hashed with bcrypt (12 rounds). Login returns the same error message, after the same amount of work, for an unknown email and a wrong password, so attackers can't find out which accounts exist.
- `helmet` security headers, strict CORS allow-list, 100 kB body limit.
- Rate limiting: 300 requests per minute per IP on the API, and 20 failed sign-in attempts per 15 minutes.
- Input is validated on both client and server. Query filters are escaped before they're used in a regex (prevents regex injection and ReDoS), and only plain strings are accepted.
- In production the server won't start without a strong `JWT_SECRET`. Only nginx is exposed by the production compose file.
- Login redirects accept only in-app paths, which blocks open redirects.

## Tests

```bash
cd backend  && npm test       # 36 tests: DB layer (schemas, validation, indexes, CRUD) + API + auth + Socket.IO
cd frontend && npm test       # unit: store behaviour for real-time events, date conversion
cd frontend && npm run e2e    # browser: full CRUD, errors/loading, real-time sync across users and tabs
```

All three need MongoDB on `localhost:27017`, and each uses its own throwaway database. The browser tests start their own API (port 4101) and dev server (port 4300) and drive the installed Microsoft Edge. Set `PW_CHANNEL=chrome` to use Chrome instead.

## Database

- **Collections:** `equipment` (name, type, status, timestamps) and `users` (name, email, bcrypt hash, timestamps).
- **Validation in two layers:** the Mongoose schemas validate everything the app writes. Each collection also has a strict MongoDB `$jsonSchema` validator, applied on every start, so bad data is rejected even when it's written from outside the app (for example `mongosh` or scripts). Both layers are built from the same limits.
- **Indexes:** `{ createdAt: -1 }` for the dashboard list, `{ status: 1, createdAt: -1 }` for status filters, and a unique `{ email: 1 }` for accounts and login lookups. A test checks the query plans to confirm these indexes are actually used.
- **Connection:** the first connection is retried with backoff, so the API can start before MongoDB. Query filters are sanitized against `$`-operator injection.
- **Demo data:** run `cd backend && npm run seed` to add a demo account (`demo@example.com` / `demo12345`) and sample equipment. Add `-- --reset` to wipe and reseed. The script refuses to run in production.

## Project structure

```
backend/src
  config/        env + DB connection
  routes/        Express routers (with OpenAPI annotations)
  controllers/   HTTP ↔ service glue
  services/      business logic (emits socket events)
  middleware/    auth, validation, rate limits, errors
  models/        Mongoose schemas
  sockets/       Socket.IO server + emitter
frontend/src/app
  core/          auth, socket, interceptor, guards
  features/      auth pages, equipment pages/components/service
  layout/        navbar, sidebar, shell
  shared/        dialogs, empty state, spinner
```

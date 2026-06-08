# instantdbmyadmin

A phpMyAdmin-style admin UI to browse and CRUD any [InstantDB](https://www.instantdb.com) app.

Single-page UI, zero build step, served by a tiny Express backend that wraps the InstantDB Admin SDK.

## Features

- Auto-discovers all entities (namespaces) from your app schema at load time
- Browse rows of any entity, with live client-side filtering
- Insert, edit, delete rows through a generic form
- Form fields are inferred from existing rows and from the schema, so empty entities are also editable
- Smart value parsing: booleans, numbers, JSON objects and arrays
- Pretty rendering of timestamps (`createdAt`, `updatedAt`) and nested JSON
- Simple shared-secret auth (`x-admin-key` header) so you can drop it behind a private network

## Requirements

- Node.js 18+ (built-in `fetch` is used by the schema proxy)
- An InstantDB app, its `App ID` and `Admin Token` (from [instantdb.com/dash](https://www.instantdb.com/dash))

## Setup

```bash
git clone <this-repo> instantdbmyadmin
cd instantdbmyadmin
npm install
cp .env.example .env
```

Fill in `.env`:

```env
INSTANT_APP_ID=your_app_id
INSTANT_APP_ADMIN_TOKEN=your_admin_token
APP_ADMIN_KEY=any_long_random_string_used_to_protect_the_UI
PORT=3001
```

Run it:

```bash
npm run dev     # with auto-reload
# or
npm start
```

Open [http://localhost:3001](http://localhost:3001) and enter the `APP_ADMIN_KEY` to sign in.

## How it works

```
Browser (static UI)
   |
   | /api/* with header x-admin-key: <APP_ADMIN_KEY>
   v
Express server (server.js)
   |
   | Authorization: Bearer <INSTANT_APP_ADMIN_TOKEN>
   v
api.instantdb.com (admin endpoints)
```

The UI never sees your InstantDB admin token. Only the Express server does, using `APP_ADMIN_KEY` as a simple gatekeeper between the UI and the admin API.

## API endpoints

All endpoints require header `x-admin-key: <APP_ADMIN_KEY>`.

| Method | Path                  | Description                          |
| ------ | --------------------- | ------------------------------------ |
| GET    | `/api/_ping`          | Healthcheck, returns `appId`         |
| GET    | `/api/_schema`        | List entities and their attributes   |
| GET    | `/api/:table`         | List all rows of a namespace         |
| GET    | `/api/:table/:id`     | Fetch a single row                   |
| POST   | `/api/:table`         | Create a row (auto `id`, timestamps) |
| PATCH  | `/api/:table/:id`     | Partial update of a row              |
| DELETE | `/api/:table/:id`     | Delete a row                         |

Query params on the list endpoint: `limit`, `offset`, `orderBy`, `order` (`asc` or `desc`).

## Security

This is a tool meant for **trusted users only** (you, your team, your CI).

- The `APP_ADMIN_KEY` is the only thing standing between the network and full admin access to your data.
- Never expose this on the public internet without an extra layer (VPN, SSO proxy, IP allowlist, etc.).
- Never commit `.env` to git (it is already in `.gitignore`).

## Project layout

```
.
├── server.js         Express server + /api routes
├── public/
│   └── index.html    Single-file UI (HTML + CSS + vanilla JS)
├── .env.example
└── package.json
```

## License

ISC

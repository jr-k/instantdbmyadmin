# instantdbmyadmin

A phpMyAdmin-style admin UI to browse and CRUD any [InstantDB](https://www.instantdb.com) app.

Single-page UI, zero build step, served by a tiny Express backend that wraps the InstantDB Admin SDK.

![instantdbmyadmin screenshot](docs/screen.png)

## Features

- Auto-discovers all entities (namespaces) from your app schema at load time
- Switch between multiple apps from a single UI (env-defined or user-defined connections)
- Browse rows of any entity, with live client-side filtering
- Insert, edit, delete rows through a generic form
- Bulk-select rows and delete in a single atomic transaction
- Form fields inferred from existing rows and from the schema, so empty entities are also editable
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
INSTANT_APP_LABEL=Production
APP_ADMIN_KEY=any_long_random_string_used_to_protect_the_UI
PORT=4444
```

### Multiple apps

`INSTANT_APP_ID`, `INSTANT_APP_ADMIN_TOKEN` and `INSTANT_APP_LABEL` accept **comma-separated** values, kept in the **same order**. Each triple `(id, token, label)` defines a locked connection that shows up in the connection dropdown of the UI and cannot be removed from the browser.

```env
INSTANT_APP_ID=app_id_1,app_id_2,app_id_3
INSTANT_APP_ADMIN_TOKEN=token_1,token_2,token_3
INSTANT_APP_LABEL=Production,Staging,Dev
```

If `INSTANT_APP_LABEL` is shorter than the others, missing labels default to a truncated app id.

Extra connections can also be added at runtime from the UI; they live in your browser's `localStorage` and are tied to that browser only.

## Run

```bash
npm run dev     # with auto-reload
# or
npm start
```

Open [http://localhost:4444](http://localhost:4444) and enter the `APP_ADMIN_KEY` to sign in.

## Docker

```bash
# Dev (hot reload, bind mount)
docker compose -f docker-compose.dev.yml up

# Prod (pulls the published image from GHCR)
GH_OWNER=your-github-user docker compose up -d
```

A multi-arch image is published to `ghcr.io/<owner>/instantdbmyadmin` via GitHub Actions on every push to `main` and on `v*.*.*` tags.

## Security

This is a tool meant for **trusted users only** (you, your team, your CI).

- The `APP_ADMIN_KEY` is the only thing standing between the network and full admin access to your data.
- Never expose this on the public internet without an extra layer (VPN, SSO proxy, IP allowlist, etc.).

## License

ISC

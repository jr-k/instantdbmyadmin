import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { init, id } from '@instantdb/admin';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const app = express();
app.use(cors());
app.use(express.json({ limit: '10mb' }));

// ---------- Connections ----------
function parseCsv(value) {
  return (value || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

const envAppIds = parseCsv(process.env.INSTANT_APP_ID);
const envAppTokens = parseCsv(process.env.INSTANT_APP_ADMIN_TOKEN);
const envAppLabels = parseCsv(process.env.INSTANT_APP_LABEL);

if (envAppIds.length !== envAppTokens.length) {
  console.warn(
    `[idbadmin] INSTANT_APP_ID has ${envAppIds.length} entries but INSTANT_APP_ADMIN_TOKEN has ${envAppTokens.length}. Pairs will be truncated.`,
  );
}

const envConnections = envAppIds
  .map((appId, idx) => ({
    appId,
    adminToken: envAppTokens[idx],
    label: envAppLabels[idx] || `App ${appId.slice(0, 6)}`,
  }))
  .filter((c) => c.appId && c.adminToken);

const envTokensByAppId = new Map(envConnections.map((c) => [c.appId, c.adminToken]));
const dbCache = new Map();

function getDb(appId, adminToken) {
  const key = `${appId}::${adminToken}`;
  if (!dbCache.has(key)) {
    dbCache.set(key, init({ appId, adminToken }));
  }
  return dbCache.get(key);
}

// ---------- Auth + connection resolution ----------
function requireAdmin(req, res, next) {
  const token = req.headers['x-admin-key'];

  if (!process.env.APP_ADMIN_KEY) {
    return res.status(500).json({ error: 'APP_ADMIN_KEY is missing on the server' });
  }
  if (token !== process.env.APP_ADMIN_KEY) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  next();
}

function resolveConnection(req, res, next) {
  const headerAppId = req.headers['x-app-id'];
  const headerToken = req.headers['x-admin-token'];

  const appId = headerAppId || envConnections[0]?.appId;
  if (!appId) {
    return res.status(400).json({ error: 'No app_id available (no env connection and no x-app-id header)' });
  }

  const adminToken = envTokensByAppId.get(appId) || headerToken;
  if (!adminToken) {
    return res.status(400).json({ error: 'Missing admin token for app ' + appId });
  }

  req.appId = appId;
  req.adminToken = adminToken;
  req.db = getDb(appId, adminToken);
  next();
}

const api = express.Router();
api.use(requireAdmin);

// ---------- Connections endpoint (env only, no tokens leaked) ----------
api.get('/_connections', (req, res) => {
  res.json({
    env: envConnections.map((c) => ({ appId: c.appId, label: c.label })),
  });
});

api.get('/_ping', resolveConnection, (req, res) => {
  res.json({ ok: true, appId: req.appId });
});

api.get('/_schema', resolveConnection, async (req, res) => {
  try {
    const r = await fetch('https://api.instantdb.com/admin/schema', {
      headers: {
        Authorization: `Bearer ${req.adminToken}`,
        'App-Id': req.appId,
      },
    });
    if (!r.ok) {
      const text = await r.text();
      return res.status(r.status).json({ error: 'Schema fetch failed: ' + text.slice(0, 200) });
    }
    const data = await r.json();
    const blobs = data?.schema?.blobs ?? {};
    const refs = data?.schema?.refs ?? {};

    const attrs = {};
    for (const [ns, fields] of Object.entries(blobs)) {
      attrs[ns] = Object.keys(fields || {}).sort();
    }

    const links = {};
    for (const link of Object.values(refs)) {
      const fwd = link?.['forward-identity'];
      const rev = link?.['reverse-identity'];
      if (Array.isArray(fwd) && fwd[1] && fwd[2]) {
        (links[fwd[1]] = links[fwd[1]] || []).push({
          label: fwd[2],
          target: rev?.[1],
          cardinality: link.cardinality,
        });
      }
    }

    res.json({ entities: Object.keys(blobs).sort(), attrs, links });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

api.get('/:table', resolveConnection, async (req, res) => {
  try {
    const { table } = req.params;
    const { limit, offset, orderBy, order } = req.query;

    const $ = {};
    if (limit) $.limit = Number(limit);
    if (offset) $.offset = Number(offset);
    if (orderBy) $.order = { [orderBy]: order === 'asc' ? 'asc' : 'desc' };

    const query = { [table]: Object.keys($).length ? { $ } : {} };
    const data = await req.db.query(query);

    res.json(data[table] ?? []);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

api.get('/:table/:id', resolveConnection, async (req, res) => {
  try {
    const { table, id: recordId } = req.params;

    const data = await req.db.query({
      [table]: { $: { where: { id: recordId } } },
    });

    const item = data[table]?.[0];
    if (!item) return res.status(404).json({ error: 'Not found' });

    res.json(item);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

api.post('/:table', resolveConnection, async (req, res) => {
  try {
    const { table } = req.params;
    const recordId = req.body.id || id();

    const payload = {
      ...req.body,
      id: recordId,
      createdAt: req.body.createdAt || Date.now(),
      updatedAt: Date.now(),
    };

    await req.db.transact([req.db.tx[table][recordId].update(payload)]);
    res.status(201).json(payload);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

api.patch('/:table/:id', resolveConnection, async (req, res) => {
  try {
    const { table, id: recordId } = req.params;

    const payload = {
      ...req.body,
      updatedAt: Date.now(),
    };
    delete payload.id;

    await req.db.transact([req.db.tx[table][recordId].update(payload)]);

    res.json({ id: recordId, ...payload });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

api.post('/:table/_bulk_delete', resolveConnection, async (req, res) => {
  try {
    const { table } = req.params;
    const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
    if (!ids.length) return res.status(400).json({ error: 'No ids provided' });
    await req.db.transact(ids.map((rid) => req.db.tx[table][rid].delete()));
    res.json({ deleted: ids.length });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

api.delete('/:table/:id', resolveConnection, async (req, res) => {
  try {
    const { table, id: recordId } = req.params;
    await req.db.transact([req.db.tx[table][recordId].delete()]);
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

app.use('/api', api);
app.use(express.static(path.join(__dirname, 'public')));

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`instantdbmyadmin running at http://localhost:${PORT}`);
  if (envConnections.length) {
    console.log('Env connections:');
    for (const c of envConnections) console.log(`  - ${c.label} (${c.appId})`);
  } else {
    console.log('No env connections defined; user connections only.');
  }
});

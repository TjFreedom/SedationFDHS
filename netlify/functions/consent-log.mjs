// Netlify Function: keeps a record of each consent choice so consent can be
// shown later. Stores no IP address and no name; the only identifier is the
// random id the banner keeps in the visitor's own browser.
//
// Copy to netlify/functions/consent-log.mjs. Needs the @netlify/blobs package.
// Master copy: "Consent Banner Rollout/shared/consent-log.mjs".
import { getStore } from '@netlify/blobs';

const str = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');

export default async (req) => {
  if (req.method !== 'POST') return new Response('Method not allowed', { status: 405 });

  let body;
  try {
    const raw = await req.text();
    if (raw.length > 2000) return new Response('Too large', { status: 413 });
    body = JSON.parse(raw);
  } catch {
    return new Response('Bad request', { status: 400 });
  }

  const id = str(body.id, 64);
  const action = str(body.action, 20);
  if (!/^[A-Za-z0-9-]{8,64}$/.test(id) || !['accept_all', 'reject_all', 'save'].includes(action)) {
    return new Response('Bad request', { status: 400 });
  }

  const now = new Date();
  const record = {
    id,
    action,
    analytics: body.analytics === true,
    advertising: body.advertising === true,
    gpc: body.gpc === true,
    bannerVersion: str(body.version, 16),
    path: str(body.path, 200),
    site: str(body.site, 100),
    userAgent: str(req.headers.get('user-agent') || '', 300),
    at: now.toISOString(),
  };

  const store = getStore('consent-log');
  await store.setJSON(`${now.toISOString().slice(0, 10)}/${now.getTime()}-${id}`, record);
  return new Response(null, { status: 204 });
};

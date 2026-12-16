import { oauth, sharedOAuth } from '../config.js?v=20261216-34';
const relayUrl = sharedOAuth.relayUrl;
const key = 'low-latte-oauth-v1';
const base64url = (bytes) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
export let configured = false;
export let shared = false;
let settings = oauth;
export function validateOAuth(data, expectedRelay) {
  if (typeof data.clientId !== 'string' || !/^[A-Za-z0-9_]{8,100}$/.test(data.clientId))
    throw Error('OAuth Client ID is invalid');
  const url = new URL(data.workerUrl);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.pathname !== '/' ||
    url.search ||
    url.hash
  )
    throw Error('OAuth Worker URL is invalid');
  if (expectedRelay) {
    const relay = new URL(expectedRelay);
    if (
      relay.protocol !== 'https:' ||
      relay.username ||
      relay.password ||
      relay.search ||
      relay.hash
    )
      throw Error('OAuth relay URL is invalid');
  }
  return { clientId: data.clientId, workerUrl: url.origin };
}
export async function initAuth() {
  configured = false;
  shared = !(oauth.clientId || oauth.workerUrl);
  settings = validateOAuth(shared ? sharedOAuth : oauth, shared ? relayUrl : null);
  configured = true;
}
export function callbackUrl() {
  return new URL('./', location.href).href;
}
export async function startOAuth(
  deleteAccess = false,
  selectAccount = false,
  workflowAccess = false,
) {
  if (!configured) throw new Error('OAuth is not configured');
  const state = base64url(crypto.getRandomValues(new Uint8Array(32))),
    verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const challenge = base64url(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
  );
  const redirect = callbackUrl();
  sessionStorage.setItem(
    key,
    JSON.stringify({
      state,
      verifier,
      redirect,
      created: Date.now(),
      shared,
      workerUrl: settings.workerUrl,
      clientId: settings.clientId,
    }),
  );
  const url = new URL('https://github.com/login/oauth/authorize');
  url.search = new URLSearchParams({
    client_id: settings.clientId,
    redirect_uri: redirect,
    state,
    scope:
      'repo read:org' + (deleteAccess ? ' delete_repo' : '') + (workflowAccess ? ' workflow' : ''),
    code_challenge: challenge,
    code_challenge_method: 'S256',
  });
  if (shared) {
    url.searchParams.set('redirect_uri', relayUrl);
    url.searchParams.set(
      'state',
      base64url(new TextEncoder().encode(JSON.stringify({ r: redirect, s: state }))),
    );
    // The existing shared exchange endpoint does not support PKCE; do not send a challenge it cannot redeem.
    url.searchParams.delete('code_challenge');
    url.searchParams.delete('code_challenge_method');
  }
  if (selectAccount) url.searchParams.set('prompt', 'select_account');
  location.assign(url);
}
export async function finishOAuth() {
  const url = new URL(location.href);
  if (!url.searchParams.has('code') && !url.searchParams.has('error')) return null;
  const code = url.searchParams.get('code'),
    state = url.searchParams.get('state'),
    error = url.searchParams.get('error');
  url.searchParams.delete('code');
  url.searchParams.delete('state');
  url.searchParams.delete('error');
  url.searchParams.delete('error_description');
  url.searchParams.delete('error_uri');
  history.replaceState(null, '', url);
  const raw = sessionStorage.getItem(key);
  sessionStorage.removeItem(key);
  if (error) throw new Error('OAuth: ' + error);
  const saved = raw ? JSON.parse(raw) : null;
  if (
    !configured ||
    !saved ||
    state !== saved.state ||
    !code ||
    Date.now() - saved.created > 600000 ||
    saved.redirect !== callbackUrl()
  )
    throw new Error('OAuth state expired or invalid');
  if (
    saved.shared !== shared ||
    saved.workerUrl !== settings.workerUrl ||
    saved.clientId !== settings.clientId
  )
    throw Error('OAuth configuration changed; restart login');
  const endpoint = new URL(shared ? '/github/token' : '/token', settings.workerUrl);
  if (endpoint.protocol !== 'https:') throw new Error('OAuth Worker requires HTTPS');
  const res = await fetch(endpoint, {
    method: 'POST',
    cache: 'no-store',
    credentials: 'omit',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      shared ? { code } : { code, code_verifier: saved.verifier, redirect_uri: saved.redirect },
    ),
  });
  if (!res.ok) throw new Error('OAuth exchange failed: ' + res.status);
  const data = await res.json();
  if (typeof data.access_token !== 'string' || !data.access_token)
    throw new Error('OAuth token missing');
  return {
    token: data.access_token,
    scopes: typeof data.scope === 'string' ? data.scope.split(/[\s,]+/).filter(Boolean) : null,
  };
}

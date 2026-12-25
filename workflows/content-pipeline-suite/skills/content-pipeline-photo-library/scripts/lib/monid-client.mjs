/**
 * Minimal dependency-free Monid REST API client for Node.js 20+.
 *
 * Uses MONID_API_KEY from environment (Windows User env / shell env).
 * Never reads repo .env files.
 */

const DEFAULT_BASE_URL = 'https://api.monid.ai';
const UULE_LENGTH_KEY =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

export function getMonidApiKey(explicitKey) {
  const key = explicitKey || process.env.MONID_API_KEY;
  if (!key) {
    throw new Error(
      'Missing MONID_API_KEY in environment (set Windows User env MONID_API_KEY and restart Cursor)',
    );
  }
  return String(key).trim();
}

export function getMonidBaseUrl() {
  return (process.env.MONID_API_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
}

/**
 * Encode a Google canonical location string (e.g. "60067,Illinois,United States"
 * or "Beverly Hills,California,United States") into a Google UULE string.
 */
export function encodeGoogleUule(canonical) {
  const text = String(canonical || '').trim();
  if (!text) throw new Error('Cannot encode empty location for Google UULE');
  const buf = Buffer.from(text, 'utf8');
  if (buf.length >= UULE_LENGTH_KEY.length) {
    throw new Error(
      `Location string too long for single-byte Google UULE (${buf.length} bytes): ${text}`,
    );
  }
  return `w+CAIQICI${UULE_LENGTH_KEY[buf.length]}${buf.toString('base64')}`;
}

export function extractMonidCostUsd(runData) {
  const reported = runData?.billing?.reportedCost;
  if (reported && reported.value != null) {
    const val = Number(reported.value);
    if (Number.isFinite(val)) {
      if (reported.unit === 'MICRO_DOLLAR') return Number((val / 1e6).toFixed(6));
      return val;
    }
  }
  if (typeof runData?.cost?.value === 'number') {
    return runData.cost.value;
  }
  return null;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function formatRunFailure(data, provider, endpoint) {
  const status = data?.status || 'UNKNOWN';
  if (status === 'BLOCKED') {
    const reason = data?.reason || data?.error?.message || 'Workspace control blocked the run';
    const controls = Array.isArray(data?.controls)
      ? data.controls.map((c) => c?.snapshot?.type || c?.controlId).filter(Boolean).join(', ')
      : '';
    return new Error(
      `Monid run BLOCKED for ${provider} ${endpoint}: ${reason}${controls ? ` [controls: ${controls}]` : ''}. Adjust workspace controls or wallet balance at https://app.monid.ai before retrying.`,
    );
  }
  const providerErr =
    data?.providerResponse?.error ||
    data?.error?.message ||
    data?.error ||
    data?.reason ||
    `HTTP ${data?.providerResponse?.httpStatus ?? 'unknown'}`;
  return new Error(
    `Monid run ${status} for ${provider} ${endpoint} (runId=${data?.runId || 'n/a'}): ${typeof providerErr === 'string' ? providerErr : JSON.stringify(providerErr)}`,
  );
}

/**
 * Execute a Monid endpoint via POST /v1/run and poll GET /v1/runs/{runId} until terminal.
 */
export async function monidRun({
  provider,
  endpoint,
  body = null,
  queryParams = null,
  pathParams = null,
  maxCost = null,
  tag = null,
  idempotencyKey = null,
  pollIntervalMs = 1500,
  timeoutMs = 120000,
  fetchImpl = globalThis.fetch,
  apiKey = null,
  baseUrl = null,
}) {
  const key = getMonidApiKey(apiKey);
  const root = (baseUrl || getMonidBaseUrl()).replace(/\/+$/, '');

  const input = {};
  if (body && Object.keys(body).length > 0) input.body = body;
  if (queryParams && Object.keys(queryParams).length > 0) input.queryParams = queryParams;
  if (pathParams && Object.keys(pathParams).length > 0) input.pathParams = pathParams;

  const reqBody = { provider, endpoint };
  if (Object.keys(input).length > 0) reqBody.input = input;
  if (maxCost != null) reqBody.maxCost = maxCost;
  if (tag) reqBody.tag = tag;
  if (idempotencyKey) reqBody.idempotencyKey = idempotencyKey;

  const headers = {
    Authorization: `Bearer ${key}`,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };

  const res = await fetchImpl(`${root}/v1/run`, {
    method: 'POST',
    headers,
    body: JSON.stringify(reqBody),
  });

  const rawText = await res.text();
  let data;
  try {
    data = JSON.parse(rawText);
  } catch {
    throw new Error(`Monid HTTP ${res.status}: non-JSON response (${rawText.slice(0, 160)})`);
  }

  if (!res.ok && !(data && typeof data === 'object' && 'runId' in data && 'status' in data)) {
    const msg = data?.error?.message || data?.message || `HTTP ${res.status}`;
    throw new Error(`Monid API error (${res.status}) for ${provider} ${endpoint}: ${msg}`);
  }

  const deadline = Date.now() + timeoutMs;
  let current = data;
  let waitMs = pollIntervalMs;

  while (current?.status === 'READY' || current?.status === 'RUNNING') {
    if (Date.now() >= deadline) {
      throw new Error(
        `Monid run timed out locally after ${timeoutMs}ms (runId=${current.runId}, status=${current.status})`,
      );
    }
    await sleep(waitMs);
    waitMs = Math.min(Math.round(waitMs * 1.3), 4000);

    const pollRes = await fetchImpl(`${root}/v1/runs/${encodeURIComponent(current.runId)}`, {
      method: 'GET',
      headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' },
    });
    const pollText = await pollRes.text();
    let pollData;
    try {
      pollData = JSON.parse(pollText);
    } catch {
      throw new Error(`Monid poll HTTP ${pollRes.status}: non-JSON response`);
    }
    if (!pollRes.ok && !(pollData && 'status' in pollData)) {
      const msg = pollData?.error?.message || pollData?.message || `HTTP ${pollRes.status}`;
      throw new Error(`Monid poll error (${pollRes.status}): ${msg}`);
    }
    current = pollData;
  }

  if (current?.status !== 'COMPLETED') {
    throw formatRunFailure(current, provider, endpoint);
  }

  if (current?.providerResponse?.httpStatus && current.providerResponse.httpStatus >= 400) {
    throw formatRunFailure(current, provider, endpoint);
  }

  return {
    runId: current.runId || null,
    status: current.status,
    output: current.output,
    costUsd: extractMonidCostUsd(current),
    billedUnits: current.billedUnits ?? null,
    raw: current,
  };
}

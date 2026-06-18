#!/usr/bin/env node

import { config } from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import { UmamiApiClient } from '@umami/api-client';

const __dirname = dirname(fileURLToPath(import.meta.url));
config({ path: resolve(__dirname, '..', '.env') });

const PERIODS = {
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
  '30d': 30 * 24 * 60 * 60 * 1000,
  '90d': 90 * 24 * 60 * 60 * 1000,
};

const METRIC_TYPES = new Set([
  'path', 'url', 'entry', 'exit', 'title', 'query', 'referrer', 'channel', 'domain',
  'country', 'region', 'city', 'browser', 'os', 'device', 'language', 'screen',
  'event', 'hostname', 'tag', 'distinctId',
]);

// Some Umami versions use `url` instead of `path` for page metrics.
const METRIC_TYPE_ALIASES = { path: 'url' };

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        args[key] = next;
        i += 1;
      } else {
        args[key] = true;
      }
    } else {
      args._.push(arg);
    }
  }
  return args;
}

function fail(message, details) {
  console.error(message);
  if (details) {
    console.error(typeof details === 'string' ? details : JSON.stringify(details, null, 2));
  }
  process.exit(1);
}

function output(payload) {
  console.log(JSON.stringify(payload, null, 2));
}

function requireEnv(name) {
  const value = process.env[name];
  if (!value) {
    fail(`Missing required environment variable: ${name}`, 'Copy .env.example to .env and fill in your Umami credentials.');
  }
  return value;
}

function resolveTimeRange(args) {
  const timezone = args.timezone || process.env.UMAMI_TIMEZONE || 'Asia/Shanghai';

  if (args.start && args.end) {
    const startAt = new Date(args.start).getTime();
    const endAt = new Date(args.end).getTime();
    if (Number.isNaN(startAt) || Number.isNaN(endAt)) {
      fail('Invalid --start or --end date. Use ISO format, e.g. 2025-01-01');
    }
    return { startAt, endAt, timezone };
  }

  const period = args.period || '7d';
  const duration = PERIODS[period];
  if (!duration) {
    fail(`Invalid --period "${period}". Use one of: ${Object.keys(PERIODS).join(', ')}`);
  }

  const endAt = Date.now();
  const startAt = endAt - duration;
  return { startAt, endAt, timezone, period };
}

async function createClient() {
  const apiEndpoint = requireEnv('UMAMI_API_CLIENT_ENDPOINT');
  const username = requireEnv('UMAMI_USERNAME');
  const password = requireEnv('UMAMI_PASSWORD');
  const secret = process.env.UMAMI_API_CLIENT_SECRET;

  const client = new UmamiApiClient({
    apiEndpoint,
    ...(secret ? { secret } : {}),
  });
  const login = await client.login(username, password);

  if (!login.ok) {
    fail('Umami login failed.', login.error || { status: login.status });
  }

  if (login.data?.token) {
    client.authToken = login.data.token;
  } else {
    fail('Umami login succeeded but no token was returned.', login.data);
  }

  return client;
}

function unwrapApiResult(result, action) {
  if (!result.ok) {
    fail(`${action} failed.`, result.error || { status: result.status });
  }
  return result.data;
}

function resolveWebsiteId(args) {
  const websiteId = args.website || process.env.UMAMI_WEBSITE_ID;
  if (!websiteId) {
    fail(
      'Website ID is required.',
      'Pass --website <id> or set UMAMI_WEBSITE_ID. Run `node scripts/umami-cli.mjs websites` to list sites.',
    );
  }
  return websiteId;
}

async function cmdWebsites(client) {
  const data = unwrapApiResult(await client.getMyWebsites({ includeTeams: true }), 'List websites');
  const websites = Array.isArray(data) ? data : data?.data || [];

  output({
    ok: true,
    count: websites.length,
    websites: websites.map((site) => ({
      id: site.id,
      name: site.name,
      domain: site.domain,
      createdAt: site.createdAt,
    })),
  });
}

async function cmdStats(client, args) {
  const websiteId = resolveWebsiteId(args);
  const range = resolveTimeRange(args);
  const data = unwrapApiResult(
    await client.getWebsiteStats(websiteId, {
      startAt: range.startAt,
      endAt: range.endAt,
    }),
    'Get stats',
  );

  output({
    ok: true,
    websiteId,
    range,
    stats: data,
  });
}

async function cmdPageviews(client, args) {
  const websiteId = resolveWebsiteId(args);
  const range = resolveTimeRange(args);
  const unit = args.unit || 'day';

  const data = unwrapApiResult(
    await client.getWebsitePageviews(websiteId, {
      startAt: range.startAt,
      endAt: range.endAt,
      unit,
      timezone: range.timezone,
    }),
    'Get pageviews',
  );

  output({
    ok: true,
    websiteId,
    range: { ...range, unit },
    pageviews: data,
  });
}

async function cmdMetrics(client, args) {
  const websiteId = resolveWebsiteId(args);
  const range = resolveTimeRange(args);
  const requestedType = args.type || 'path';
  const limit = args.limit ? Number(args.limit) : 10;

  if (!METRIC_TYPES.has(requestedType)) {
    fail(`Invalid --type "${requestedType}". See reference.md for supported metric types.`);
  }

  const type = METRIC_TYPE_ALIASES[requestedType] || requestedType;

  const params = {
    type,
    startAt: range.startAt,
    endAt: range.endAt,
    limit,
  };

  let data;
  if (args.expanded) {
    data = unwrapApiResult(
      await client.get(`websites/${websiteId}/metrics/expanded`, params),
      'Get expanded metrics',
    );
  } else {
    data = unwrapApiResult(
      await client.getWebsiteMetrics(websiteId, params),
      'Get metrics',
    );
  }

  output({
    ok: true,
    websiteId,
    range: { ...range, type: requestedType, apiType: type, limit, expanded: Boolean(args.expanded) },
    metrics: data,
  });
}

async function cmdActive(client, args) {
  const websiteId = resolveWebsiteId(args);
  const data = unwrapApiResult(await client.getWebsiteActive(websiteId), 'Get active visitors');

  output({
    ok: true,
    websiteId,
    active: data,
  });
}

async function cmdEvents(client, args) {
  const websiteId = resolveWebsiteId(args);
  const range = resolveTimeRange(args);

  const [stats, events, fields] = await Promise.all([
    client.getEventDataStats(websiteId, { startAt: range.startAt, endAt: range.endAt }),
    client.getEventDataEvents(websiteId, { startAt: range.startAt, endAt: range.endAt }),
    client.getEventDataFields(websiteId, { startAt: range.startAt, endAt: range.endAt }),
  ]);

  output({
    ok: true,
    websiteId,
    range,
    eventStats: unwrapApiResult(stats, 'Get event stats'),
    events: unwrapApiResult(events, 'Get events'),
    fields: unwrapApiResult(fields, 'Get event fields'),
  });
}

async function cmdDaterange(client, args) {
  const websiteId = resolveWebsiteId(args);
  const data = unwrapApiResult(
    await client.get(`websites/${websiteId}/daterange`),
    'Get date range',
  );

  output({
    ok: true,
    websiteId,
    daterange: data,
  });
}

function printHelp() {
  console.log(`Usage: node scripts/umami-cli.mjs <command> [options]

Commands:
  websites                         List accessible websites
  stats                            Summary stats (PV, visitors, bounces, etc.)
  pageviews                        Pageview/session time series
  metrics                          Top metrics by type (path, referrer, country, ...)
  active                           Real-time active visitors
  events                           Custom event stats and fields
  daterange                        Available data date range

Options:
  --website <id>                   Website UUID (or set UMAMI_WEBSITE_ID)
  --period 24h|7d|30d|90d          Relative time range (default: 7d)
  --start YYYY-MM-DD --end YYYY-MM-DD
  --timezone <tz>                  Timezone (default: Asia/Shanghai)
  --unit minute|hour|day|month     For pageviews (default: day)
  --type <metricType>              For metrics (default: path)
  --limit <n>                      For metrics (default: 10)
  --expanded                       Use expanded metrics endpoint
`);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const command = args._[0];

  if (!command || command === 'help' || args.help) {
    printHelp();
    return;
  }

  const client = await createClient();

  switch (command) {
    case 'websites':
      await cmdWebsites(client);
      break;
    case 'stats':
      await cmdStats(client, args);
      break;
    case 'pageviews':
      await cmdPageviews(client, args);
      break;
    case 'metrics':
      await cmdMetrics(client, args);
      break;
    case 'active':
      await cmdActive(client, args);
      break;
    case 'events':
      await cmdEvents(client, args);
      break;
    case 'daterange':
      await cmdDaterange(client, args);
      break;
    default:
      fail(`Unknown command: ${command}`, 'Run with help to see available commands.');
  }
}

main().catch((error) => {
  fail('Unexpected error.', error?.message || error);
});

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
export const PROJECT_ROOT = path.resolve(__dirname, '../../../..');

function loadDotEnvIfPresent(rootDir) {
  const envPath = path.join(rootDir, '.env');
  if (!fs.existsSync(envPath)) return;
  if (typeof process.loadEnvFile === 'function') {
    try {
      process.loadEnvFile(envPath);
      return;
    } catch {
      // Fall back to safe manual parsing below
    }
  }
  const raw = fs.readFileSync(envPath, 'utf8');
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    let val = trimmed.slice(eqIndex + 1).trim();
    if (
      (val.startsWith('"') && val.endsWith('"')) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (process.env[key] === undefined) {
      process.env[key] = val;
    }
  }
}

const boolFromEnv = z
  .union([z.boolean(), z.string()])
  .transform((val) => {
    if (typeof val === 'boolean') return val;
    return !['false', '0', 'no', 'off', ''].includes(val.trim().toLowerCase());
  });

const envSchema = z.object({
  HOST: z.string().min(1).default('0.0.0.0'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3080),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  SITE_TITLE: z.string().min(1).max(80).default('LocalSrv Status'),
  SITE_SUBTITLE: z
    .string()
    .min(1)
    .max(140)
    .default('Live Infrastructure Telemetry & Service Health'),
  NODE_ALIAS: z.string().min(1).max(80).default('Primary Compute Node'),
  ENVIRONMENT_OVERRIDE: z
    .enum(['auto', 'aws-ec2', 'gcp-gce', 'azure-vm', 'docker', 'wsl', 'local-linux'])
    .default('auto'),
  CONFIG_PATH: z.string().min(1).default('config/monitors.json'),
  DATA_DIR: z.string().min(1).default('data'),
  TELEMETRY_INTERVAL_MS: z.coerce.number().int().min(2000).max(60000).default(5000),
  PROBE_INTERVAL_MS: z.coerce.number().int().min(5000).max(300000).default(15000),
  RETENTION_HOURS: z.coerce.number().int().min(1).max(8760).default(720),
  RATE_LIMIT_MAX: z.coerce.number().int().min(10).max(5000).default(180),
  RATE_LIMIT_WINDOW_MS: z.coerce.number().int().min(1000).max(3600000).default(60000),
  MAX_SSE_CLIENTS: z.coerce.number().int().min(1).max(2000).default(100),
  ENABLE_CLOUD_IMDS: boolFromEnv.default(true),
  ALERT_WEBHOOK_URL: z
    .string()
    .optional()
    .default('')
    .refine((val) => val === '' || /^https?:\/\/.+/.test(val), {
      message: 'ALERT_WEBHOOK_URL must be empty or a valid http/https URL',
    }),
  ALERT_WEBHOOK_TYPE: z.enum(['generic', 'discord', 'telegram']).default('generic'),
  ALERT_COOLDOWN_MS: z.coerce.number().int().min(10000).max(86400000).default(300000),
});

const httpMonitorSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(100),
  type: z.literal('http'),
  target: z.string().url(),
  method: z.enum(['GET', 'HEAD']).default('GET'),
  timeoutMs: z.coerce.number().int().min(500).max(30000).default(5000),
  degradedLatencyMs: z.coerce.number().int().min(50).max(30000).default(800),
  expectedStatus: z.array(z.number().int().min(100).max(599)).min(1).default([200, 204]),
  keyword: z.string().max(120).optional(),
  publicTarget: z.string().max(120).optional(),
});

const tcpMonitorSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(100),
  type: z.literal('tcp'),
  host: z.string().min(1).max(120),
  port: z.coerce.number().int().min(1).max(65535),
  timeoutMs: z.coerce.number().int().min(500).max(30000).default(3000),
  degradedLatencyMs: z.coerce.number().int().min(10).max(30000).default(300),
  publicTarget: z.string().max(120).optional(),
});

const dnsMonitorSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(100),
  type: z.literal('dns'),
  hostname: z.string().min(1).max(255),
  recordType: z.enum(['A', 'AAAA', 'CNAME', 'MX', 'TXT']).default('A'),
  timeoutMs: z.coerce.number().int().min(500).max(15000).default(3000),
  degradedLatencyMs: z.coerce.number().int().min(10).max(15000).default(300),
  publicTarget: z.string().max(120).optional(),
});

const monitorSchema = z.discriminatedUnion('type', [
  httpMonitorSchema,
  tcpMonitorSchema,
  dnsMonitorSchema,
]);

const systemdUnitSchema = z.object({
  unit: z
    .string()
    .min(1)
    .max(120)
    .regex(/^[a-zA-Z0-9@._-]+$/, 'Invalid systemd unit name'),
  name: z.string().min(1).max(100),
  project: z.string().min(1).max(80).default('System Services'),
});

const monitorsConfigSchema = z.object({
  branding: z
    .object({
      title: z.string().min(1).max(80).optional(),
      subtitle: z.string().min(1).max(140).optional(),
      announcement: z
        .object({
          level: z.enum(['info', 'maintenance', 'warning']).default('info'),
          title: z.string().min(1).max(120),
          message: z.string().min(1).max(400),
        })
        .nullable()
        .optional(),
    })
    .default({}),
  privacy: z
    .object({
      exposeHostname: z.boolean().default(false),
      exposeIpAddresses: z.boolean().default(false),
      exposeMountPaths: z.boolean().default(false),
      exposeProbeTargets: z.boolean().default(false),
    })
    .default({}),
  thresholds: z
    .object({
      cpuWarnPercent: z.number().min(10).max(100).default(80),
      cpuCriticalPercent: z.number().min(10).max(100).default(92),
      memoryWarnPercent: z.number().min(10).max(100).default(82),
      memoryCriticalPercent: z.number().min(10).max(100).default(93),
      diskWarnPercent: z.number().min(10).max(100).default(80),
      diskCriticalPercent: z.number().min(10).max(100).default(90),
      sslWarnDays: z.number().int().min(1).max(90).default(14),
    })
    .default({}),
  discovery: z
    .object({
      systemd: z
        .object({
          enabled: z.boolean().default(true),
          mode: z.enum(['allowlist']).default('allowlist'),
          units: z.array(systemdUnitSchema).default([]),
          denylist: z.array(z.string()).default([]),
        })
        .default({}),
      docker: z
        .object({
          enabled: z.boolean().default(true),
          mode: z.enum(['allowlist', 'denylist']).default('denylist'),
          requirePublicLabel: z.boolean().default(false),
          allowlist: z.array(z.string()).default([]),
          denylist: z.array(z.string()).default([]),
          defaultProject: z.string().default('Docker Services'),
          aliases: z.record(z.string(), z.string()).default({}),
        })
        .default({}),
      pm2: z
        .object({
          enabled: z.boolean().default(true),
          mode: z.enum(['allowlist', 'denylist']).default('denylist'),
          allowlist: z.array(z.string()).default([]),
          denylist: z.array(z.string()).default([]),
          defaultProject: z.string().default('Node.js Apps'),
          aliases: z.record(z.string(), z.string()).default({}),
        })
        .default({}),
    })
    .default({}),
  projects: z
    .array(
      z.object({
        id: z.string().min(1).max(80),
        name: z.string().min(1).max(100),
        description: z.string().max(240).default(''),
        monitors: z.array(monitorSchema).default([]),
      }),
    )
    .default([]),
});

export function interpolateEnvPlaceholders(value, envMap) {
  if (typeof value === 'string') {
    return value.replace(/\$\{([A-Z0-9_]+)(?::-([^}]*))?\}/g, (_match, key, fallback) => {
      const resolved = envMap[key];
      if (resolved !== undefined && resolved !== '') {
        return String(resolved);
      }
      return fallback !== undefined ? fallback : '';
    });
  }
  if (Array.isArray(value)) {
    return value.map((item) => interpolateEnvPlaceholders(item, envMap));
  }
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      out[k] = interpolateEnvPlaceholders(v, envMap);
    }
    return out;
  }
  return value;
}

export function loadAppConfig(options = {}) {
  const rootDir = options.rootDir || PROJECT_ROOT;
  if (!options.skipDotEnv) {
    loadDotEnvIfPresent(rootDir);
  }

  const rawEnv = { ...process.env, ...(options.envOverrides || {}) };
  const parsedEnv = envSchema.safeParse(rawEnv);
  if (!parsedEnv.success) {
    const details = parsedEnv.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  const env = parsedEnv.data;

  const configuredPath = path.isAbsolute(env.CONFIG_PATH)
    ? env.CONFIG_PATH
    : path.resolve(rootDir, env.CONFIG_PATH);
  const examplePath = path.resolve(rootDir, 'config/monitors.example.json');
  const activeConfigPath = fs.existsSync(configuredPath) ? configuredPath : examplePath;

  let rawMonitors = {};
  if (fs.existsSync(activeConfigPath)) {
    const text = fs.readFileSync(activeConfigPath, 'utf8');
    rawMonitors = JSON.parse(text);
  }

  const envLookup = {
    ...process.env,
    ...env,
    PORT: String(env.PORT),
    HOST: env.HOST,
  };
  const interpolated = interpolateEnvPlaceholders(rawMonitors, envLookup);
  const parsedMonitors = monitorsConfigSchema.safeParse(interpolated);
  if (!parsedMonitors.success) {
    const details = parsedMonitors.error.issues
      .map((issue) => `${issue.path.join('.') || 'monitors'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid monitors configuration (${activeConfigPath}): ${details}`);
  }

  const monitors = parsedMonitors.data;
  const dataDir = path.isAbsolute(env.DATA_DIR)
    ? env.DATA_DIR
    : path.resolve(rootDir, env.DATA_DIR);

  return {
    rootDir,
    dataDir,
    configPath: activeConfigPath,
    env,
    monitors,
    branding: {
      title: monitors.branding.title || env.SITE_TITLE,
      subtitle: monitors.branding.subtitle || env.SITE_SUBTITLE,
      announcement: monitors.branding.announcement || null,
    },
  };
}

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);

async function readTextSafe(filePath) {
  try {
    return (await fs.readFile(filePath, 'utf8')).trim();
  } catch {
    return '';
  }
}

async function commandExists(cmd, args = ['--version']) {
  try {
    await execFileAsync(cmd, args, { timeout: 1500, maxBuffer: 256 * 1024 });
    return true;
  } catch {
    return false;
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 450) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...options, signal: controller.signal });
    if (!res.ok) return null;
    return (await res.text()).trim();
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function probeCloudMetadata(hintProvider) {
  // AWS EC2 IMDSv2
  if (!hintProvider || hintProvider === 'aws-ec2') {
    const token = await fetchWithTimeout(
      'http://169.254.169.254/latest/api/token',
      {
        method: 'PUT',
        headers: { 'X-aws-ec2-metadata-token-ttl-seconds': '60' },
      },
      350,
    );
    if (token) {
      const region = await fetchWithTimeout(
        'http://169.254.169.254/latest/meta-data/placement/region',
        { headers: { 'X-aws-ec2-metadata-token': token } },
        350,
      );
      return { provider: 'aws-ec2', region: region || null };
    }
  }

  // GCP Compute Engine
  if (!hintProvider || hintProvider === 'gcp-gce') {
    const zonePath = await fetchWithTimeout(
      'http://metadata.google.internal/computeMetadata/v1/instance/zone',
      { headers: { 'Metadata-Flavor': 'Google' } },
      350,
    );
    if (zonePath) {
      const zone = zonePath.split('/').pop() || null;
      return { provider: 'gcp-gce', region: zone };
    }
  }

  // Microsoft Azure VM
  if (!hintProvider || hintProvider === 'azure-vm') {
    const location = await fetchWithTimeout(
      'http://169.254.169.254/metadata/instance/compute/location?api-version=2021-02-01&format=text',
      { headers: { Metadata: 'true' } },
      350,
    );
    if (location) {
      return { provider: 'azure-vm', region: location };
    }
  }

  return null;
}

function parseOsRelease(text) {
  if (!text) return `${os.type()} ${os.release().split('-')[0]}`;
  const map = {};
  for (const line of text.split(/\r?\n/)) {
    const idx = line.indexOf('=');
    if (idx <= 0) continue;
    const k = line.slice(0, idx).trim();
    const v = line.slice(idx + 1).trim().replace(/^["']|["']$/g, '');
    map[k] = v;
  }
  const pretty = map.PRETTY_NAME || map.NAME || os.type();
  const kernelShort = os.release().split('-')[0];
  return `${pretty} · Kernel ${kernelShort}`;
}

const PROVIDER_LABELS = {
  'aws-ec2': 'AWS EC2',
  'gcp-gce': 'Google Cloud (GCE)',
  'azure-vm': 'Microsoft Azure',
  docker: 'Container Runtime',
  wsl: 'Linux (WSL)',
  'local-linux': 'Local Linux Server',
};

export async function detectHostEnvironment(config) {
  const [
    sysVendor,
    productName,
    boardVendor,
    biosVendor,
    procVersion,
    cgroupText,
    osReleaseText,
    machineId,
    hasDockerEnv,
  ] = await Promise.all([
    readTextSafe('/sys/class/dmi/id/sys_vendor'),
    readTextSafe('/sys/class/dmi/id/product_name'),
    readTextSafe('/sys/class/dmi/id/board_vendor'),
    readTextSafe('/sys/class/dmi/id/bios_vendor'),
    readTextSafe('/proc/version'),
    readTextSafe('/proc/1/cgroup'),
    readTextSafe('/etc/os-release'),
    readTextSafe('/etc/machine-id'),
    fs
      .access('/.dockerenv')
      .then(() => true)
      .catch(() => false),
  ]);

  const dmiBlob = `${sysVendor} ${productName} ${boardVendor} ${biosVendor}`.toLowerCase();

  let provider = config.env.ENVIRONMENT_OVERRIDE;
  let region = null;

  if (provider === 'auto') {
    if (dmiBlob.includes('amazon') || dmiBlob.includes('ec2')) {
      provider = 'aws-ec2';
    } else if (dmiBlob.includes('google')) {
      provider = 'gcp-gce';
    } else if (dmiBlob.includes('microsoft corporation') && dmiBlob.includes('virtual machine')) {
      provider = 'azure-vm';
    } else if (procVersion.toLowerCase().includes('microsoft') || procVersion.toLowerCase().includes('wsl')) {
      provider = 'wsl';
    } else if (
      hasDockerEnv ||
      cgroupText.includes('docker') ||
      cgroupText.includes('kubepods') ||
      cgroupText.includes('containerd')
    ) {
      provider = 'docker';
    } else {
      provider = 'local-linux';
    }

    if (
      config.env.ENABLE_CLOUD_IMDS &&
      (provider === 'aws-ec2' || provider === 'gcp-gce' || provider === 'azure-vm')
    ) {
      const imds = await probeCloudMetadata(provider);
      if (imds) {
        provider = imds.provider;
        region = imds.region;
      }
    }
  }

  const [hasSystemd, hasDocker, hasPm2, hasThermal] = await Promise.all([
    commandExists('systemctl', ['--version']),
    commandExists('docker', ['info', '--format', '{{.ServerVersion}}']),
    commandExists('pm2', ['--version']),
    fs
      .readdir('/sys/class/thermal')
      .then((entries) => entries.some((e) => e.startsWith('thermal_zone')))
      .catch(() => false),
  ]);

  const cpus = os.cpus();
  const cpuModel = (cpus[0]?.model || 'Linux CPU').replace(/\s+/g, ' ').trim();
  const osLabel = parseOsRelease(osReleaseText);
  const environmentLabel = region
    ? `${PROVIDER_LABELS[provider] || 'Linux Server'} · ${region}`
    : PROVIDER_LABELS[provider] || 'Linux Server';

  const fingerprintSeed = `${machineId || os.hostname()}|${provider}|${os.arch()}|${cpus.length}`;
  const fingerprint = crypto
    .createHash('sha256')
    .update(fingerprintSeed)
    .digest('hex')
    .slice(0, 16);

  return {
    provider,
    providerLabel: PROVIDER_LABELS[provider] || 'Linux Server',
    region,
    environmentLabel,
    nodeAlias: config.env.NODE_ALIAS,
    rawHostname: os.hostname(),
    osLabel,
    platform: os.platform(),
    arch: os.arch(),
    cpuModel,
    cpuCores: cpus.length,
    totalMemoryBytes: os.totalmem(),
    fingerprint,
    capabilities: {
      systemd: hasSystemd && config.monitors.discovery.systemd.enabled,
      docker: hasDocker && config.monitors.discovery.docker.enabled,
      pm2: hasPm2 && config.monitors.discovery.pm2.enabled,
      thermal: hasThermal,
      probes: true,
    },
    detectedAt: Date.now(),
  };
}

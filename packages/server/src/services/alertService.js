export class AlertService {
  constructor(envConfig, logger) {
    this.webhookUrl = envConfig.ALERT_WEBHOOK_URL || '';
    this.webhookType = envConfig.ALERT_WEBHOOK_TYPE || 'generic';
    this.cooldownMs = envConfig.ALERT_COOLDOWN_MS || 300000;
    this.nodeAlias = envConfig.NODE_ALIAS || 'Primary Compute Node';
    this.logger = logger;
    this.lastSentByService = new Map();
  }

  get enabled() {
    return Boolean(this.webhookUrl);
  }

  async notifyTransition(transition, incident, environmentLabel) {
    if (!this.enabled || !incident) return;
    if (!['opened', 'escalated', 'resolved'].includes(transition)) return;

    const now = Date.now();
    const lastSent = this.lastSentByService.get(incident.serviceId) || 0;
    if (transition !== 'resolved' && now - lastSent < this.cooldownMs) {
      return;
    }

    this.lastSentByService.set(incident.serviceId, now);

    const payload = this.#buildPayload(transition, incident, environmentLabel);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);

    try {
      const res = await fetch(this.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      if (!res.ok) {
        this.logger?.warn({ status: res.status }, 'Alert webhook returned non-2xx status');
      }
    } catch (err) {
      this.logger?.warn({ err: err.message }, 'Failed to dispatch alert webhook');
    } finally {
      clearTimeout(timer);
    }
  }

  #buildPayload(transition, incident, environmentLabel) {
    const statusLabel =
      transition === 'resolved'
        ? 'RESOLVED'
        : incident.severity === 'critical'
          ? 'CRITICAL'
          : 'DEGRADED';

    if (this.webhookType === 'discord') {
      const color =
        transition === 'resolved'
          ? 0x16a34a
          : incident.severity === 'critical'
            ? 0xdc2626
            : 0xf59e0b;
      return {
        embeds: [
          {
            title: `[${statusLabel}] ${incident.title}`,
            description: incident.summary,
            color,
            fields: [
              { name: 'Node', value: `${this.nodeAlias} (${environmentLabel})`, inline: true },
              { name: 'Service', value: incident.serviceName, inline: true },
            ],
            timestamp: new Date().toISOString(),
          },
        ],
      };
    }

    return {
      event: `service.${transition}`,
      status: statusLabel,
      node: this.nodeAlias,
      environment: environmentLabel,
      incident,
      timestamp: new Date().toISOString(),
    };
  }
}

export class StreamHub {
  constructor(maxClients = 100) {
    this.maxClients = maxClients;
    this.clients = new Set();
    this.closing = false;
  }

  get size() {
    return this.clients.size;
  }

  attach(request, reply, initialEventPayload) {
    if (this.closing || this.clients.size >= this.maxClients) {
      reply.code(503).send({
        error: 'SERVICE_UNAVAILABLE',
        message: 'Live stream capacity reached. Please retry shortly.',
      });
      return false;
    }

    reply.hijack();
    const raw = reply.raw;
    raw.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });

    const client = { raw, keepalive: null };
    this.clients.add(client);

    const cleanup = () => {
      if (client.keepalive) {
        clearInterval(client.keepalive);
        client.keepalive = null;
      }
      this.clients.delete(client);
    };

    request.raw.on('close', cleanup);
    raw.on('error', cleanup);

    raw.write('retry: 5000\n');
    if (initialEventPayload) {
      this.#writeEvent(client, 'snapshot', initialEventPayload);
    }

    client.keepalive = setInterval(() => {
      try {
        raw.write(': keepalive\n\n');
      } catch {
        cleanup();
      }
    }, 20000);
    client.keepalive.unref();

    return true;
  }

  broadcast(eventName, payload) {
    if (this.closing || this.clients.size === 0) return;
    const serialized = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of this.clients) {
      try {
        client.raw.write(serialized);
      } catch {
        if (client.keepalive) clearInterval(client.keepalive);
        this.clients.delete(client);
      }
    }
  }

  #writeEvent(client, eventName, payload) {
    try {
      client.raw.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      if (client.keepalive) clearInterval(client.keepalive);
      this.clients.delete(client);
    }
  }

  closeAll() {
    this.closing = true;
    for (const client of this.clients) {
      if (client.keepalive) clearInterval(client.keepalive);
      try {
        client.raw.end();
      } catch {
        // Ignore already closed stream
      }
    }
    this.clients.clear();
  }
}

const { connect, StringCodec } = require('nats');

const NATS_URL = process.env.NATS_URL || 'nats://my-nats.default:4222';
const WEBHOOK_URL = process.env.WEBHOOK_URL;
const sc = StringCodec();

const start = async () => {
  let nc;
  while (true) {
    try {
      nc = await connect({ servers: NATS_URL });
      console.log(`Broadcaster connected to NATS at ${NATS_URL}`);
      break;
    } catch (err) {
      console.error('Waiting for NATS...', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }

  // Queue group "broadcasters" takaa, että vain yksi kopio käsittelee kunkin viestin
  const sub = nc.subscribe('todos', { queue: 'broadcasters' });

  for await (const msg of sub) {
    try {
      const data = JSON.parse(sc.decode(msg.data));
      const text = data.message || `Todo ${data.action}`;
      console.log(`Received NATS event: ${text}`);

      if (!WEBHOOK_URL) {
        console.warn('WEBHOOK_URL not set, skipping external request');
        continue;
      }

      const isDiscord = WEBHOOK_URL.includes('discord.com');
      const body = isDiscord
        ? { content: text }
        : { user: 'bot', message: text };

      const response = await fetch(WEBHOOK_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });

      console.log(`Forwarded message to webhook, status: ${response.status}`);
    } catch (err) {
      console.error('Error processing NATS message:', err.message);
    }
  }
};

start();

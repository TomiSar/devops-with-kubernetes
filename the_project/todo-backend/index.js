const http = require('http');
const { Pool } = require('pg');
const { connect, StringCodec } = require('nats');

const PORT = process.env.PORT;
const MAX_TODO_LENGTH = Number(process.env.MAX_TODO_LENGTH) || 140;
const NATS_URL = process.env.NATS_URL || 'nats://my-nats.default:4222';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const sc = StringCodec();
let nc = null;

const initNats = async () => {
  while (true) {
    try {
      nc = await connect({ servers: NATS_URL });
      console.log(`Connected to NATS at ${NATS_URL}`);
      break;
    } catch (err) {
      console.error('Waiting for NATS...', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
};

const initDb = async () => {
  while (true) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS todos (
          id SERIAL PRIMARY KEY,
          text VARCHAR(140) NOT NULL,
          done BOOLEAN NOT NULL DEFAULT FALSE
        );
      `);
      await pool.query(`
        ALTER TABLE todos
        ADD COLUMN IF NOT EXISTS done BOOLEAN NOT NULL DEFAULT FALSE;
      `);
      console.log('Todos database initialized successfully');
      break;
    } catch (err) {
      console.error('Waiting for database...', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
};

const publishEvent = (action, todo) => {
  if (!nc) return;
  const payload = JSON.stringify({
    action,
    todo,
    message: `A todo was ${action}: "${todo.text}"`,
  });
  nc.publish('todos', sc.encode(payload));
};

const server = http.createServer(async (req, res) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.url}`);

  try {
    if (req.method === 'GET' && req.url === '/todos') {
      const result = await pool.query(
        'SELECT id, text, done FROM todos ORDER BY id ASC',
      );
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(result.rows));
    } else if (req.method === 'POST' && req.url === '/todos') {
      let body = '';
      req.on('data', (chunk) => {
        body += chunk;
      });
      req.on('end', async () => {
        console.log(`Incoming POST /todos body: ${body}`);
        try {
          const parsed = JSON.parse(body);
          const text =
            typeof parsed.todo === 'string' ? parsed.todo.trim() : '';

          if (!text || text.length > MAX_TODO_LENGTH) {
            console.error(
              `Blocked todo (length ${text.length} > ${MAX_TODO_LENGTH}): ${text}`,
            );
            res.writeHead(400, { 'Content-Type': 'application/json' });
            res.end(
              JSON.stringify({
                error: `Todo must be 1–${MAX_TODO_LENGTH} characters`,
              }),
            );
            return;
          }

          const result = await pool.query(
            'INSERT INTO todos (text, done) VALUES ($1, FALSE) RETURNING id, text, done',
            [text],
          );
          const createdTodo = result.rows[0];
          publishEvent('created', createdTodo);

          console.log(`Saved todo: ${text}`);
          res.writeHead(201, {
            'Content-Type': 'application/json; charset=utf-8',
          });
          res.end(JSON.stringify(createdTodo));
        } catch (err) {
          console.error('POST /todos error:', err.message);
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid JSON or DB error' }));
        }
      });
    } else if (req.method === 'PUT' && req.url.startsWith('/todos/')) {
      const id = Number(req.url.split('/')[2]);
      if (!Number.isInteger(id)) {
        res.writeHead(400, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Invalid todo ID' }));
        return;
      }

      const result = await pool.query(
        'UPDATE todos SET done = TRUE WHERE id = $1 RETURNING id, text, done',
        [id],
      );

      if (result.rows.length === 0) {
        res.writeHead(404, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Todo not found' }));
        return;
      }

      const updatedTodo = result.rows[0];
      publishEvent('updated', updatedTodo);

      console.log(`Marked todo ${id} as done`);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(updatedTodo));
    } else if (req.method === 'GET' && req.url === '/healthz') {
      await pool.query('SELECT 1');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found\n');
    }
  } catch (err) {
    console.error('Database error:', err.message);
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal Server Error\n');
  }
});

Promise.all([initDb(), initNats()]).then(() => {
  server.listen(PORT, () => {
    console.log(`Server started in port ${PORT}`);
  });
});

const http = require('http');
const { Pool } = require('pg');

const PORT = process.env.PORT;
const MAX_TODO_LENGTH = Number(process.env.MAX_TODO_LENGTH) || 140;

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
});

const initDb = async () => {
  while (true) {
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS todos (
          id SERIAL PRIMARY KEY,
          text VARCHAR(140) NOT NULL
        );
      `);
      console.log('Todos database initialized successfully');
      break;
    } catch (err) {
      console.error('Waiting for database...', err.message);
      await new Promise((r) => setTimeout(r, 3000));
    }
  }
};

const server = http.createServer(async (req, res) => {
  console.log(`${new Date().toISOString()} - ${req.method} ${req.url}`);

  try {
    if (req.method === 'GET' && req.url === '/todos') {
      const result = await pool.query('SELECT text FROM todos ORDER BY id ASC');
      const todos = result.rows.map((row) => row.text);
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify(todos));
    } else if (req.method === 'GET' && req.url === '/healthz') {
      await pool.query('SELECT 1');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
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

          await pool.query('INSERT INTO todos (text) VALUES ($1)', [text]);
          console.log(`Saved todo: ${text}`);
          res.writeHead(201, {
            'Content-Type': 'application/json; charset=utf-8',
          });
          res.end(JSON.stringify({ todo: text }));
        } catch (err) {
          console.error('POST /todos error:', err.message);
          res.writeHead(400, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ error: 'Invalid JSON or DB error' }));
        }
      });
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

initDb().then(() => {
  server.listen(PORT, () => {
    console.log(`Server started in port ${PORT}`);
  });
});

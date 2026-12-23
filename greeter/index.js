const http = require('http');

const PORT = process.env.PORT || 3000;
const GREETING = process.env.GREETING || 'Hello from version 1';

const server = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end(`${GREETING}\n`);
});

server.listen(PORT, () => {
  console.log(`Greeter started on port ${PORT} with greeting: ${GREETING}`);
});

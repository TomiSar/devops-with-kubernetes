const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');

const PORT = process.env.PORT;
const IMAGE_URL = process.env.IMAGE_URL;
const IMAGE_DIR = process.env.IMAGE_DIR;
const IMAGE_FILE = process.env.IMAGE_FILE;
const CACHE_DURATION_MS =
  Number(process.env.CACHE_DURATION_MINUTES) * 60 * 1000;
const TODOS_API_PATH = process.env.TODOS_API_PATH;
const BACKEND_HEALTH_URL =
  process.env.BACKEND_HEALTH_URL || 'http://todo-backend-svc:2345/healthz';

const imagePath = path.join(IMAGE_DIR, IMAGE_FILE);
fs.mkdirSync(IMAGE_DIR, { recursive: true });

let isFetching = false;
let isHealthy = true;

const downloadImage = (url) => {
  if (isFetching) return;
  isFetching = true;

  const fetchUrl = (targetUrl) => {
    https
      .get(targetUrl, (res) => {
        if (
          res.statusCode >= 300 &&
          res.statusCode < 400 &&
          res.headers.location
        ) {
          fetchUrl(res.headers.location);
          return;
        }
        if (res.statusCode !== 200) {
          console.error(`Failed to download image: HTTP ${res.statusCode}`);
          isFetching = false;
          return;
        }

        const tempPath = `${imagePath}.tmp`;
        const fileStream = fs.createWriteStream(tempPath);
        res.pipe(fileStream);

        fileStream.on('finish', () => {
          fileStream.close(() => {
            fs.renameSync(tempPath, imagePath);
            console.log('New image cached successfully');
            isFetching = false;
          });
        });
      })
      .on('error', (err) => {
        console.error('Error downloading image:', err.message);
        isFetching = false;
      });
  };

  fetchUrl(url);
};

const ensureImage = () => {
  if (!fs.existsSync(imagePath)) {
    downloadImage(IMAGE_URL);
    return false;
  }
  const stats = fs.statSync(imagePath);
  const ageMs = Date.now() - stats.mtimeMs;
  if (ageMs > CACHE_DURATION_MS) {
    downloadImage(IMAGE_URL);
  }
  return true;
};

const checkBackendHealth = () =>
  new Promise((resolve, reject) => {
    const req = http.get(BACKEND_HEALTH_URL, (res) => {
      res.resume();
      if (res.statusCode === 200) {
        resolve();
      } else {
        reject(new Error(`Backend returned ${res.statusCode}`));
      }
    });
    req.on('error', (err) => reject(err));
    req.setTimeout(2000, () => req.destroy(new Error('Backend timeout')));
  });

ensureImage();

const server = http.createServer(async (req, res) => {
  if (req.method === 'GET' && req.url === '/') {
    if (!isHealthy) {
      res.writeHead(503, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`
        <!DOCTYPE html>
        <html>
          <head><title>System Failure</title></head>
          <body style="font-family: sans-serif; text-align: center; margin-top: 4rem; color: #b91c1c;">
            <h1>System Failure</h1>
            <p>The Todo App is currently unhealthy. Please wait for recovery.</p>
          </body>
        </html>
      `);
      return;
    }

    ensureImage();
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>The Project</title>
          <style>
            body { font-family: sans-serif; max-width: 700px; margin: 2rem auto; text-align: center; color: #222; }
            img { max-width: 240px; border-radius: 10px; box-shadow: 0 4px 12px rgba(0,0,0,0.15); margin-bottom: 1.5rem; }
            form { display: flex; gap: 0.5rem; justify-content: center; margin-bottom: 2rem; max-width: 500px; margin-left: auto; margin-right: auto; }
            input[type="text"] { flex: 1; padding: 0.6rem 0.8rem; font-size: 1rem; border: 1px solid #ccc; border-radius: 6px; }
            button { padding: 0.6rem 1.2rem; font-size: 0.95rem; background-color: #3cb371; color: white; border: none; border-radius: 6px; cursor: pointer; }
            button.mark-done-btn { background-color: #1976d2; padding: 0.45rem 0.9rem; font-size: 0.85rem; }
            button.break-btn { background-color: #dc2626; margin-top: 2rem; }
            ul { list-style: none; padding: 0; text-align: left; }
            li { display: flex; justify-content: space-between; align-items: center; background: #f8f9fa; border: 1px solid #e5e7eb; border-left: 4px solid #3cb371; padding: 0.9rem 1.1rem; margin-bottom: 0.7rem; border-radius: 6px; }
            li.done { border-left-color: #9ca3af; }
            li.done span.todo-text { text-decoration: line-through; color: #6b7280; }
            span.done-label { color: #2e7d32; font-weight: bold; font-size: 0.95rem; }
          </style>
        </head>
        <body>
          <h1>Todo App</h1>
          <img src="/image" alt="Random cached picture" />
          <form id="todo-form">
            <input id="todo-input" type="text" maxlength="140" placeholder="Enter a new todo (max 140 characters)" required />
            <button type="submit">Send</button>
          </form>
          <h2>Todos</h2>
          <ul id="todo-list"></ul>

          <button id="break-btn" class="break-btn" type="button">break the app</button>

          <script>
            const API_PATH = ${JSON.stringify(TODOS_API_PATH)};
            const listEl = document.getElementById('todo-list');
            const formEl = document.getElementById('todo-form');
            const inputEl = document.getElementById('todo-input');
            const breakBtn = document.getElementById('break-btn');

            const markDone = async (id) => {
              await fetch(\`\${API_PATH}/\${id}\`, { method: 'PUT' });
              await loadTodos();
            };

            const loadTodos = async () => {
              const res = await fetch(API_PATH);
              const todos = await res.json();
              listEl.innerHTML = '';
              todos.forEach((item) => {
                const li = document.createElement('li');
                if (item.done) li.className = 'done';

                const textSpan = document.createElement('span');
                textSpan.className = 'todo-text';
                textSpan.textContent = item.text;
                li.appendChild(textSpan);

                if (item.done) {
                  const doneSpan = document.createElement('span');
                  doneSpan.className = 'done-label';
                  doneSpan.textContent = 'Done';
                  li.appendChild(doneSpan);
                } else {
                  const btn = document.createElement('button');
                  btn.type = 'button';
                  btn.className = 'mark-done-btn';
                  btn.textContent = 'Mark done';
                  btn.addEventListener('click', () => markDone(item.id));
                  li.appendChild(btn);
                }

                listEl.appendChild(li);
              });
            };

            formEl.addEventListener('submit', async (e) => {
              e.preventDefault();
              const text = inputEl.value.trim();
              if (!text) return;
              await fetch(API_PATH, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ todo: text })
              });
              inputEl.value = '';
              await loadTodos();
            });

            breakBtn.addEventListener('click', async () => {
              await fetch('/break', { method: 'POST' });
              window.location.reload();
            });

            loadTodos();
          </script>
        </body>
      </html>
    `);
  } else if (req.method === 'GET' && req.url === '/image') {
    if (fs.existsSync(imagePath)) {
      res.writeHead(200, {
        'Content-Type': 'image/jpeg',
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(imagePath).pipe(res);
    } else {
      res.writeHead(503, { 'Content-Type': 'text/plain' });
      res.end('Image is being downloaded, please refresh\n');
    }
  } else if (req.method === 'POST' && req.url === '/break') {
    isHealthy = false;
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ status: 'broken' }));
  } else if (req.method === 'GET' && req.url === '/healthz') {
    if (!isHealthy) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'unhealthy' }));
      return;
    }

    try {
      await checkBackendHealth();
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'ok' }));
    } catch (err) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ status: 'backend unreachable' }));
    }
  } else {
    res.writeHead(404, { 'Content-Type': 'text/plain' });
    res.end('Not Found\n');
  }
});

server.listen(PORT, () => console.log(`Server started in port ${PORT}`));

import net from 'node:net';

const host = process.env.DB_HOST || '127.0.0.1';
const port = Number(process.env.DB_PORT || 5432);
const maxAttempts = 30;

function checkPort() {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host, port });
    socket.once('connect', () => {
      socket.destroy();
      resolve(true);
    });
    socket.once('error', () => {
      socket.destroy();
      resolve(false);
    });
  });
}

(async () => {
  for (let i = 1; i <= maxAttempts; i++) {
    if (await checkPort()) {
      console.log(`PostgreSQL ready at ${host}:${port}`);
      process.exit(0);
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  console.error(`Timed out waiting for PostgreSQL at ${host}:${port}`);
  process.exit(1);
})();

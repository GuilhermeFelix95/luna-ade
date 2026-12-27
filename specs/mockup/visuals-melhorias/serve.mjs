// Uso, na raiz do projeto: node specs/mockup/visuals-melhorias/serve.mjs
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = fileURLToPath(new URL('.', import.meta.url));
const front = fileURLToPath(new URL('../../../frontend', import.meta.url));
const { createServer } = await import(front + '/node_modules/vite/dist/node/index.js');
process.chdir(front);
const server = await createServer({
  root: front,
  configFile: front + '/vite.config.ts',
  plugins: [
    {
      name: 'demo-page',
      configureServer(s) {
        s.middlewares.use('/demo.html', (_, res) => {
          res.setHeader('content-type', 'text/html');
          res.end(readFileSync(here + 'demo.html'));
        });
      },
    },
    {
      name: 'fake-backend',
      enforce: 'pre',
      resolveId: (id) =>
        /bindings\/luna\/internal\/app(\/index(\.ts)?)?$/.test(id) ? here + 'fake.js' : null,
    },
  ],
  server: { host: '127.0.0.1', port: 5199, strictPort: true, fs: { allow: [front, here] } },
});
await server.listen();
console.log('http://127.0.0.1:5199/?cena=depois');

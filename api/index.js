import { createApp } from '../src/server.js';

let appPromise;

export default async function handler(req, res) {
  if (!appPromise) {
    appPromise = createApp({
      demo: process.env.DEMO !== 'false',
    }).then(({ app }) => app);
  }
  const app = await appPromise;
  return app(req, res);
}

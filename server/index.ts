import { createApp } from './app.js';

const port = Number(process.env.PORT ?? 3001);
const isProd = process.env.NODE_ENV === 'production';

const { app } = createApp({ serveStatic: isProd });

app.listen(port, () => {
  console.log(`QuillSpace API server listening on http://localhost:${port}`);
});

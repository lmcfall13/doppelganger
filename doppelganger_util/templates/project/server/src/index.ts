import { createApp } from './app';

const port = Number(process.env.PORT ?? 3000);

createApp().listen(port, () => {
  console.log(`__SLUG__ server listening on http://localhost:${port}`);
});

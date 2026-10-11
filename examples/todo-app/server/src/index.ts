import { createApp } from './app';
import { createMemoryStore } from './store/memoryStore';

const port = Number(process.env.PORT ?? 3000);

createApp(createMemoryStore()).listen(port, () => {
  console.log(`todo server listening on http://localhost:${port}`);
});

import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createApiClient } from './client';
import { createDoppelgangerServer } from './tools';

// The Doppelganger MCP server, over stdio. The chat panel's agent session starts it;
// it can also be attached to Claude Code by hand. DG_URL is where the Doppelganger
// server answers, http://127.0.0.1:4000 by default.

const server = createDoppelgangerServer(createApiClient(process.env.DG_URL ?? 'http://127.0.0.1:4000'));
await server.connect(new StdioServerTransport());

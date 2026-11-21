import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createApiClient } from './client';
import { createBuildServer } from './tools';

// Build's MCP server, over stdio. The agent panel's session starts it beside the
// doppelganger server; it can also be attached to Claude Code by hand. DG_URL is where
// the Doppelganger server answers, http://127.0.0.1:4000 by default.

const server = createBuildServer(createApiClient(process.env.DG_URL ?? 'http://127.0.0.1:4000'));
await server.connect(new StdioServerTransport());

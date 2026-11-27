import { ChatBusy, type ChatService } from '../agent/chat';
import { ApiError, match, readObject, send, text, type Routes } from './common';

// An agent panel's chat (vault/Decisions/0040). The Build agent's is at /api/chat and streams to
// the page as `chat` events; the Design agent's is at /api/design-chat (`design-chat` events) and
// the Test agent's at /api/test-chat (`test-chat` events). Each has the same routes:
//
// POST /api/chat                  {text, session?}: start a turn, or continue a session
// POST /api/chat/stop             interrupt the turn in progress
// GET  /api/chat/sessions         past conversations, newest first
// GET  /api/chat/sessions/:id     one conversation's messages

export function chatRoutes(chat: ChatService, base = '/api/chat'): Routes {
  return async ({ req, res, method, pathname: full, checkWrite, checkOrigin }) => {
    if (full !== base && !full.startsWith(`${base}/`)) return false;
    // Each agent's routes are the Build agent's, under its own base.
    const pathname = `/api/chat${full.slice(base.length)}`;
    if (pathname === '/api/chat' && method === 'POST') {
      checkWrite();
      const body = await readObject(req);
      const message = text(body, 'text', true).trim();
      if (!message) throw new ApiError(400, 'text is empty');
      try {
        chat.send(message, text(body, 'session'));
      } catch (error) {
        if (error instanceof ChatBusy) throw new ApiError(409, error.message);
        throw error;
      }
      send(res, 202, { started: true });
      return true;
    }

    if (pathname === '/api/chat/stop' && method === 'POST') {
      checkOrigin();
      await chat.stop();
      send(res, 200, { running: chat.running() });
      return true;
    }

    if (pathname === '/api/chat/sessions' && method === 'GET') {
      send(res, 200, { running: chat.running(), sessions: await chat.sessions() });
      return true;
    }

    const session = match('/api/chat/sessions/:id', pathname);
    if (session && method === 'GET') {
      send(res, 200, { id: session.id, turns: await chat.messages(session.id) });
      return true;
    }

    return false;
  };
}

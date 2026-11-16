import { ChatBusy, type ChatService } from '../agent/chat';
import { ApiError, match, readObject, send, text, type Routes } from './common';

// The agent panel's chat. The conversation streams to the page as `chat` events.
//
// POST /api/chat                  {text, session?}: start a turn, or continue a session
// POST /api/chat/stop             interrupt the turn in progress
// GET  /api/chat/sessions         past conversations, newest first
// GET  /api/chat/sessions/:id     one conversation's messages

export function chatRoutes(chat: ChatService): Routes {
  return async ({ req, res, method, pathname, checkWrite, checkOrigin }) => {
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

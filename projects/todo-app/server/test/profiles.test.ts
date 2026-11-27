import { integrationTest } from './spec';

// A token is the user's id, so {tokens.leia} is also leia's id.

integrationTest({
  id: 'T007',
  name: "Seeing someone's profile and adding them as a friend",
  given: { users: ['luke', 'leia'], todos: { leia: ['Secret plans', 'Fix the droid'] } },
  steps: [
    // Not friends yet, and nothing finished.
    {
      as: 'luke',
      request: { method: 'GET', path: '/users/{tokens.leia}/profile' },
      expect: {
        status: 200,
        body: { id: '{tokens.leia}', username: 'leia', avatarUrl: null, isFriend: false, streak: 0, doneToday: 0, history: [] },
      },
    },
    { as: 'luke', request: { method: 'GET', path: '/users/nobody/profile' }, expect: { status: 404, body: { error: 'No one has that profile' } } },
    // leia finishes a todo: it shows in her history, today's count and her streak.
    { as: 'leia', request: { method: 'GET', path: '/todos' }, expect: { status: 200 } },
    { as: 'leia', request: { method: 'PATCH', path: '/todos/{steps.2.body.0.id}', body: { done: true } }, expect: { status: 200 } },
    {
      as: 'luke',
      request: { method: 'GET', path: '/users/{tokens.leia}/profile' },
      expect: { status: 200, body: { isFriend: false, streak: 1, doneToday: 1, history: [{ title: 'Secret plans' }] } },
    },
    // Adding a friend answers their friends-card row; adding again answers the same row.
    {
      as: 'luke',
      request: { method: 'POST', path: '/friends', body: { userId: '{tokens.leia}' } },
      expect: { status: 200, body: { id: '{tokens.leia}', username: 'leia', avatarUrl: null, doneToday: 1, streak: 1 } },
    },
    {
      as: 'luke',
      request: { method: 'POST', path: '/friends', body: { userId: '{tokens.leia}' } },
      expect: { status: 200, body: { id: '{tokens.leia}', doneToday: 1 } },
    },
    // Friends both ways, once each.
    { as: 'luke', request: { method: 'GET', path: '/friends' }, expect: { status: 200, body: [{ username: 'leia' }] } },
    { as: 'leia', request: { method: 'GET', path: '/friends' }, expect: { status: 200, body: [{ username: 'luke' }] } },
    { as: 'luke', request: { method: 'GET', path: '/users/{tokens.leia}/profile' }, expect: { status: 200, body: { isFriend: true } } },
    // No one with that id, yourself, or no id at all.
    { as: 'luke', request: { method: 'POST', path: '/friends', body: { userId: 'nobody' } }, expect: { status: 404, body: { error: 'No one has that profile' } } },
    {
      as: 'luke',
      request: { method: 'POST', path: '/friends', body: { userId: '{tokens.luke}' } },
      expect: { status: 400, body: { error: "You can't add yourself as a friend" } },
    },
    { as: 'luke', request: { method: 'POST', path: '/friends', body: {} }, expect: { status: 400, body: { error: 'userId is required' } } },
    // Signed out, none of it answers.
    { request: { method: 'GET', path: '/users/{tokens.leia}/profile' }, expect: { status: 401 } },
    { request: { method: 'POST', path: '/friends', body: { userId: '{tokens.leia}' } }, expect: { status: 401 } },
  ],
});

integrationTest({
  id: 'T008',
  name: 'Seeing your own profile and changing your name',
  given: { users: ['luke', 'leia'] },
  steps: [
    { as: 'luke', request: { method: 'GET', path: '/me/profile' }, expect: { status: 200, body: { id: '{tokens.luke}', username: 'luke', avatarUrl: null } } },
    // Empty, too long, or someone else's name (ignoring capitals).
    { as: 'luke', request: { method: 'PATCH', path: '/me/profile', body: { username: '   ' } }, expect: { status: 400, body: { error: 'A name is 1 to 30 characters' } } },
    {
      as: 'luke',
      request: { method: 'PATCH', path: '/me/profile', body: { username: 'a'.repeat(31) } },
      expect: { status: 400, body: { error: 'A name is 1 to 30 characters' } },
    },
    { as: 'luke', request: { method: 'PATCH', path: '/me/profile', body: { username: 'LEIA' } }, expect: { status: 409, body: { error: 'Someone already goes by LEIA' } } },
    // A good name is trimmed and saved; changing only its capitals is fine.
    { as: 'luke', request: { method: 'PATCH', path: '/me/profile', body: { username: '  Luke S  ' } }, expect: { status: 200, body: { id: '{tokens.luke}', username: 'Luke S' } } },
    { as: 'luke', request: { method: 'PATCH', path: '/me/profile', body: { username: 'luke s' } }, expect: { status: 200, body: { username: 'luke s' } } },
    { as: 'luke', request: { method: 'GET', path: '/me/profile' }, expect: { status: 200, body: { username: 'luke s' } } },
    // The new name shows everywhere: friends' cards, profiles and login.
    { as: 'leia', request: { method: 'POST', path: '/friends', body: { userId: '{tokens.luke}' } }, expect: { status: 200, body: { username: 'luke s' } } },
    { as: 'leia', request: { method: 'GET', path: '/friends' }, expect: { status: 200, body: [{ username: 'luke s' }] } },
    { as: 'leia', request: { method: 'GET', path: '/users/{tokens.luke}/profile' }, expect: { status: 200, body: { username: 'luke s' } } },
    {
      request: { method: 'POST', path: '/auth/login', body: { username: 'luke s', password: 'password123' } },
      expect: { status: 200, body: { token: '{tokens.luke}', user: { username: 'luke s' } } },
    },
    { request: { method: 'GET', path: '/me/profile' }, expect: { status: 401 } },
  ],
});

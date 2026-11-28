// Build mode (Doppelgänger, vault/Decisions/0039). Doppelgänger's Build tab opens the app with
// ?doppelganger=build, to design every screen without logging in or touching the real server:
// - the navigator registers every screen, whatever state the app is in;
// - the app starts with whatever its gates need, such as a fake signed-in user;
// - request() in api/client.ts answers from api/fake.ts instead of the server.
// The Workstation opens the app without the flag, so there it runs for real.
export const BUILD_MODE =
  typeof window !== 'undefined' && new URLSearchParams(window.location?.search ?? '').get('doppelganger') === 'build';

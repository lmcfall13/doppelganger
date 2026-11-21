// The server's address. localhost works for the web build and the iOS simulator. Doppelgänger
// sets EXPO_PUBLIC_API_URL when it runs the server on another port.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:3000';

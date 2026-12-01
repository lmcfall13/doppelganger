// Interactions: what a person can press in the phone app (app/src), and the server calls each
// press leads to.
//
// How this app is written, and so how it is read:
// - Buttons are the app's own components (AppButton, Chips, StateView, Screen, the sheets …).
//   Each place one is used with a handler is the interaction (`components: 'usage'`), named by
//   its `label` where it has one.
// - Server calls go through one axios instance, in app/src/services/api.ts:
//   call((c) => c.post(`/accounts/${id}/charge`, body)). A call of get/post/put/patch/delete
//   on an AxiosInstance is a request; its first argument is the path.
// - Backups are downloaded outside axios: File.downloadFileAsync(url, …) on a phone and
//   downloadWithToken(url, …) in a browser. Both are a GET of the address they are given.
// - Screens use TanStack Query: mutation.mutate(…) runs the mutation's functions, and
//   query.refetch() runs the query's. The kit's reader follows both.
// Not listed: the reads React Query repeats by itself after a change (invalidateQueries), and
// what arrives over the live channel (Socket.IO, app/src/hooks/use-realtime.ts).
const kit = await import(process.env.DG_KIT);
const { Node } = kit.tsMorph;
const VERBS = new Set(['get', 'post', 'put', 'patch', 'delete']);

function request(call) {
  const callee = call.getExpression();
  if (Node.isPropertyAccessExpression(callee) && VERBS.has(callee.getName())) {
    const type = callee.getExpression().getType();
    const name = type.getSymbol()?.getName() ?? type.getAliasSymbol()?.getName();
    return name === 'AxiosInstance' ? { method: callee.getName(), path: call.getArguments()[0] } : null;
  }
  const text = callee.getText();
  if (text === 'File.downloadFileAsync' || text === 'downloadWithToken') return { method: 'get', path: call.getArguments()[0] };
  return null;
}

await kit.main(() => kit.extractor.interactions({ client: 'app', sources: ['src/**/*.{ts,tsx}'], naming: ['label'], components: 'usage', request }));

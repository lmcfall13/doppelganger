// Screens: the screens registered as <Stack.Screen> in the navigator.
const kit = await import(process.env.DG_KIT);

await kit.main(() => kit.extractor.screens({ client: 'mobile', navigator: 'mobile/src/navigation/RootNavigator.tsx', screensDir: 'mobile/src/screens' }));

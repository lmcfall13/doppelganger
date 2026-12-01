// Screens adapter: the phone app's screens and how they link, read from the navigator.
import { adapt } from '@doppelganger/adapters/kit';

await adapt((context, { helpers, extractor }) => ({ screens: extractor.findScreens(context.projectDir, helpers.where(context).layout) }));

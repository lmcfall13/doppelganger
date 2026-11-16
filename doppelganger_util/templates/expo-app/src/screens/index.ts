import type { ComponentType } from 'react';
import type { ScreenProps } from '../navigation';

// The app's screens, in order: the first one opens first.
// Doppelgänger adds an entry here when you add a screen.
export const screens: { name: string; title: string; component: ComponentType<ScreenProps> }[] = [];

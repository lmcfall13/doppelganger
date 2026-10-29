// A small library in the shape of chart.js: classes, plugins as objects, and
// a namespace export. Its API file is this one.
export * from './chart';
export { default as Legend, LegendBox } from './plugins/legend.js';

import * as helpers from './helpers';
export { helpers };

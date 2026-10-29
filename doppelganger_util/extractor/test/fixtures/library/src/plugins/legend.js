export default {
  id: 'legend',
  afterUpdate(chart) {
    return draw(chart);
  },
  beforeDraw: (chart) => chart,
};

function draw(chart) {
  return chart;
}

export class LegendBox {
  fit() {
    return this.measure();
  }

  /** @private */
  measure() {
    return 0;
  }
}

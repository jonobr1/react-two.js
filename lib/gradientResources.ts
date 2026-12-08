import type { LinearGradient } from 'two.js/src/effects/linear-gradient';
import type { RadialGradient } from 'two.js/src/effects/radial-gradient';
import { enableRasterStopOpacity } from './gradientRasterOpacity';

export type GradientResource = LinearGradient | RadialGradient;

type PaintConsumer = {
  fill?: unknown;
  stroke?: unknown;
  children?: readonly PaintConsumer[];
};

const consumers = new Set<PaintConsumer>();
const retired = new Set<GradientResource>();
const observed = new WeakSet<GradientResource>();
let scheduled = false;

function usedPaints() {
  const paints = new Set<unknown>();
  const visited = new Set<PaintConsumer>();
  function visit(consumer: PaintConsumer) {
    if (visited.has(consumer)) return;
    visited.add(consumer);
    // A Group cascades paint to its children. Its cached style can outlive
    // those assignments, and imported SVG children can also hold the paint.
    if (consumer.children) {
      consumer.children.forEach(visit);
    } else {
      paints.add(consumer.fill);
      paints.add(consumer.stroke);
    }
  }
  consumers.forEach(visit);
  return paints;
}

export function collectGradients() {
  if (scheduled || retired.size === 0) return;
  scheduled = true;
  queueMicrotask(() => {
    scheduled = false;
    if (retired.size === 0) return;
    const used = usedPaints();
    for (const gradient of retired) {
      if (used.has(gradient)) continue;
      retired.delete(gradient);
      gradient.dispose();
      const stops = gradient.stops;
      stops?.splice(0, stops.length);
    }
  });
}

export function trackGradientConsumer(object: PaintConsumer) {
  consumers.add(object);
  return () => { consumers.delete(object); collectGradients(); };
}

export function ownGradient(gradient: GradientResource) {
  retired.delete(gradient);
  if (!observed.has(gradient)) {
    observed.add(gradient);
    enableRasterStopOpacity(gradient);
    // Two.js 0.8.26 unbinds the shape's change handler when fill/stroke is
    // replaced, including ref writes in paused scenes with no React commit.
    const unbind = gradient.unbind;
    gradient.unbind = function (this: GradientResource, ...args: Parameters<typeof unbind>) {
      const result = unbind.apply(this, args);
      if (retired.has(this)) collectGradients();
      return result;
    };
  }
  return () => { retired.add(gradient); collectGradients(); };
}

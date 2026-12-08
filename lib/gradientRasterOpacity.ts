import Two from 'two.js';
import type { GradientResource } from './gradientResources';

type RasterStop = { _color: string; opacity: number };
type GradientRenderer = {
  render(this: GradientResource, context: CanvasRenderingContext2D, parent: unknown): unknown;
};

const gradients = new WeakSet<GradientResource>();
let installed = false;

export function enableRasterStopOpacity(gradient: GradientResource) {
  gradients.add(gradient);
  if (installed) return;
  installed = true;

  for (const renderer of [Two.CanvasRenderer.Utils, Two.WebGLRenderer.Utils]) {
    for (const type of ['linear-gradient', 'radial-gradient'] as const) {
      const effect = renderer[type] as GradientRenderer;
      const render = effect.render;
      effect.render = function (context, parent) {
        if (!gradients.has(this)) return render.call(this, context, parent);

        // Two.js 0.8.26 reads _color alone when populating CanvasGradient.
        // Compose opacity with any alpha already in the CSS color for this
        // raster render. SVG continues to use the original color and opacity.
        let originalColors: Map<RasterStop, string> | undefined;
        try {
          for (const stop of (this.stops ?? []) as unknown as RasterStop[]) {
            if (!(stop.opacity < 1) || originalColors?.has(stop)) continue;
            const color = stop._color;
            (originalColors ??= new Map()).set(stop, color);
            stop._color = `color-mix(in srgb, ${color} ${Math.max(0, stop.opacity) * 100}%, transparent)`;
          }
          return render.call(this, context, parent);
        } finally {
          originalColors?.forEach((color, stop) => { stop._color = color; });
        }
      };
    }
  }
}

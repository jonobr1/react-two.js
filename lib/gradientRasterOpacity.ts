import Two from 'two.js';
import type { GradientResource } from './gradientResources';

type RasterGradientContext = Pick<
  CanvasRenderingContext2D, 'canvas' | 'createLinearGradient' | 'createRadialGradient'
>;
type GradientRenderer = {
  render(this: GradientResource, context: RasterGradientContext, parent: unknown): unknown;
};
type RasterGradientState = {
  _renderer: {
    effect?: unknown;
    onBeforeRender?: () => void;
    type: string;
  };
  _flagSpread: boolean;
  _flagStops: boolean;
  _flagUnits: boolean;
  _flagEndPoints?: boolean;
  _flagCenter?: boolean;
  _flagFocal?: boolean;
  _flagRadius?: boolean;
  _update: () => unknown;
};

const gradients = new WeakSet<GradientResource>();
const linearUpdate = (Two.LinearGradient.prototype as unknown as RasterGradientState)._update;
const radialUpdate = (Two.RadialGradient.prototype as unknown as RasterGradientState)._update;
let installed = false;

function canReuseEffect(gradient: GradientResource) {
  const state = gradient as unknown as RasterGradientState;
  if (
    !state._renderer.effect ||
    typeof state._renderer.onBeforeRender === 'function' ||
    state._flagSpread ||
    state._flagStops ||
    state._flagUnits
  ) {
    return false;
  }

  if (state._renderer.type === 'linear-gradient') {
    return !state._flagEndPoints && state._update === linearUpdate;
  }
  return !state._flagCenter &&
    !state._flagFocal &&
    !state._flagRadius &&
    state._update === radialUpdate;
}

export function enableRasterStopOpacity(gradient: GradientResource) {
  gradients.add(gradient);
  if (installed) return;
  installed = true;

  for (const renderer of [Two.CanvasRenderer.Utils, Two.WebGLRenderer.Utils]) {
    for (const type of ['linear-gradient', 'radial-gradient'] as const) {
      const effect = renderer[type] as GradientRenderer;
      const render = effect.render;
      effect.render = function (context, parent) {
        if (!gradients.has(this) || canReuseEffect(this)) {
          return render.call(this, context, parent);
        }

        let restoreAddColorStop: (() => void) | undefined;
        const applyOpacity = (rasterGradient: CanvasGradient) => {
          const stops = this.stops;
          if (!stops.some(stop => stop.opacity < 1)) return rasterGradient;

          // Two.js adds its stops in collection order. Apply opacity at this
          // boundary, after the gradient has fired its Two.js change event.
          const addColorStop = rasterGradient.addColorStop;
          const descriptor = Object.getOwnPropertyDescriptor(rasterGradient, 'addColorStop');
          restoreAddColorStop = () => {
            if (descriptor) Object.defineProperty(rasterGradient, 'addColorStop', descriptor);
            else Reflect.deleteProperty(rasterGradient, 'addColorStop');
            restoreAddColorStop = undefined;
          };
          let index = 0;
          rasterGradient.addColorStop = (offset, color) => {
            const opacity = stops[index++].opacity;
            if (index === stops.length) restoreAddColorStop?.();
            const composed = opacity < 1
              ? `color-mix(in srgb, ${color} ${Math.max(0, opacity) * 100}%, transparent)`
              : color;
            addColorStop.call(rasterGradient, offset, composed);
          };
          return rasterGradient;
        };

        try {
          return render.call(this, {
            canvas: context.canvas,
            createLinearGradient: (...args) => applyOpacity(context.createLinearGradient(...args)),
            createRadialGradient: (...args) => applyOpacity(context.createRadialGradient(...args)),
          }, parent);
        } finally {
          restoreAddColorStop?.();
        }
      };
    }
  }
}

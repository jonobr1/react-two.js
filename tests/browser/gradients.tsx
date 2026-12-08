import { createRef, memo } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import Two from 'two.js';
import { Canvas, LinearGradient, RadialGradient, Rectangle, Stop, useTwo } from '../../lib/main';

const output = document.querySelector('#results')!;
const messages: string[] = [];
let two: Two | null = null;
// eslint-disable-next-line react-refresh/only-export-components
function Probe() { two = useTwo().two; return null; }
function assert(value: unknown, message: string): asserts value {
  if (!value) throw new Error(message);
}
const tick = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));

// eslint-disable-next-line react-refresh/only-export-components
const Overlap = memo(function Overlap({ color }: { color: string }) {
  return <Rectangle id={`overlap-${color}`} x={80} y={88} width={18} height={18} fill={color} stroke="none" />;
});

async function run() {
  for (const type of ['svg', 'canvas', 'webgl'] as const) {
    for (const kind of ['linear', 'radial'] as const) {
      const container = document.createElement('div');
      document.querySelector('#test-root')!.append(container);
      two = null;
      const root = createRoot(container);
      const ref = createRef<Two.LinearGradient & Two.RadialGradient>();
      const rect = createRef<Two.Rectangle>();
      const Gradient = kind === 'linear' ? LinearGradient : RadialGradient;
      const colorsWithAlpha = { blue: 'rgba(0, 0, 255, 0.5)', red: 'rgba(255, 0, 0, 0.5)' };
      const draw = (reverse: boolean, opacity?: number, translucentColor = false) => <Canvas type={type} width={100} height={100} ratio={1}>
        <Gradient ref={ref} x1={-50} x2={50} radius={50} units="userSpaceOnUse">
          {gradient => <>
            {(reverse ? ['blue', 'red'] as const : ['red', 'blue'] as const).map((color, i) => (
              <Stop
                key={color}
                color={translucentColor ? colorsWithAlpha[color] : color}
                offset={i}
                opacity={opacity}
              />
            ))}
            <Rectangle ref={rect} x={50} y={50} width={100} height={100} fill={gradient} stroke="none" />
            <>{(reverse ? ['blue', 'red'] : ['red', 'blue']).map(color => <Overlap key={color} color={color} />)}</>
          </>}
        </Gradient><Probe />
      </Canvas>;
      flushSync(() => root.render(draw(false)));
      for (let attempt = 0; attempt < 30 && !two; attempt++) await tick();
      assert(two, `${type}: mounted`);
      two.update();
      const gradient = ref.current!;
      assert(gradient.stops.length === 2 && rect.current!.fill === gradient, `${type}/${kind}: binding`);
      const element = two.renderer.domElement;
      // Sample a real renderer, including GPU output through a 2D copy.
      const sample = (x = kind === 'linear' ? 10 : 50, y = 50) => {
        const copy = document.createElement('canvas'); copy.width = copy.height = 100;
        const ctx = copy.getContext('2d')!;
        ctx.drawImage(element as HTMLCanvasElement, 0, 0);
        return ctx.getImageData(x, y, 1, 1).data;
      };
      if (type === 'svg') {
        const stops = element.querySelectorAll('stop');
        assert(stops.length === 2 && stops[0].getAttribute('stop-color') === 'red', 'SVG stop colors');
      } else {
        const pixel = sample();
        assert(pixel[0] > pixel[2] + 100 && pixel[3] > 200, `${type}/${kind}: red pixel ${pixel}`);
      }
      function checkTopmost(color: 'red' | 'blue') {
        if (type === 'svg') {
          const shapes = element.querySelectorAll('[id^="overlap-"]');
          assert(shapes[shapes.length - 1]?.id === `overlap-${color}`, `${type}/${kind}: expected topmost ${color}`);
        } else {
          const pixel = sample(80, 88);
          assert(pixel[color === 'red' ? 0 : 2] > 245
            && pixel[color === 'red' ? 2 : 0] < 10
            && pixel[3] > 245, `${type}/${kind}: expected topmost ${color}, got ${pixel}`);
        }
      }
      checkTopmost('blue');
      flushSync(() => root.render(draw(true)));
      two.update();
      checkTopmost('red');
      assert(ref.current === gradient && gradient.stops[0].color === 'blue', `${type}/${kind}: keyed reorder`);
      if (type !== 'svg') {
        const pixel = sample();
        assert(pixel[2] > pixel[0] + 100 && pixel[3] > 200, `${type}/${kind}: blue pixel ${pixel}`);
      } else {
        assert(element.querySelector('stop')?.getAttribute('stop-color') === 'blue', 'SVG updated stop color');
      }
      flushSync(() => root.render(draw(true, 0.25)));
      two.update();
      if (type === 'svg') {
        assert(element.querySelector('stop')?.getAttribute('stop-opacity') === '0.25', 'SVG updated stop opacity');
      } else {
        const pixel = sample();
        assert(Math.abs(pixel[3] - 64) <= 2, `${type}/${kind}: quarter opacity pixel ${pixel}`);
        flushSync(() => root.render(draw(true, 0.5, true)));
        two.update();
        const combined = sample();
        assert(Math.abs(combined[3] - 64) <= 2, `${type}/${kind}: combined alpha pixel ${combined}`);
        assert(gradient.stops[0].color === 'rgba(0, 0, 255, 0.5)', `${type}/${kind}: original stop color`);

        let callbackColor: string | undefined;
        const updateColors = () => {
          callbackColor = gradient.stops[0].color;
          gradient.stops.forEach(stop => { stop.color = 'lime'; });
        };
        gradient.bind('change', updateColors);
        gradient.stops.forEach(stop => { stop.opacity = 0.25; });
        two.update();
        gradient.unbind('change', updateColors);
        assert(callbackColor === colorsWithAlpha.blue, `${type}/${kind}: callback read ${callbackColor}`);
        assert(gradient.stops.every(stop => stop.color === 'lime'), `${type}/${kind}: callback writes persist`);
        const changed = sample();
        assert(changed[1] > 245 && Math.abs(changed[3] - 64) <= 2, `${type}/${kind}: callback colors and opacity ${changed}`);
      }
      flushSync(() => root.unmount());
      await Promise.resolve();
      assert(gradient.stops.length === 0, `${type}/${kind}: ownership cleanup`);
      assert(!gradient.renderer.effect, `${type}/${kind}: raster effect released`);
      assert(!element.querySelector('linearGradient, radialGradient'), `${type}/${kind}: definitions removed`);
      container.remove();
      const callbackCheck = type === 'svg' ? '' : ', color writes in callbacks';
      messages.push(`PASS ${type}/${kind}: fill binding, rendered colors and opacity, keyed updates${callbackCheck}, cleanup`);
      output.textContent = messages.join('\n');
    }
  }
  output.textContent += '\nALL 6 GRADIENT RENDERER CHECKS PASSED';
}
void run().catch(error => { output.textContent = `${messages.join('\n')}\nFAIL ${String(error)}`; });

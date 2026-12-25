import React, { createRef, memo, useState } from 'react';
import { act, render } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import Two from 'two.js';
import { Canvas, Circle, Group, LinearGradient, RadialGradient, Rectangle, Stop, useTwo, type RefStop } from '../lib/main';

const settle = () => act(async () => { await Promise.resolve(); });

for (const Gradient of [LinearGradient, RadialGradient]) {
  describe(Gradient === LinearGradient ? 'LinearGradient composition' : 'RadialGradient composition', () => {
    it('binds fill and stroke, forwards stops, updates and resets stop props', () => {
      const ref = createRef<RefStop>();
      const shape = createRef<Two.Circle>();
      const second = createRef<Two.Rectangle>();
      const draw = (custom: boolean) => <Canvas><Gradient>{gradient => <>
        <Stop ref={ref} {...(custom ? { offset: 0.3, color: 'red', opacity: 0.4 } : {})} />
        <Circle ref={shape} radius={10} fill={gradient} />
        <Rectangle ref={second} width={20} height={20} stroke={gradient} />
      </>}</Gradient></Canvas>;
      const view = render(draw(true));
      const gradient = shape.current!.fill as Two.LinearGradient;
      expect(gradient.stops).toEqual([ref.current]);
      expect(second.current!.stroke).toBe(gradient);
      expect([ref.current!.offset, ref.current!.color, ref.current!.opacity]).toEqual([0.3, 'red', 0.4]);
      view.rerender(draw(false));
      expect(shape.current!.fill).toBe(gradient);
      expect([ref.current!.offset, ref.current!.color, ref.current!.opacity]).toEqual([0, '#fff', 1]);
    });

    it('can render a bound gradient before its first stop mounts', () => {
      const ref = createRef<Two.LinearGradient & Two.RadialGradient>();
      let two!: Two;
      function Probe() { two = useTwo().two!; return null; }
      const draw = (withStop: boolean) => <Canvas type="svg">
        <Gradient ref={ref}>{gradient => <>
          {withStop && <Stop color="red" />}
          <Circle fill={gradient} radius={10} />
        </>}</Gradient>
        <Probe />
      </Canvas>;
      const view = render(draw(false));
      two.update();
      expect(ref.current!.stops).toHaveLength(0);
      view.rerender(draw(true));
      two.update();
      expect(two.renderer.domElement.querySelector('stop')?.getAttribute('stop-color')).toBe('red');
      view.rerender(draw(false));
      two.update();
      expect(two.renderer.domElement.querySelector('stop')).toBeNull();
    });

    it('reorders keyed memo stops across fragments and removes/adds stops', () => {
      const ref = createRef<Two.LinearGradient & Two.RadialGradient>();
      const Item = memo(({ color }: { color: string }) => <Stop color={color} />);
      const draw = (colors: string[]) => <Canvas><Gradient ref={ref}>
        <>{colors.map(color => <Item key={color} color={color} />)}</>
      </Gradient></Canvas>;
      const view = render(draw(['red', 'blue', 'green']));
      const blue = ref.current!.stops[1];
      view.rerender(draw(['green', 'blue', 'red']));
      expect(ref.current!.stops.map(s => s.color)).toEqual(['green', 'blue', 'red']);
      expect(ref.current!.stops[1]).toBe(blue);
      view.rerender(draw(['blue', 'yellow']));
      expect(ref.current!.stops.map(s => s.color)).toEqual(['blue', 'yellow']);
    });

    it.each(['Canvas', 'Group'] as const)('reorders memoized shapes inside a gradient without moving its %s siblings', (container) => {
      const group = createRef<Two.Group>();
      const before = createRef<Two.Circle>();
      const after = createRef<Two.Circle>();
      const front = createRef<Two.Circle>();
      const back = createRef<Two.Circle>();
      const shapeRefs = { front, back };
      const Marker = memo(({ id, shapeRef }: { id: string; shapeRef: typeof before }) => (
        <Circle id={id} ref={shapeRef} radius={10} />
      ));
      let reverse!: () => void;
      let two!: Two;
      function Probe() { two = useTwo().two!; return null; }
      function Layers() {
        const [reversed, setReversed] = useState(false);
        reverse = () => setReversed(value => !value);
        const order = reversed ? ['front', 'back'] as const : ['back', 'front'] as const;
        return <Gradient>{() => <>
          <Stop color="red" />
          <React.Fragment key="layers">
            {order.map(id => <Marker key={id} id={id} shapeRef={shapeRefs[id]} />)}
          </React.Fragment>
        </>}</Gradient>;
      }
      const draw = (moveLayer = false) => {
        const first = <Marker key="before" id="before" shapeRef={before} />;
        const layers = <Layers key="gradient" />;
        const children = [
          ...(moveLayer ? [layers, first] : [first, layers]),
          <Marker key="after" id="after" shapeRef={after} />,
        ];
        return <Canvas type="svg">
          {container === 'Group' ? <Group ref={group}>{children}</Group> : children}
          <Probe />
        </Canvas>;
      };

      const view = render(draw());
      const parent = group.current ?? two.scene;
      const first = before.current!;
      const last = after.current!;
      const originallyFront = front.current!;
      const originallyBack = back.current!;
      expect(Array.from(parent.children)).toEqual([first, originallyBack, originallyFront, last]);

      act(() => reverse());
      expect(Array.from(parent.children)).toEqual([first, originallyFront, originallyBack, last]);
      two.update();
      const renderedOrder = Array.from(two.renderer.domElement.querySelectorAll('path')).map(element => element.id);
      expect(renderedOrder).toEqual(['before', 'front', 'back', 'after']);

      view.rerender(draw(true));
      expect(Array.from(parent.children)).toEqual([originallyFront, originallyBack, first, last]);
      expect(front.current).toBe(originallyFront);
      expect(back.current).toBe(originallyBack);
    });

    it('handles locally updated children without rerendering the resource', () => {
      const ref = createRef<Two.LinearGradient & Two.RadialGradient>();
      let toggle!: () => void;
      function Stops() {
        const [visible, set] = useState(true);
        toggle = () => set(v => !v);
        return <><Stop color="red" />{visible && <Stop color="blue" />}</>;
      }
      render(<Canvas><Gradient ref={ref}><Stops /></Gradient></Canvas>);
      expect(ref.current!.stops.length).toBe(2);
      act(() => toggle());
      expect(ref.current!.stops.map(s => s.color)).toEqual(['red']);
      act(() => toggle());
      expect(ref.current!.stops.map(s => s.color)).toEqual(['red', 'blue']);
    });

    it('detaches replaced and retired borrowed stops while keeping their other listeners', async () => {
      const ref = createRef<Two.LinearGradient & Two.RadialGradient>();
      const borrowed = new Two.Stop(0, 'red');
      const replacement = new Two.Stop(1, 'green');
      const listener = vi.fn();
      const replacementListener = vi.fn();
      const unbind = vi.spyOn(borrowed, 'unbind');
      const unbindReplacement = vi.spyOn(replacement, 'unbind');
      borrowed.bind('change', listener);
      replacement.bind('change', replacementListener);
      const draw = (stop: Two.Stop) => <Canvas><Gradient ref={ref} stops={[stop]}>
        <Stop color="blue" />
      </Gradient></Canvas>;
      const view = render(draw(borrowed));
      const gradient = ref.current!;
      expect(gradient.stops.map(s => s.color)).toEqual(['red', 'blue']);
      expect(borrowed.parent).toBe(gradient);
      view.rerender(draw(replacement));
      expect(gradient.stops.map(s => s.color)).toEqual(['green', 'blue']);
      expect(borrowed.parent).toBeUndefined();
      expect(unbind).toHaveBeenCalledWith('change', expect.any(Function));

      view.unmount();
      await settle();
      expect(replacement.parent).toBeUndefined();
      expect(unbindReplacement).toHaveBeenCalledWith('change', expect.any(Function));
      expect(gradient.stops).toHaveLength(0);
      borrowed.trigger('change');
      replacement.trigger('change');
      expect(listener).toHaveBeenCalledOnce();
      expect(replacementListener).toHaveBeenCalledOnce();
    });

    it.each(['retires', 'updates'] as const)('transfers a borrowed stop when its original gradient %s', async (sourceAction) => {
      const source = createRef<Two.LinearGradient & Two.RadialGradient>();
      const target = createRef<Two.LinearGradient & Two.RadialGradient>();
      const borrowed = new Two.Stop(0, 'red');
      const stops = [borrowed];
      let two!: Two;
      function Probe() { two = useTwo().two!; return null; }
      const draw = (transferred: boolean) => <Canvas type="svg">
        {transferred && <Gradient key="target" id="target" ref={target} stops={stops}>
          {fill => <Circle fill={fill} radius={10} />}
        </Gradient>}
        {(!transferred || sourceAction === 'updates') && (
          <Gradient key="source" id="source" ref={source} stops={transferred ? [] : stops}>
            {fill => <Circle fill={fill} radius={10} />}
          </Gradient>
        )}
        <Probe key="probe" />
      </Canvas>;
      const view = render(draw(false));
      const original = source.current!;
      two.update();
      expect(two.renderer.domElement.querySelector('#source stop')?.getAttribute('stop-color')).toBe('red');

      view.rerender(draw(true));
      two.update();
      const element = two.renderer.domElement.querySelector('#target stop');
      expect(element?.getAttribute('stop-color')).toBe('red');

      await settle();
      expect(original.stops).toHaveLength(0);
      expect(borrowed.parent === target.current).toBe(true);
      expect(borrowed.renderer.elem).toBe(element);
      borrowed.color = 'blue';
      two.update();
      expect(element?.getAttribute('stop-color')).toBe('blue');
    });

    it('preserves imperative stops when no declarative stops are present', async () => {
      const ref = createRef<Two.LinearGradient & Two.RadialGradient>();
      const stop = new Two.Stop(0, 'red');
      const fromProp = new Two.Stop(1, 'green');
      const draw = (units: 'objectBoundingBox' | 'userSpaceOnUse', stops?: Two.Stop[]) => <Canvas>
        <Gradient ref={ref} units={units} stops={stops} />
        {units === 'userSpaceOnUse' && <Gradient><Stop color="blue" /></Gradient>}
      </Canvas>;
      const view = render(draw('objectBoundingBox'));
      const gradient = ref.current!;
      gradient.stops = [stop];
      view.rerender(draw('userSpaceOnUse'));
      await settle();
      expect(Array.from(gradient.stops)).toEqual([stop]);

      view.rerender(draw('userSpaceOnUse', [fromProp]));
      expect(Array.from(gradient.stops)).toEqual([fromProp]);
      view.rerender(draw('objectBoundingBox'));
      expect(gradient.stops).toHaveLength(0);
      gradient.stops.push(stop);
      view.rerender(draw('userSpaceOnUse'));
      await settle();
      expect(Array.from(gradient.stops)).toEqual([stop]);
    });
  });
}

it.each([
  ['Canvas', 'linear-gradient', Two.CanvasRenderer.Utils, LinearGradient],
  ['Canvas', 'radial-gradient', Two.CanvasRenderer.Utils, RadialGradient],
  ['WebGL', 'linear-gradient', Two.WebGLRenderer.Utils, LinearGradient],
  ['WebGL', 'radial-gradient', Two.WebGLRenderer.Utils, RadialGradient],
] as const)('%s %s keeps stop reads and writes intact in change callbacks', (_renderer, type, renderer, Gradient) => {
  const gradientRef = createRef<Two.LinearGradient & Two.RadialGradient>();
  const stopRef = createRef<Two.Stop>();
  render(<Gradient ref={gradientRef} units="userSpaceOnUse"><Stop ref={stopRef} color="red" opacity={0.25} /></Gradient>);
  const gradient = gradientRef.current!;
  const stop = stopRef.current!;
  const onChange = vi.fn(() => {
    const originalColor = stop.color;
    stop.color = 'blue';
    return originalColor;
  });
  gradient.bind('change', onChange);
  const addColorStop = vi.fn();
  const effect = { addColorStop };
  const context = {
    canvas: { getContext: vi.fn(() => ({})) },
    createLinearGradient: () => effect,
    createRadialGradient: () => effect,
  };

  renderer[type].render.call(gradient, context, {});

  expect(onChange).toHaveReturnedWith('red');
  expect(stop.color).toBe('blue');
  expect(addColorStop).toHaveBeenCalledWith(0, 'color-mix(in srgb, blue 25%, transparent)');
  expect(gradient.renderer.effect).toBe(effect);
  expect(effect.addColorStop).toBe(addColorStop);
});

it.each([
  ['Canvas', 'linear-gradient', Two.CanvasRenderer.Utils, LinearGradient],
  ['Canvas', 'radial-gradient', Two.CanvasRenderer.Utils, RadialGradient],
  ['WebGL', 'linear-gradient', Two.WebGLRenderer.Utils, LinearGradient],
  ['WebGL', 'radial-gradient', Two.WebGLRenderer.Utils, RadialGradient],
] as const)('%s %s composes opacity after render callbacks dirty a cached effect', (_renderer, type, renderer, Gradient) => {
  const gradientRef = createRef<Two.LinearGradient & Two.RadialGradient>();
  const stopRef = createRef<Two.Stop>();
  render(<Gradient ref={gradientRef} units="userSpaceOnUse"><Stop ref={stopRef} color="red" opacity={0.25} /></Gradient>);
  const gradient = gradientRef.current!;
  const stop = stopRef.current!;
  const effects: Array<{ addColorStop: ReturnType<typeof vi.fn> }> = [];
  const context = {
    canvas: { getContext: vi.fn(() => ({})) },
    createLinearGradient: () => {
      const effect = { addColorStop: vi.fn() };
      effects.push(effect);
      return effect;
    },
    createRadialGradient: () => {
      const effect = { addColorStop: vi.fn() };
      effects.push(effect);
      return effect;
    },
  };
  const parent = {};

  renderer[type].render.call(gradient, context, parent);
  gradient._renderer.onBeforeRender = () => {
    gradient._renderer.onBeforeRender = undefined;
    stop.opacity = 0.5;
  };
  renderer[type].render.call(gradient, context, parent);

  expect(effects).toHaveLength(2);
  expect(effects[1].addColorStop).toHaveBeenCalledWith(
    0,
    'color-mix(in srgb, red 50%, transparent)'
  );
});

it.each([
  ['Canvas', 'linear-gradient', Two.CanvasRenderer.Utils, LinearGradient],
  ['Canvas', 'radial-gradient', Two.CanvasRenderer.Utils, RadialGradient],
  ['WebGL', 'linear-gradient', Two.WebGLRenderer.Utils, LinearGradient],
  ['WebGL', 'radial-gradient', Two.WebGLRenderer.Utils, RadialGradient],
] as const)('%s %s composes opacity after _update dirties a cached effect', (_renderer, type, renderer, Gradient) => {
  const gradientRef = createRef<Two.LinearGradient & Two.RadialGradient>();
  const stopRef = createRef<Two.Stop>();
  render(<Gradient ref={gradientRef} units="userSpaceOnUse"><Stop ref={stopRef} color="red" opacity={0.25} /></Gradient>);
  const gradient = gradientRef.current!;
  const stop = stopRef.current!;
  const effects: Array<{ addColorStop: ReturnType<typeof vi.fn> }> = [];
  const context = {
    canvas: { getContext: vi.fn(() => ({})) },
    createLinearGradient: () => {
      const effect = { addColorStop: vi.fn() };
      effects.push(effect);
      return effect;
    },
    createRadialGradient: () => {
      const effect = { addColorStop: vi.fn() };
      effects.push(effect);
      return effect;
    },
  };
  const parent = {};

  renderer[type].render.call(gradient, context, parent);
  gradient.bind('change', () => { stop.opacity = 0.5; });
  (gradient as unknown as { _flagSpread: boolean })._flagSpread = true;
  renderer[type].render.call(gradient, context, parent);

  expect(effects).toHaveLength(2);
  expect(effects[1].addColorStop).toHaveBeenCalledWith(
    0,
    'color-mix(in srgb, red 50%, transparent)'
  );
});

it('retains shared stops after owner unmount and disposes after last consumer releases', async () => {
  let gradient!: Two.LinearGradient;
  const shape = createRef<Two.Circle>();
  function App({ owner, use }: { owner: boolean; use: boolean }) {
    return <Canvas>
      {owner && <LinearGradient>{g => { gradient = g; return <><Stop color="red" /><Stop color="blue" /></>; }}</LinearGradient>}
      <Circle ref={shape} radius={10} fill={use ? gradient : 'black'} />
    </Canvas>;
  }
  const view = render(<App owner use={false} />);
  view.rerender(<App owner use />);
  const dispose = vi.spyOn(gradient, 'dispose');
  view.rerender(<App owner={false} use />);
  await settle();
  expect(gradient.stops.map(s => s.color)).toEqual(['red', 'blue']);
  expect(dispose).not.toHaveBeenCalled();
  view.rerender(<App owner={false} use={false} />);
  await settle();
  expect(dispose).toHaveBeenCalledOnce();
  expect(gradient.stops).toHaveLength(0);
});

it('collects a retired gradient when the last mounted shape releases it through a ref', async () => {
  const resource = createRef<Two.LinearGradient>();
  const group = createRef<Two.Group>();
  const fillShape = createRef<Two.Circle>();
  const strokeShape = createRef<Two.Rectangle>();
  let two!: Two;
  function Probe() { two = useTwo().two!; return null; }
  const draw = (owner: boolean) => <Canvas type="svg" autostart={false}>
    {owner && <LinearGradient key="gradient" ref={resource}><Stop color="red" /></LinearGradient>}
    <Group key="group" ref={group}><Circle ref={fillShape} radius={20} /></Group>
    <Rectangle key="stroke" ref={strokeShape} width={20} height={20} />
    <Probe key="probe" />
  </Canvas>;
  const view = render(draw(true));
  const gradient = resource.current!;
  const dispose = vi.spyOn(gradient, 'dispose');
  group.current!.fill = gradient;
  strokeShape.current!.stroke = gradient;
  two.update();
  const definition = two.renderer.domElement.querySelector('linearGradient')!;
  expect(definition).not.toBeNull();

  view.rerender(draw(false));
  await settle();
  fillShape.current!.fill = 'black';
  await settle();
  expect(dispose).not.toHaveBeenCalled();
  expect(definition.parentNode).not.toBeNull();

  strokeShape.current!.stroke = 'black';
  await settle();
  expect(dispose).toHaveBeenCalledOnce();
  expect(definition.parentNode).toBeNull();
  expect(gradient.stops).toHaveLength(0);
});

it('survives Strict Mode replay and cleans SVG definitions on unmount', async () => {
  const ref = createRef<Two.LinearGradient>();
  let two!: Two;
  function Probe() { two = useTwo().two!; return null; }
  const view = render(<React.StrictMode><Canvas type="svg"><LinearGradient ref={ref}>
    {gradient => <><Stop color="red" /><Stop color="blue" offset={1} />
      <Group fill={gradient}><Circle radius={20} /></Group></>}
  </LinearGradient><Probe /></Canvas></React.StrictMode>);
  await settle();
  const gradient = ref.current!;
  expect(gradient.stops).toHaveLength(2);
  act(() => { two.update(); });
  const definition = two.renderer.domElement.querySelector('linearGradient');
  expect(definition).not.toBeNull();
  expect(definition!.children).toHaveLength(2);
  const dispose = vi.spyOn(gradient, 'dispose');
  view.unmount(); await settle();
  expect(dispose).toHaveBeenCalledOnce();
  expect(definition!.parentNode).toBeNull();
});

it('updates actual SVG stop order for equal-length reorder and replacement', () => {
  let two!: Two;
  function Probe() { two = useTwo().two!; return null; }
  const draw = (colors: string[]) => <Canvas type="svg"><LinearGradient>
    {gradient => <>{colors.map((color, i) => <Stop key={color} color={color} offset={i} />)}
      <Circle radius={10} fill={gradient} /></>}
  </LinearGradient><Probe /></Canvas>;
  const view = render(draw(['red', 'blue']));
  const colors = () => {
    act(() => { two.update(); });
    return [...two.renderer.domElement.querySelectorAll('stop')].map(s => s.getAttribute('stop-color'));
  };
  expect(colors()).toEqual(['red', 'blue']);
  view.rerender(draw(['blue', 'red']));
  expect(colors()).toEqual(['blue', 'red']);
  view.rerender(draw(['green', 'yellow']));
  expect(colors()).toEqual(['green', 'yellow']);
});

it('replaces a resource without replacing the shape and retains it until both paint consumers release', async () => {
  let current!: Two.LinearGradient;
  const shape = createRef<Two.Circle>();
  const other = createRef<Two.Rectangle>();
  function App({ resourceKey, owner, fill, stroke }: { resourceKey: string; owner: boolean; fill: boolean; stroke: boolean }) {
    return <Canvas>
      {owner && <LinearGradient key={resourceKey}>{gradient => { current = gradient; return <Stop color="red" />; }}</LinearGradient>}
      <Circle ref={shape} radius={10} fill={fill ? current : 'black'} />
      <Rectangle ref={other} width={20} height={20} stroke={stroke ? current : 'black'} />
    </Canvas>;
  }
  const view = render(<App resourceKey="a" owner fill={false} stroke={false} />);
  const old = current;
  const disposeOld = vi.spyOn(old, 'dispose');
  view.rerender(<App resourceKey="a" owner fill stroke />);
  const circle = shape.current;
  // On replacement, bind the new resource using its render-function API; this
  // external-consumer case intentionally updates refs on the following render.
  view.rerender(<App resourceKey="b" owner fill stroke />);
  const next = current;
  expect(next).not.toBe(old);
  view.rerender(<App resourceKey="b" owner fill stroke />);
  await settle();
  expect(shape.current).toBe(circle);
  expect(shape.current!.fill).toBe(next);
  expect(disposeOld).toHaveBeenCalledOnce();
  const disposeNext = vi.spyOn(next, 'dispose');
  view.rerender(<App resourceKey="b" owner={false} fill stroke />);
  await settle();
  expect(disposeNext).not.toHaveBeenCalled();
  view.rerender(<App resourceKey="b" owner={false} fill={false} stroke />);
  await settle();
  expect(disposeNext).not.toHaveBeenCalled();
  view.rerender(<App resourceKey="b" owner={false} fill={false} stroke={false} />);
  await settle();
  expect(disposeNext).toHaveBeenCalledOnce();
});

it('observes local keyed reorders even when all Stop children are memoized', async () => {
  const ref = createRef<Two.LinearGradient>();
  let reverse!: () => void;
  const MemoStop = memo(Stop);
  function Stops() {
    const [colors, set] = useState(['red', 'blue']);
    reverse = () => set(c => [...c].reverse());
    return <>{colors.map(color => <MemoStop key={color} color={color} />)}</>;
  }
  render(<Canvas><LinearGradient ref={ref}><Stops /></LinearGradient></Canvas>);
  expect(ref.current!.stops.map(s => s.color)).toEqual(['red', 'blue']);
  act(() => reverse());
  await settle();
  expect(ref.current!.stops.map(s => s.color)).toEqual(['blue', 'red']);
});

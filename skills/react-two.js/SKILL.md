---
name: react-two.js
description: Draw and animate 2D vector graphics in a React app with react-two.js, the React components and hooks for Two.js. Use when code imports react-two.js, or when someone wants Two.js scenes, shapes, SVG artwork or canvas animation in React.
---

# react-two.js

React components for [Two.js](https://two.js.org/docs/). Each component creates one Two.js object, and a ref gives you that object. For a project without React, use `two.js` directly.

```bash
npm install react-two.js react react-dom two.js
```

It needs React 19+ and the exact Two.js version that react-two.js lists as a peer dependency. Install both together.

## Start here

```tsx
import { useRef } from 'react';
import { Canvas, Rectangle, useFrame, type RefRectangle } from 'react-two.js';

function Spinner() {
  const ref = useRef<RefRectangle | null>(null);

  useFrame((elapsed) => {
    if (ref.current) ref.current.rotation = elapsed;
  });

  return <Rectangle ref={ref} x={200} y={150} width={100} height={100} fill="#00AEFF" />;
}

export default function App() {
  return (
    <Canvas width={400} height={300} autostart>
      <Spinner />
    </Canvas>
  );
}
```

**Set `autostart`.** It defaults to `false`, and without it nothing is drawn, not even a static scene.

## Choose a renderer

Set `type` on `<Canvas>`:

| `type` | Use it for |
|---|---|
| `svg` (default) | Crisp scaling, CSS and DOM inspection, modest numbers of shapes |
| `canvas` | Many shapes, or frequent changes to path geometry |
| `webgl` | Many objects that mostly move, rotate or scale |

These are starting points, so measure with your own scene. The renderer is fixed when the canvas mounts. To switch, change the key too: `<Canvas key={type} type={type}>`. The same applies to `fullscreen`, `ratio`, `overdraw` and `smoothing`. `width`, `height` and `autostart` update in place.

## Build the scene

- The origin is the top-left corner, y points down, and rotation is in radians.
- Shapes are positioned by their center, so `x={0} y={0}` puts three quarters of a rectangle off screen.
- JSX order is drawing order. Later siblings are on top.
- `<Group>` moves, rotates and scales its children together. Children use the group's coordinates.
- Shapes: `Circle`, `Rectangle`, `RoundedRectangle`, `Ellipse`, `Line`, `Polygon`, `Star`, `ArcSegment`, `Path`, `Points`, `Text`.
- Images and effects: `Image`, `Sprite`, `ImageSequence`, `Texture`, `LinearGradient`, `RadialGradient`.
- Look up props in the [property matrix](https://github.com/jonobr1/react-two.js/blob/main/docs/property-matrix.md). TypeScript reports unknown props, but at runtime they are ignored silently.

Shapes and groups accept `onClick`, `onPointerDown`, `onPointerMove` and similar handlers. `useZUI` adds zoom and pan to a group. The [README](https://github.com/jonobr1/react-two.js#pointer-events-and-dragging) has examples of both.

### Gradients

`stops` takes `Two.Stop` objects, not plain objects. Pass the gradient object itself as `fill` or `stroke`:

```tsx
import { useMemo, useState } from 'react';
import Two from 'two.js';
import { Canvas, LinearGradient, Rectangle, type RefLinearGradient } from 'react-two.js';

export default function App() {
  const [gradient, setGradient] = useState<RefLinearGradient | null>(null);
  const stops = useMemo(() => [new Two.Stop(0, '#FF6B6B', 1), new Two.Stop(1, '#4ECDC4', 1)], []);

  return (
    <Canvas width={400} height={300} autostart>
      <LinearGradient ref={setGradient} x1={0} y1={0} x2={1} y2={1} stops={stops} />
      <Rectangle x={200} y={150} width={200} height={200} fill={gradient ?? '#ccc'} />
    </Canvas>
  );
}
```

## Animate

`useFrame((elapsed, frameDelta) => …)` runs every frame. `elapsed` is in seconds and `frameDelta` is in milliseconds. Call it in a component inside `<Canvas>`, not in the component that renders `<Canvas>`.

Change objects through refs. Calling `setState` every frame re-renders React for no benefit. Keep React state for things that change now and then, such as a color or a list of items.

For a drawing that doesn't move, you can skip `autostart` and draw when it changes:

```tsx
import { useEffect } from 'react';
import { Canvas, Circle, useTwo } from 'react-two.js';

function DrawOnRender() {
  const { two } = useTwo();
  useEffect(() => {
    two?.update();
  });
  return null;
}

export default function App({ color = '#00AEFF' }) {
  return (
    <Canvas width={400} height={300}>
      <Circle x={200} y={150} radius={60} fill={color} />
      <DrawOnRender />
    </Canvas>
  );
}
```

Its effect runs again each time `App` re-renders, so changing `color` redraws the scene.

## Import SVG

Use `<SVG src="/logo.svg" />` for a URL or `content` for markup:

```tsx
import { Canvas, SVG } from 'react-two.js';

const icon = `
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
    <circle cx="50" cy="50" r="40" fill="#FF6B6B" />
  </svg>`;

export default function App() {
  return (
    <Canvas width={400} height={300} autostart>
      <SVG
        content={icon}
        x={150}
        y={100}
        onLoad={(group) => console.log('Loaded', group.children.length)}
        onError={(error) => console.error(error)}
      />
    </Canvas>
  );
}
```

The markup must be a well-formed SVG document, and a URL must allow cross-origin requests. Two.js supports a subset of SVG, so filters and SMIL animation may not carry over.

## Render on a server

`<Canvas>` draws only in a browser. Server rendering outputs an empty hidden `<div>`, and the drawing appears after hydration. With React Server Components, import react-two.js only from files that start with `'use client'`, because the package doesn't include that directive.

To make images in Node, use `two.js` with the `canvas` package and no React:

```js
import { writeFileSync } from 'node:fs';
import { createCanvas, Image } from 'canvas';
import Two from 'two.js';

const canvas = createCanvas(200, 200);
Two.Utils.polyfill(canvas, Image);

const two = new Two({ width: 200, height: 200, domElement: canvas });
two.makeCircle(100, 100, 50).fill = '#00AEFF';
two.render();

writeFileSync('circle.png', canvas.toBuffer('image/png'));
```

## Clean up

Unmounting a component removes its object from the scene, and unmounting `<Canvas>` stops the animation and releases the Two.js instance. `useFrame` also unsubscribes itself. Clean up only what you create yourself, such as timers, `two.bind` listeners, and objects you add with `two.make…` methods.

## Common mistakes

| Symptom | Cause |
|---|---|
| Blank canvas | `autostart` is missing |
| Shape is tiny or missing | Wrong size prop: `Rectangle` takes `width` and `height`, `Circle` takes `radius` |
| Shape is cut off in the corner | `x` and `y` are missing |
| `useFrame` never runs | It's called outside `<Canvas>`, or `autostart` is missing |
| `instance is not defined` | `useTwo()` returns `two`, not `instance` |
| `items[i].bind is not a function` | Gradient `stops` are plain objects instead of `Two.Stop` |
| Warning about an incompatible child | A DOM element is inside `<Canvas>`; put it outside |
| Changing `type` does nothing | `<Canvas>` needs a new `key` |

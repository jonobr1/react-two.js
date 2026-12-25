import { Children, Fragment, cloneElement, createElement, isValidElement, useCallback, useLayoutEffect, useRef, type ReactNode } from 'react';
import type { Group } from 'two.js/src/group';
import type { Shape } from 'two.js/src/shape';
import { ChildSlotContext } from './Context';
import { reconcileSceneOrder } from './reconciliation';

type SceneChild = Shape | Group;

/** Keep React's keyed fragment boundaries while assigning each child a scene position. */
export function childrenWithSlots(children: ReactNode, parentSlot: string | null = null): ReactNode {
  return Children.map(children, (child, index) => {
    if (!isValidElement<{ children?: ReactNode }>(child)) return child;
    const slot = parentSlot === null ? String(index) : `${parentSlot}/${index}`;
    const content = child.type === Fragment
      ? cloneElement(child, undefined, childrenWithSlots(child.props.children, slot))
      : child;
    return createElement(ChildSlotContext.Provider, { value: slot, key: child.key ?? index }, content);
  });
}

function compareSlots(left: number[], right: number[]) {
  for (let i = 0; i < Math.min(left.length, right.length); i++) {
    if (left[i] !== right[i]) return left[i] - right[i];
  }
  return left.length - right.length;
}

export function useSceneChildOrder(parent: Group | null) {
  const slots = useRef(new WeakMap<SceneChild, number[]>());
  const committed = useRef(new WeakMap<SceneChild, number>());
  const nextPosition = useRef(0);
  const registerChildOrder = useCallback((child: SceneChild, slot?: string | null) => {
    if (slot == null) return;
    slots.current.set(child, slot.split('/').map(Number));
    committed.current.set(child, nextPosition.current++);
  }, []);

  const syncChildOrder = useCallback(() => {
    if (!parent || nextPosition.current === 0) return;
    const order = committed.current;

    const children = Array.from(parent.children);
    const placed = children.filter(child => slots.current.has(child));
    placed.sort((a, b) =>
      compareSlots(slots.current.get(a)!, slots.current.get(b)!) ||
      (order.get(a) ?? Number.MAX_SAFE_INTEGER) - (order.get(b) ?? Number.MAX_SAFE_INTEGER)
    );

    // Keep imported and imperative children in their existing positions.
    let index = 0;
    reconcileSceneOrder(parent, children.map(child => slots.current.has(child) ? placed[index++] : child));
    committed.current = new WeakMap();
    nextPosition.current = 0;
  }, [parent]);

  useLayoutEffect(syncChildOrder);
  return { registerChildOrder, syncChildOrder };
}

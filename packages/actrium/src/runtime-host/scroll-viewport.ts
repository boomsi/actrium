import React from 'react';
import type { View } from 'react-native';
import type { ScrollViewProps, ScrollEvent } from 'keel/host/preset';

type LayoutEvent = Parameters<NonNullable<ScrollViewProps['onLayout']>>[0];
type Content = { getInnerViewRef?(): View | null };
type ScrollRef = Content & { getScrollResponder?(): Content | null };
type ViewportSubscriber = {
  measure: (root: View | null) => void;
  publish: (offset: number, height: number, width: number) => void;
};

function measureSubscribers(scroll: ScrollRef | null, subscribers: Set<ViewportSubscriber>) {
  if (!subscribers.size) return;
  const content = scroll?.getScrollResponder?.() ?? scroll;
  const inner = content?.getInnerViewRef?.() ?? null;
  for (const subscriber of subscribers) subscriber.measure(inner);
}

function createViewport(waitForEnd: boolean) {
  const subscribers = new Set<ViewportSubscriber>();
  let ready = !waitForEnd;
  let offset = 0;
  let size = { width: 0, height: 0 };
  let scroll: ScrollRef | null = null;
  let pending = false;

  function refresh() {
    if (!ready || !size.height || !subscribers.size || pending) return;
    pending = true;
    // A streamed chunk can resize multiple rows and their container in one frame.
    requestAnimationFrame(() => {
      pending = false;
      measureSubscribers(scroll, subscribers);
    });
  }

  return {
    attach(value: ScrollRef | null) {
      scroll = value;
      if (value) refresh();
    },
    register(doc: ViewportSubscriber) {
      subscribers.add(doc);
      refresh();
      return () => { subscribers.delete(doc); };
    },
    publish(doc: ViewportSubscriber) { if (!pending) doc.publish(offset, size.height, size.width); },
    refresh,
    position(point: { y: number }) {
      ready = true;
      offset = point.y;
      refresh();
    },
    layout(event: LayoutEvent) {
      size = event.nativeEvent.layout;
      refresh();
    },
    scroll(event: ScrollEvent) {
      const { contentOffset, layoutMeasurement } = event.nativeEvent;
      offset = contentOffset.y;
      size = layoutMeasurement;
      if (!ready || pending) return;
      for (const doc of subscribers) doc.publish(offset, size.height, size.width);
    },
  };
}

type Viewport = ReturnType<typeof createViewport>;
export const ScrollViewportContext = React.createContext<Viewport | null>(null);

function observe<T extends unknown[]>(callback: unknown, update: (...args: T) => void) {
  return (...args: T) => {
    const result = typeof callback === 'function' ? callback(...args) : undefined;
    // A retired Keel row generation returns a symbol instead of delivering the event.
    if (typeof result !== 'symbol') update(...args);
    return result;
  };
}

export function useScrollViewport<T>(
  ref: React.ForwardedRef<T>, props: Record<string, unknown>, enabled: boolean
) {
  const waitForEnd = props.initialScrollPosition === 'end';
  const viewport = React.useMemo(() => enabled ? createViewport(waitForEnd) : null,
    [enabled, waitForEnd]);
  const attach = React.useCallback((value: T | null) => {
    viewport?.attach(value as ScrollRef | null);
    if (typeof ref === 'function') ref(value);
    else if (ref) ref.current = value;
  }, [ref, viewport]);
  if (!viewport) return { viewport, events: { ref } };
  return {
    viewport,
    events: {
      ref: attach,
      onLayout: observe(props.onLayout, viewport.layout),
      ...(Array.isArray(props.rowIds) && { onRowLayout: observe(props.onRowLayout, viewport.refresh) }),
      onContentSizeChange: observe(props.onContentSizeChange, viewport.refresh),
      onScroll: observe(props.onScroll, viewport.scroll),
      onInitialScrollComplete: observe(props.onInitialScrollComplete, viewport.position),
    },
  };
}

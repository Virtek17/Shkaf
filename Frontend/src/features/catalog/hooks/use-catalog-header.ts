import { useRef, useState } from 'react';
import type { FlatList, LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import type { CatalogItem } from '@/entities/product';
import { uiSpacing } from '@/shared/theme/terem-tokens';

export function useCatalogHeader() {
  const list = useRef<FlatList<CatalogItem[]>>(null);
  const offset = useRef(0);
  const [headerHeight, setHeaderHeight] = useState(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [collapsed, setCollapsed] = useState(false);

  function updateHeader(y: number, height: number) {
    // Allow for fractional layout pixels and small reversals at the sticky edge.
    const pinned = height > 0 && y >= height - (collapsed ? uiSpacing.md : 1);
    if (pinned !== collapsed) setCollapsed(pinned);
  }

  function onHeaderLayout({ nativeEvent: { layout } }: LayoutChangeEvent) {
    setHeaderHeight(layout.height);
    updateHeader(offset.current, layout.height);
  }

  function onScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
    offset.current = nativeEvent.contentOffset.y;
    updateHeader(offset.current, headerHeight);
  }

  function showFirstRow() {
    if (collapsed && Math.abs(offset.current - headerHeight) > 1) {
      list.current?.scrollToOffset({ offset: headerHeight, animated: false });
    }
  }

  return {
    list, collapsed, onHeaderLayout, onScroll, showFirstRow,
    onLayout: ({ nativeEvent: { layout } }: LayoutChangeEvent) => setViewportHeight(layout.height),
    // Keep the search field pinned and focused even when loading temporarily removes every row.
    minHeight: viewportHeight + headerHeight,
  };
}

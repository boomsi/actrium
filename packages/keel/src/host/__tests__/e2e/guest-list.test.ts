import { expect, test } from 'bun:test';
import { createTestContext, destroyTestContext } from './00-setup.test';
import { waitFor } from './helpers/test-utils';

test.each(['React.createElement', 'ReactJSXRuntime.jsx'])('%s keeps row data and renderItem behind the Guest boundary', async factory => {
  const ctx = createTestContext();
  try {
    await ctx.engine.loadBundle(`
      const React = require('react');
      const { render } = require('keel/reconciler');
      const { FlatList } = require('keel/guest');
      function App() {
        return ${factory}(FlatList, {
          testID: 'rows', data: ['a','b','c','d','e','f'].map(id => ({id})),
          initialNumToRender: 2, initialScrollPosition: 'end',
          keyExtractor: item => item.id, pinnedRowIds: ['b'], renderInGuest: true,
          renderItem: ({item}) => React.createElement('Text', {testID: 'item-' + item.id}, item.id)
        });
      }
      render(React.createElement(App), globalThis.__keel_sendBatch);
    `);
    const list = () => ctx.receiver.findByTestId('rows')?.props;
    await waitFor(() => !!list(), 2000);
    expect(list()?.data).toBeUndefined();
    expect(list()?.renderItem).toBeUndefined();
    expect(list()?.pinnedRowIds).toBeUndefined();
    expect(list()?.renderedRowIds).toEqual(['b', 'e', 'f']);
    const request = list()?.onRenderRows;
    if (typeof request !== 'function') throw new Error('Expected a Guest row callback.');
    request(['c', 'a', 'missing', 'c']);
    await waitFor(() => !!ctx.receiver.findByTestId('item-c'), 2000);
    expect(list()?.renderedRowIds).toEqual(['a', 'b', 'c']);
    expect(ctx.receiver.findByTestId('item-f')).toBeUndefined();
  } finally {
    await destroyTestContext(ctx);
  }
});

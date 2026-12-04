// Placeholder for the record view. Task 2.8 replaces this file with the real view.
// It exists so the router in app.mjs has a view to mount.
export function mount({ h, route }) {
  const text = route.record === null ? 'Record not found.' : `Record ${route.record}. This view is not built yet.`;
  return {
    title: route.record === null ? 'Record not found' : `Record ${route.record}`,
    node: h('section', h('h2', 'Record'), h('p', text), h('p', h('a', { href: '#/' }, 'Back to results'))),
  };
}

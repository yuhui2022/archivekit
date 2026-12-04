// Placeholder for the Data and sources page. Task 2.9 replaces this file with the real view.
// It exists so the router in app.mjs has a view to mount.
export function mount({ h }) {
  return {
    title: 'Data and sources',
    node: h('section', h('h2', 'Data and sources'), h('p', 'This view is not built yet.')),
  };
}

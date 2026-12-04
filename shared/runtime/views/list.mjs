// Placeholder for the list view. Task 2.7 replaces this file with the real view.
// It exists so the router in app.mjs has a view to mount.
export function mount({ h }) {
  return {
    node: h('section', h('h2', 'Records'), h('p', 'This view is not built yet.')),
  };
}

/**
 * Opens a page by loading it in full. Used when someone signs in or out, so that nothing belonging to the previous
 * session is left in memory. `replace` also takes the current page out of the Back button's way.
 */
export const openFresh = (path: string, { replace = false } = {}) =>
  replace ? window.location.replace(path) : window.location.assign(path);

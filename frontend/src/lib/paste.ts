/**
 * WebKitGTK before 2.54.1 keeps a copied image or file from the page: the paste
 * arrives empty, and only the core can read what was copied.
 */
export const isHidden = (data: { files: ArrayLike<unknown>; getData(type: string): string }) =>
  !data.files.length && !data.getData('text/plain');

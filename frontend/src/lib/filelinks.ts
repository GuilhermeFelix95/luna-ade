import { getContext, setContext } from 'svelte';

// How the text on screen opens files of the session's folder.
export interface FileLinks {
  openLocal?: (url: string) => void;
  mentions: boolean; // whether names written loose or as code are links too
  find: (name: string) => string | undefined;
  open: (path: string) => void;
}

const key = Symbol('files');

export const setFileLinks = (links: FileLinks) => setContext(key, links);
export const getFileLinks = () => getContext<FileLinks | undefined>(key);

import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { initAppearance } from './lib/appearance.ts';
import { dropPointerFocus } from './lib/focus.ts';

initAppearance();
mount(App, { target: document.getElementById('app')! });

dropPointerFocus(document);

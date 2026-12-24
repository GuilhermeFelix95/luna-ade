import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { dropPointerFocus } from './lib/focus.ts';

mount(App, { target: document.getElementById('app')! });

dropPointerFocus(document);

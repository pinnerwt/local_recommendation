import { registerMessageHandlers } from './handlers.ts';
import { registerIconToggle } from './icon-toggle.ts';

export default defineBackground(() => {
  registerMessageHandlers();
  registerIconToggle();
});

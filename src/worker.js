// The simulation runs here, off the page's main thread, so simulating at full
// speed never makes scrolling, zooming or the panels stutter.
import { SimHost } from './host.js?v=202612202317';

const host = new SimHost((msg, transfer) => postMessage(msg, transfer || []));
self.onmessage = (e) => host.handle(e.data);

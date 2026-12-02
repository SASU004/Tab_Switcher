import switcherCss from '@/ui/styles.css?inline';
import { bootstrapOverlayController } from './overlayController';

/**
 * Injected on demand. The controller is a singleton in the isolated world:
 * repeated injection reuses it, while the Shadow DOM host and React root are
 * created only while the switcher is open.
 */
bootstrapOverlayController(switcherCss);

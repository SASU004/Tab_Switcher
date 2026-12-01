import switcherCss from '@/ui/styles.css?inline';
import { mountOverlay } from './overlayHost';

/**
 * Phase 1 overlay bootstrap placeholder.
 *
 * Proves the build contract (self-contained classic bundle) and the Shadow DOM
 * styling approach (Tailwind CSS adopted inside the shadow root) without
 * implementing the switcher UI, keyboard handling, or MRU logic.
 */
mountOverlay(switcherCss);

import { Component } from 'react';
import { RefreshCw } from 'lucide-react';
import { config } from '@/utils/config';

const RELOAD_KEY = 'bn_chunk_reload';
const isChunkError = (e) => /Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module|ChunkLoadError/i.test(String(e?.message || e));

/**
 * After a new deploy, a tab opened earlier may ask for code files that no longer exist. Reload once
 * to pick up the new version instead of showing an error.
 */
export function installChunkReload() {
  window.addEventListener('vite:preloadError', (event) => {
    try {
      if (sessionStorage.getItem(RELOAD_KEY)) return;
      sessionStorage.setItem(RELOAD_KEY, '1');
    } catch {
      return;
    }
    event.preventDefault();
    window.location.reload();
  });
  window.addEventListener('load', () => setTimeout(() => {
    try {
      sessionStorage.removeItem(RELOAD_KEY);
    } catch {
      /* ignore */
    }
  }, 10000));
}

/** Last line of defence: a friendly page instead of a blank screen if rendering crashes. */
export class ErrorBoundary extends Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled UI error', error, info?.componentStack);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    const chunk = isChunkError(error);
    return (
      <div role="alert" className="flex min-h-dvh items-center justify-center bg-canvas px-4">
        <div className="max-w-md text-center">
          <p className="display text-2xl font-medium text-ink">{chunk ? 'A new version is available' : 'Something went wrong'}</p>
          <p className="mt-2 text-sm text-ink-soft">
            {chunk ? 'The store was just updated. Reload to continue — your cart is saved.' : `Please reload the page. If it keeps happening, email ${config.supportEmail} and tell us what you were doing.`}
          </p>
          <button type="button" onClick={() => window.location.reload()} className="mt-6 inline-flex items-center gap-2 rounded-md bg-gold px-5 py-2.5 text-sm font-semibold tracking-wide text-on-gold transition-colors hover:bg-gold-hover">
            <RefreshCw className="h-4 w-4" /> Reload
          </button>
        </div>
      </div>
    );
  }
}

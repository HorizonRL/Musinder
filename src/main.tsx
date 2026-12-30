import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import './ui/styles.css';
import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';

/** Without this, an unexpected error leaves an empty page. */
class Safe extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="review">
        <div className="result" role="alert">
          <h1>Something went wrong.</h1>
          <p>Your swipes are saved. Reload to carry on.</p>
          <button
            className="btn solid"
            onClick={() => {
              // Start from the first screen, in case the list that was open is what failed.
              history.replaceState(null, '', location.pathname);
              location.reload();
            }}
          >
            Reload
          </button>
        </div>
      </main>
    );
  }
}

createRoot(document.getElementById('root')!).render(
  <Safe>
    <App />
  </Safe>,
);

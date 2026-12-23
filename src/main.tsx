import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/figtree';
import './ui/styles.css';
import { createRoot } from 'react-dom/client';
import { App } from './ui/App';

createRoot(document.getElementById('root')!).render(<App />);

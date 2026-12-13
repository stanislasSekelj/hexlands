import { createRoot } from 'react-dom/client';
import { Rulebook } from './Rulebook';
import './rules.css';

createRoot(document.getElementById('rules')!).render(<Rulebook />);

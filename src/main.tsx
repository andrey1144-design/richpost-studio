import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './style.css';
const tg = (window as any).Telegram?.WebApp; tg?.ready(); tg?.expand();
createRoot(document.getElementById('root')!).render(<App />);

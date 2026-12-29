import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './style.css';
const tg = (window as any).Telegram?.WebApp; tg?.ready(); tg?.expand(); tg?.disableVerticalSwipes?.(); tg?.setHeaderColor?.('#f5ecc2'); tg?.setBackgroundColor?.('#f5ecc2');
createRoot(document.getElementById('root')!).render(<App />);

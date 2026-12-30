import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './style.css';
const tg = (window as any).Telegram?.WebApp; tg?.ready(); tg?.expand(); tg?.disableVerticalSwipes?.(); tg?.setHeaderColor?.('#f5ecc2'); tg?.setBackgroundColor?.('#f5ecc2');

// iPhone при открытии клавиатуры сдвигает страницу: держим редактор в видимой части экрана
const view = window.visualViewport;
const fit = () => {
  if (!view || view.height < 200) return;
  const root = document.documentElement.style;
  root.setProperty('--h', `${view.height}px`);
  root.setProperty('--top', `${view.offsetTop}px`);
};
view?.addEventListener('resize', fit); view?.addEventListener('scroll', fit); fit();

// Вместо пустого экрана показываем ошибку
class Guard extends Component<{ children: ReactNode }, { error: string }> {
  state = { error: '' };
  static getDerivedStateFromError(e: Error) { return { error: e.message }; }
  render() {
    return this.state.error ? <div className="crash"><b>Интерфейс упал</b><p>{this.state.error}</p><button onClick={() => location.reload()}>Перезапустить</button></div> : this.props.children;
  }
}
createRoot(document.getElementById('root')!).render(<Guard><App /></Guard>);

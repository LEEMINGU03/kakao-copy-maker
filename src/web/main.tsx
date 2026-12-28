import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import './style.css';

// 이 연결이 끊기면(창을 닫으면) 프로그램이 종료된다.
new EventSource('/api/alive');
createRoot(document.getElementById('root')!).render(<App />);

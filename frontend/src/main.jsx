import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app';
import { restoreSession } from './services/api';
import './styles/index.css';

restoreSession();
createRoot(document.getElementById('root')).render(<StrictMode><App /></StrictMode>);

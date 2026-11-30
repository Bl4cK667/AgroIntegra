'use client';

import { useEffect, useState } from 'react';
import s from './WindowControls.module.css';

// Botões da janela do app desktop no Windows (apps/desktop): a janela não tem moldura nativa e a
// faixa superior do painel faz o papel da barra de título. Só aparecem quando o app marca
// <html data-desktop="windows">; no navegador e no macOS (botões nativos) não são exibidos.

type TauriInternals = { invoke: (cmd: string, args?: Record<string, unknown>) => Promise<unknown> };

function windowCommand(command: 'minimize' | 'toggle_maximize' | 'close') {
  const internals = (window as unknown as { __TAURI_INTERNALS__?: TauriInternals }).__TAURI_INTERNALS__;
  internals?.invoke(`plugin:window|${command}`, { label: 'main' }).catch(() => {});
}

export function WindowControls() {
  const [enabled, setEnabled] = useState(false);
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    const html = document.documentElement;
    const sync = () => {
      setEnabled(html.getAttribute('data-desktop') === 'windows');
      setMaximized(html.hasAttribute('data-desktop-maximized'));
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(html, { attributes: true, attributeFilter: ['data-desktop', 'data-desktop-maximized'] });
    return () => observer.disconnect();
  }, []);

  if (!enabled) return null;

  return (
    <div className={s.controls} role="group" aria-label="Janela">
      <button type="button" className={s.button} onClick={() => windowCommand('minimize')} aria-label="Minimizar" title="Minimizar">
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0 5.5h10" /></svg>
      </button>
      <button
        type="button"
        className={s.button}
        onClick={() => windowCommand('toggle_maximize')}
        aria-label={maximized ? 'Restaurar' : 'Maximizar'}
        title={maximized ? 'Restaurar' : 'Maximizar'}
      >
        {maximized ? (
          <svg viewBox="0 0 10 10" aria-hidden="true">
            <path d="M2.5 2.5V1.5a1 1 0 0 1 1-1h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-1" />
            <rect x="0.5" y="2.5" width="7" height="7" rx="1" />
          </svg>
        ) : (
          <svg viewBox="0 0 10 10" aria-hidden="true"><rect x="0.5" y="0.5" width="9" height="9" rx="1" /></svg>
        )}
      </button>
      <button type="button" className={`${s.button} ${s.close}`} onClick={() => windowCommand('close')} aria-label="Fechar" title="Fechar">
        <svg viewBox="0 0 10 10" aria-hidden="true"><path d="M0.5 0.5l9 9M9.5 0.5l-9 9" /></svg>
      </button>
    </div>
  );
}

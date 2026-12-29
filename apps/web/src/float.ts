import type { RobotState } from '@nexus/design';
import { LOOK, mount } from '@nexus/design/ghost';
/** A cápsula sobre os outros programas do computador. Só mostra o que a janela principal diz; um clique traz a janela de volta. */
const t = window.__TAURI__!, ghost = mount(document.querySelector('canvas')!);
void t.event.listen<{ state: string; level: number }>('ghost', ({ payload: p }) => { if (p.state in LOOK) ghost.state(p.state as RobotState); if (p.level > 0) ghost.level(p.level); }).then(() => t.core.invoke('ghost_ready'));
document.querySelector('button')!.addEventListener('click', () => void t.core.invoke('ghost_open'));

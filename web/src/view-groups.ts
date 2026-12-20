// Top menu groups (19.12): the 18 views sit under four buttons, so the row no longer overflows the
// screen. The links are moved, not changed: their hash, data-view and aria-current stay the same.
// Drag and drop (19.12, user request): group buttons can be dragged to reorder the row, and the views
// inside a menu can be dragged to reorder them. The order is kept in this browser; "↺" restores the default.

import { load, save } from './storage';

type Layout = { groups: string[]; items: Record<string, string[]> };

const GROUPS: { label: string; views: string[] }[] = [
  { label: 'Piyasa', views: ['screener', 'mtf', 'grid', 'heatmap'] },
  { label: 'Tarama', views: ['trendtara', 'uclutara', 'wave3', 'rsitara', 'firsat', 'setups'] },
  { label: 'Sinyal', views: ['signals', 'alarmlar', 'anasinyal', 'scorecard'] },
  { label: 'Analiz', views: ['liqmap', 'liquidity', 'densities', 'risk'] },
];

const KEY = 'viewLayout';

/** The saved order, checked against the defaults: unknown entries are dropped, new ones are appended. */
function readLayout(): Layout {
  const def: Layout = { groups: GROUPS.map((g) => g.label), items: Object.fromEntries(GROUPS.map((g) => [g.label, [...g.views]])) };
  const saved = load<Layout | null>(KEY, null);
  if (!saved || !Array.isArray(saved.groups)) return def;
  const groups = saved.groups.filter((l) => def.groups.includes(l));
  for (const l of def.groups) if (!groups.includes(l)) groups.push(l);
  const items: Record<string, string[]> = {};
  for (const g of GROUPS) {
    const kept = (saved.items?.[g.label] ?? []).filter((v) => g.views.includes(v));
    for (const v of g.views) if (!kept.includes(v)) kept.push(v);
    items[g.label] = kept;
  }
  return { groups, items };
}

/** Moves `from` onto the place of `to`: after it when `from` came before, before it otherwise. */
function move<T>(list: T[], from: T, to: T): T[] {
  const fromAt = list.indexOf(from);
  const toAt = list.indexOf(to);
  const next = list.filter((x) => x !== from);
  const at = next.indexOf(to);
  next.splice(at < 0 ? next.length : at + (fromAt < toAt ? 1 : 0), 0, from);
  return next;
}

/** Moves the view links of `nav` into one menu per group, in the saved order. */
export function mountViewGroups(nav: HTMLElement) {
  const links = new Map<string, HTMLAnchorElement>();
  nav.querySelectorAll<HTMLAnchorElement>('a.view[data-view]').forEach((a) => {
    links.set(a.dataset.view!, a);
    a.draggable = true;
  });
  const layout = readLayout();

  const groups = new Map<string, { wrap: HTMLElement; btn: HTMLButtonElement; menu: HTMLElement }>();
  for (const label of layout.groups) {
    const wrap = document.createElement('div');
    wrap.className = 'vg';
    wrap.dataset.group = label;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'vg-btn';
    btn.textContent = `${label} ▾`;
    btn.setAttribute('aria-haspopup', 'true');
    btn.setAttribute('aria-expanded', 'false');
    btn.draggable = true;
    btn.title = 'Sürükleyerek yerini değiştir';
    const menu = document.createElement('div');
    menu.className = 'vg-menu';
    menu.hidden = true;
    for (const v of layout.items[label]) {
      const a = links.get(v);
      if (a) menu.append(a);
    }
    wrap.append(btn, menu);
    nav.append(wrap);
    groups.set(label, { wrap, btn, menu });
  }

  const close = () => {
    for (const g of groups.values()) {
      g.menu.hidden = true;
      g.btn.setAttribute('aria-expanded', 'false');
    }
  };

  // the row order as it is on screen
  const currentOrder = () => [...nav.querySelectorAll<HTMLElement>('.vg')].map((w) => w.dataset.group!);

  const saveLayout = () => {
    const next: Layout = { groups: currentOrder(), items: {} };
    for (const [label, g] of groups) {
      next.items[label] = [...g.menu.querySelectorAll<HTMLAnchorElement>('a.view[data-view]')].map((a) => a.dataset.view!);
    }
    save(KEY, next);
  };

  // group buttons: drag to reorder the row
  let dragGroup: string | null = null;
  for (const [label, g] of groups) {
    g.btn.addEventListener('dragstart', (e) => {
      dragGroup = label;
      close();
      e.dataTransfer?.setData('text/plain', label);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    g.btn.addEventListener('dragover', (e) => {
      if (dragGroup === null || dragGroup === label) return;
      e.preventDefault();
    });
    g.btn.addEventListener('drop', (e) => {
      if (dragGroup === null || dragGroup === label) return;
      e.preventDefault();
      const order = move(currentOrder(), dragGroup, label);
      for (const l of order) nav.append(groups.get(l)!.wrap);
      // keep the reset button last
      const reset = nav.querySelector('.vg-reset');
      if (reset) nav.append(reset);
      saveLayout();
    });
    g.btn.addEventListener('dragend', () => { dragGroup = null; });
  }

  // view links inside a menu: drag to reorder within that group
  let dragView: { group: string; view: string } | null = null;
  for (const [label, g] of groups) {
    g.menu.addEventListener('dragstart', (e) => {
      const a = (e.target as Element).closest?.('a.view[data-view]');
      if (!a) return;
      dragView = { group: label, view: (a as HTMLAnchorElement).dataset.view! };
      e.dataTransfer?.setData('text/plain', dragView.view);
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    });
    g.menu.addEventListener('dragover', (e) => {
      if (!dragView || dragView.group !== label) return;
      e.preventDefault();
    });
    g.menu.addEventListener('drop', (e) => {
      if (!dragView || dragView.group !== label) return;
      const over = (e.target as Element).closest?.('a.view[data-view]') as HTMLAnchorElement | null;
      if (!over || over.dataset.view === dragView.view) return;
      e.preventDefault();
      const moved = links.get(dragView.view);
      if (moved) over.before(moved);
      saveLayout();
    });
    g.menu.addEventListener('dragend', () => { dragView = null; });
  }

  groups.forEach((g) => {
    g.btn.addEventListener('click', (e) => {
      e.stopPropagation();
      const open = g.menu.hidden;
      close();
      if (!open) return;
      g.menu.hidden = false;
      g.btn.setAttribute('aria-expanded', 'true');
      const r = g.btn.getBoundingClientRect();
      g.menu.style.top = `${r.bottom + 6}px`;
      g.menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - g.menu.offsetWidth - 8))}px`;
    });
    // a click on a view navigates by its link; the menu then closes
    g.menu.addEventListener('click', () => close());
  });

  // reset to the default order
  const reset = document.createElement('button');
  reset.type = 'button';
  reset.className = 'vg-reset';
  reset.textContent = '↺';
  reset.title = 'Menü sıralamasını varsayılana döndür';
  reset.setAttribute('aria-label', 'Menü sıralamasını varsayılana döndür');
  reset.addEventListener('click', () => {
    save(KEY, null);
    location.reload();
  });
  nav.append(reset);

  document.addEventListener('click', (e) => {
    if (!(e.target instanceof Node) || !nav.contains(e.target)) close();
  });
  // Piyasa always shows the table: leave the big-chart and chart-only modes that hide it
  document.addEventListener('click', (e) => {
    const a = e.target instanceof Element ? e.target.closest('a.view[data-view="screener"]') : null;
    if (!a) return;
    save('bigChart', false);
    // the list column can be hidden and kept hidden in this browser: Piyasa brings it back
    const layout = load<{ listOff?: boolean }>('layout', {});
    if (layout.listOff) save('layout', { ...layout, listOff: false });
    delete document.body.dataset.big;
    delete document.body.dataset.focus;
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });

  // the group that holds the open view is highlighted
  const mark = () => {
    for (const g of groups.values()) g.btn.classList.toggle('on', !!g.menu.querySelector('a[aria-current="page"]'));
  };
  new MutationObserver(mark).observe(nav, { subtree: true, attributes: true, attributeFilter: ['aria-current'] });
  mark();
}

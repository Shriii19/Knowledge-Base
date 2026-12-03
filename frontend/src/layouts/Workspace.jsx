import { Fragment, useEffect, useRef, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useMatch } from 'react-router-dom';
import {
  Activity, BookOpen, ChartNoAxesColumn, ClipboardList, FolderTree, History,
  LayoutDashboard, Menu, Settings, Terminal, X
} from 'lucide-react';
import { api } from '../services/api';

const navigation = [
  { label: 'Workspace', items: [
    ['/', 'Dashboard', LayoutDashboard], ['/sessions', 'Support sessions', ClipboardList],
    ['/diagnostics', 'Diagnostic history', History], ['/reports', 'Reports', ChartNoAxesColumn]
  ] },
  { label: 'Library', items: [
    ['/articles', 'Knowledge base', BookOpen], ['/commands', 'Command library', Terminal],
    ['/categories', 'Categories', FolderTree]
  ] }
];
const extras = [['/settings', 'Settings', Settings], ['/system-status', 'System status', Activity]];
const allItems = [...navigation.flatMap((group) => group.items), ...extras];

function NavItem({ item, onSelect }) {
  const [to, label, Icon] = item;
  return <NavLink to={to} end={to === '/'} onClick={onSelect} className={({ isActive }) => 'desk-nav-link' + (isActive ? ' current' : '')}>
    <Icon size={18} aria-hidden="true" />{label}
  </NavLink>;
}

function Breadcrumb({ workspaceName, section }) {
  const guide = useMatch('/articles/:id/*');
  const trail = [{ text: workspaceName, to: '/' }, { text: section, to: '/articles' }];
  if (guide) {
    const { id } = guide.params;
    trail.push({ text: id === 'new' ? 'New guide' : id, to: '/articles/' + encodeURIComponent(id) });
    if (guide.params['*'] === 'edit') trail.push({ text: 'Edit' });
  }
  return <nav className="desk-crumb" aria-label="Breadcrumb">
    {trail.map(({ text, to }, index) => <Fragment key={index}>
      {index > 0 && <span aria-hidden="true">/</span>}
      {index === trail.length - 1 ? <span aria-current="page">{text}</span> : <Link to={to}>{text}</Link>}
    </Fragment>)}
  </nav>;
}

function restoreMenuFocus(button) {
  requestAnimationFrame(() => button.current?.focus());
}

export default function Workspace() {
  const location = useLocation();
  const [workspaceName, setWorkspaceName] = useState('Service Desk');
  const [settingsUnavailable, setSettingsUnavailable] = useState(false);
  const menuButton = useRef(null);
  const closeButton = useRef(null);
  const sidebar = useRef(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const section = allItems.find(([path]) => path === location.pathname || (path !== '/' && location.pathname.startsWith(path + '/')))?.[1] || 'Dashboard';

  useEffect(() => {
    const controller = new AbortController();
    api.get('/settings', { signal: controller.signal })
      .then(({ data }) => setWorkspaceName(data.settings.workspace_name))
      .catch(() => { if (!controller.signal.aborted) setSettingsUnavailable(true); });
    const updateName = (event) => {
      setWorkspaceName(event.detail);
      setSettingsUnavailable(false);
    };
    window.addEventListener('workspace-settings-updated', updateName);
    return () => {
      controller.abort();
      window.removeEventListener('workspace-settings-updated', updateName);
    };
  }, []);
  useEffect(() => {
    document.title = section + ' | ' + workspaceName;
  }, [section, workspaceName]);
  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname]);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 761px)');
    const closeOnDesktop = () => { if (desktop.matches) setMenuOpen(false); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => desktop.removeEventListener('change', closeOnDesktop);
  }, []);
  useEffect(() => {
    if (!menuOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButton.current?.focus();
    const close = (event) => {
      if (event.key === 'Escape') {
        setMenuOpen(false);
        restoreMenuFocus(menuButton);
      }
      if (event.key === 'Tab') {
        const links = sidebar.current.querySelectorAll('a, button');
        const first = links[0];
        const last = links[links.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('keydown', close);
      document.body.style.overflow = previousOverflow;
    };
  }, [menuOpen]);

  return <div className="desk-shell">
    <a className="skip-content" href="#workspace-content">Skip to content</a>
    {menuOpen && <button tabIndex="-1" className="desk-scrim" aria-label="Close navigation" onClick={() => { setMenuOpen(false); restoreMenuFocus(menuButton); }} />}
    <aside ref={sidebar} id="workspace-menu" aria-label="Workspace navigation" className={'desk-sidebar' + (menuOpen ? ' visible' : '')}>
      <div className="desk-brand-row"><Link to="/" className="desk-brand" onClick={() => setMenuOpen(false)}>
        <span className="desk-brand-mark"><Terminal size={21} strokeWidth={2.3} aria-hidden="true" /></span>
        <strong>{workspaceName}</strong>
      </Link><button ref={closeButton} className="desk-menu-close" aria-label="Close navigation" onClick={() => { setMenuOpen(false); restoreMenuFocus(menuButton); }}><X size={20} /></button></div>
      <nav aria-label="Main navigation" className="desk-navigation">
        {navigation.map((group) => <div className="desk-nav-group" key={group.label}><p>{group.label}</p>
          {group.items.map((item) => <NavItem item={item} key={item[0]} onSelect={() => setMenuOpen(false)} />)}
        </div>)}
      </nav>
      <div className="desk-sidebar-footer">
        <nav aria-label="Workspace settings">{extras.map((item) => <NavItem item={item} key={item[0]} onSelect={() => setMenuOpen(false)} />)}</nav>
      </div>
    </aside>
    <div className="desk-main" inert={menuOpen || undefined}>
      <header className="desk-topbar">
        <button ref={menuButton} type="button" className="desk-menu-button" aria-label="Open navigation" aria-controls="workspace-menu" aria-expanded={menuOpen} onClick={() => setMenuOpen(true)}><Menu size={21} /></button>
        <Breadcrumb workspaceName={workspaceName} section={section} />
        <div className="desk-date"><time>{new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' }).format(new Date())}</time></div>
      </header>
      <main className="desk-content" id="workspace-content" tabIndex="-1">
        {settingsUnavailable && <p className="error mb-4" role="status">Workspace settings are unavailable. <Link className="link" to="/system-status">Check system status</Link></p>}
        <Outlet />
      </main>
      <footer className="desk-footer">Made by <a href="https://shrinivasm.com">Shrinivas</a></footer>
    </div>
  </div>;
}

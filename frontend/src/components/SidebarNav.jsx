import { useEffect, useState } from 'react';
import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext.jsx';

export default function SidebarNav({ invoiceHref = '/invoices/1' }) {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  const [isDark, setIsDark] = useState(false);

  useEffect(() => {
    const saved = localStorage.getItem('theme');
    const shouldUseDark = saved === 'dark';
    setIsDark(shouldUseDark);
    document.body.classList.toggle('theme-dark', shouldUseDark);
  }, []);

  const toggleTheme = () => {
    const next = !isDark;
    setIsDark(next);
    localStorage.setItem('theme', next ? 'dark' : 'light');
    document.body.classList.toggle('theme-dark', next);
  };

  const handleLogout = async () => {
    await logout();
    navigate('/login');
  };

  const items = [
    { label: 'Dashboard', to: '/dashboard', active: location.pathname.startsWith('/dashboard') },
    { label: 'Transactions', to: '/transactions', active: location.pathname.startsWith('/transactions') },
    { label: 'My Wallet', to: '/wallet', active: location.pathname.startsWith('/wallet') },
    { label: 'Invoices', to: invoiceHref, active: location.pathname.startsWith('/invoices') },
    { label: 'Reports', to: '/reports', active: location.pathname.startsWith('/reports') }
  ];

  return (
    <aside className="sidebar glass-card">
      <div className="brand">YourInvoice</div>
      <div className="org-card">
        <strong>Meru Studio</strong>
        <p>Business account</p>
      </div>
      <p className="menu-label">Main Menu</p>
      <nav className="menu-list">
        {items.map((item) => (
          <NavLink key={item.label} to={item.to} className={`menu-item ${item.active ? 'active' : ''}`}>
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-actions">
        <button type="button" className="ghost-toggle" onClick={toggleTheme}>{isDark ? 'Light Mode' : 'Dark Mode'}</button>
        <button type="button" className="ghost-toggle" onClick={handleLogout}>Logout</button>
      </div>
    </aside>
  );
}

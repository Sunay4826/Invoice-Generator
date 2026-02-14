import { useEffect, useMemo, useState } from 'react';
import SidebarNav from '../components/SidebarNav.jsx';
import { listInvoices } from '../api.js';
import { useCurrency } from '../currency/CurrencyContext.jsx';

export default function WalletPage() {
  const { fromUsd, format } = useCurrency();
  const [invoices, setInvoices] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    listInvoices().then((p) => setInvoices(p.invoices || [])).catch((e) => setError(e.message || 'Failed to load'));
  }, []);

  const summary = useMemo(() => {
    const receivable = invoices.reduce((s, i) => s + Number(i.balanceDue), 0);
    const collected = invoices.reduce((s, i) => s + Number(i.amountPaid), 0);
    return { receivable, collected, net: collected - receivable };
  }, [invoices]);

  return (
    <main className="page-shell">
      <div className="workspace">
        <SidebarNav invoiceHref={invoices[0] ? `/invoices/${invoices[0].id}` : '/invoices/1'} />
        <section className="main-panel glass-card">
          <div className="page-header">
            <div><h1>My Wallet</h1><p>Cash position from invoice inflow/outstanding</p></div>
          </div>

          {error ? <p className="error-banner">{error}</p> : null}

          <section className="content-grid single-pane">
            <div className="glass-subcard stat-grid">
              <article className="metric-card"><h3>{format(fromUsd(summary.collected))}</h3><p>Collected</p></article>
              <article className="metric-card"><h3>{format(fromUsd(summary.receivable))}</h3><p>Receivable</p></article>
              <article className="metric-card"><h3>{format(fromUsd(summary.net))}</h3><p>Net Position</p></article>
            </div>
          </section>
        </section>
      </div>
    </main>
  );
}

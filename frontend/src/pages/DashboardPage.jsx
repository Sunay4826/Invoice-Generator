import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import SidebarNav from '../components/SidebarNav.jsx';
import { listInvoices } from '../api.js';
import { useCurrency } from '../currency/CurrencyContext.jsx';
const date = (v) => new Date(v).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

export default function DashboardPage() {
  const { fromUsd, format } = useCurrency();
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const run = async () => {
      try {
        const payload = await listInvoices();
        setInvoices(payload.invoices || []);
      } catch (err) {
        setError(err.message || 'Failed to load dashboard');
      } finally {
        setLoading(false);
      }
    };
    run();
  }, []);

  const totals = useMemo(() => {
    const total = invoices.reduce((s, i) => s + Number(i.total), 0);
    const paid = invoices.reduce((s, i) => s + Number(i.amountPaid), 0);
    const due = invoices.reduce((s, i) => s + Number(i.balanceDue), 0);
    return { total, paid, due };
  }, [invoices]);

  return (
    <main className="page-shell">
      <div className="workspace">
        <SidebarNav invoiceHref={invoices[0] ? `/invoices/${invoices[0].id}` : '/invoices/1'} />
        <section className="main-panel glass-card">
          <div className="page-header">
            <div><h1>Dashboard</h1><p>Business overview for invoices and collections</p></div>
          </div>

          {loading ? <p className="error-banner">Loading...</p> : null}
          {error ? <p className="error-banner">{error}</p> : null}

          <section className="content-grid single-pane">
            <div className="glass-subcard stat-grid">
              <article className="metric-card"><h3>{format(fromUsd(totals.total))}</h3><p>Total Invoiced</p></article>
              <article className="metric-card"><h3>{format(fromUsd(totals.paid))}</h3><p>Total Collected</p></article>
              <article className="metric-card"><h3>{format(fromUsd(totals.due))}</h3><p>Outstanding Balance</p></article>
            </div>

            <div className="glass-subcard">
              <h2>Recent Invoices</h2>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Invoice</th><th>Customer</th><th>Due Date</th><th>Balance</th><th>Open</th></tr></thead>
                  <tbody>
                    {invoices.map((item) => (
                      <tr key={item.id}>
                        <td>{item.invoiceNumber}</td>
                        <td>{item.customerName}</td>
                        <td>{date(item.dueDate)}</td>
                        <td>{format(fromUsd(item.balanceDue))}</td>
                        <td><Link to={`/invoices/${item.id}`}>View</Link></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </section>
      </div>
    </main>
  );
}

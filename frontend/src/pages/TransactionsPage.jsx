import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import SidebarNav from '../components/SidebarNav.jsx';
import { listInvoices } from '../api.js';
import { useCurrency } from '../currency/CurrencyContext.jsx';

export default function TransactionsPage() {
  const { fromUsd, format } = useCurrency();
  const [invoices, setInvoices] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    listInvoices().then((p) => setInvoices(p.invoices || [])).catch((e) => setError(e.message || 'Failed to load'));
  }, []);

  return (
    <main className="page-shell">
      <div className="workspace">
        <SidebarNav invoiceHref={invoices[0] ? `/invoices/${invoices[0].id}` : '/invoices/1'} />
        <section className="main-panel glass-card">
          <div className="page-header">
            <div><h1>Transactions</h1><p>Invoice cashflow and payment activity</p></div>
          </div>

          {error ? <p className="error-banner">{error}</p> : null}

          <section className="content-grid single-pane">
            <div className="glass-subcard">
              <h2>Invoice Transactions</h2>
              <div className="table-wrap">
                <table>
                  <thead><tr><th>Type</th><th>Invoice</th><th>Amount</th><th>Status</th><th>Action</th></tr></thead>
                  <tbody>
                    {invoices.map((item) => (
                      <tr key={item.id}>
                        <td>{Number(item.amountPaid) > 0 ? 'Payment' : 'Invoice'}</td>
                        <td>{item.invoiceNumber}</td>
                        <td>{Number(item.amountPaid) > 0 ? format(fromUsd(item.amountPaid)) : format(fromUsd(item.total))}</td>
                        <td>{item.status}</td>
                        <td><Link to={`/invoices/${item.id}`}>Open</Link></td>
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

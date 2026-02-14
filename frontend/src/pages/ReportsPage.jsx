import { useEffect, useMemo, useState } from 'react';
import SidebarNav from '../components/SidebarNav.jsx';
import { listInvoices } from '../api.js';

export default function ReportsPage() {
  const [invoices, setInvoices] = useState([]);
  const [error, setError] = useState('');

  useEffect(() => {
    listInvoices().then((p) => setInvoices(p.invoices || [])).catch((e) => setError(e.message || 'Failed to load'));
  }, []);

  const stats = useMemo(() => {
    const paid = invoices.filter((x) => x.status === 'PAID').length;
    const draft = invoices.filter((x) => x.status === 'DRAFT').length;
    const archived = invoices.filter((x) => x.isArchived).length;
    const total = invoices.length || 1;
    return {
      paid,
      draft,
      archived,
      paidPct: Math.round((paid / total) * 100),
      draftPct: Math.round((draft / total) * 100),
      archivedPct: Math.round((archived / total) * 100)
    };
  }, [invoices]);

  return (
    <main className="page-shell">
      <div className="workspace">
        <SidebarNav invoiceHref={invoices[0] ? `/invoices/${invoices[0].id}` : '/invoices/1'} />
        <section className="main-panel glass-card">
          <div className="page-header">
            <div><h1>Reports</h1><p>Invoice status distribution</p></div>
          </div>

          {error ? <p className="error-banner">{error}</p> : null}

          <section className="content-grid single-pane">
            <div className="glass-subcard">
              <h2>Status Overview</h2>
              <div className="report-row"><span>Paid ({stats.paid})</span><div className="progress-track"><span style={{ width: `${stats.paidPct}%` }} /></div></div>
              <div className="report-row"><span>Draft ({stats.draft})</span><div className="progress-track"><span style={{ width: `${stats.draftPct}%` }} /></div></div>
              <div className="report-row"><span>Archived ({stats.archived})</span><div className="progress-track"><span style={{ width: `${stats.archivedPct}%` }} /></div></div>
            </div>
          </section>
        </section>
      </div>
    </main>
  );
}

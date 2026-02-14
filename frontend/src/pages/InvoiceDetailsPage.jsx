import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { addPayment, archiveInvoice, createInvoice, getInvoiceDetails, listInvoices, restoreInvoice } from '../api.js';
import SidebarNav from '../components/SidebarNav.jsx';
import { useCurrency } from '../currency/CurrencyContext.jsx';
import { downloadInvoicePdf } from '../utils/pdf.js';

const GST_SLABS = [0, 5, 12, 18, 28];

const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;
const formatDate = (value) => new Date(value).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

export default function InvoiceDetailsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { currency: displayCurrency, setCurrency: setDisplayCurrency, rates: fxRates, fromUsd: convert, toUsd: currencyToUsd, format: formatMoney } = useCurrency();

  const [data, setData] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [taxType, setTaxType] = useState(localStorage.getItem('tax_type') || 'INTRA');
  const [gstRate, setGstRate] = useState(Number(localStorage.getItem('gst_rate') || 18));

  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [amount, setAmount] = useState('');
  const [paymentDate, setPaymentDate] = useState(new Date().toISOString().slice(0, 10));
  const [submittingPayment, setSubmittingPayment] = useState(false);

  const [showCreateModal, setShowCreateModal] = useState(false);
  const [creatingInvoice, setCreatingInvoice] = useState(false);
  const [newInvoiceCurrency, setNewInvoiceCurrency] = useState('USD');
  const [newInvoice, setNewInvoice] = useState({
    invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
    customerName: '',
    issueDate: new Date().toISOString().slice(0, 10),
    dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
    lineItems: [{ description: '', quantity: 1, unitPrice: 0 }]
  });

  const [actionBusy, setActionBusy] = useState(false);

  const loadData = async () => {
    try {
      setLoading(true);
      setError('');
      const [invoicePayload, listPayload] = await Promise.all([
        getInvoiceDetails(id),
        listInvoices()
      ]);
      setData(invoicePayload);
      setInvoices(listPayload.invoices || []);
    } catch (err) {
      setError(err.message || 'Request failed');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [id]);

  useEffect(() => {
    localStorage.setItem('tax_type', taxType);
  }, [taxType]);
  useEffect(() => {
    localStorage.setItem('gst_rate', String(gstRate));
  }, [gstRate]);

  const invoice = data?.invoice;
  const lineItems = data?.lineItems || [];
  const payments = data?.payments || [];

  const balanceDue = useMemo(() => Number(invoice?.balanceDue || 0), [invoice]);
  const paidPercent = useMemo(() => {
    const total = Number(invoice?.total || 0);
    const paid = Number(invoice?.amountPaid || 0);
    if (total <= 0) return 0;
    return Math.min(100, Math.round((paid / total) * 100));
  }, [invoice]);
  const taxBreakdown = useMemo(() => {
    const subtotal = Number(invoice?.total || 0);
    const gstAmount = roundMoney(subtotal * (Number(gstRate) / 100));
    const cgst = taxType === 'INTRA' ? roundMoney(gstAmount / 2) : 0;
    const sgst = taxType === 'INTRA' ? roundMoney(gstAmount / 2) : 0;
    const igst = taxType === 'INTER' ? gstAmount : 0;
    const grandTotal = roundMoney(subtotal + gstAmount);
    return { subtotal, cgst, sgst, igst, gstAmount, grandTotal, taxType, gstRate };
  }, [invoice, gstRate, taxType]);

  const handlePaymentSubmit = async (event) => {
    event.preventDefault();
    const amountInDisplay = Number(amount);
    const amountUsd = currencyToUsd(amountInDisplay);

    if (!Number.isFinite(amountUsd) || amountUsd <= 0) {
      setError('Payment amount must be greater than 0');
      return;
    }
    if (amountUsd > balanceDue) {
      setError(`Payment cannot exceed balance due (${formatMoney(convert(balanceDue))})`);
      return;
    }

    try {
      setSubmittingPayment(true);
      setError('');
      const payload = await addPayment(id, amountUsd, paymentDate);
      setData(payload);
      setAmount('');
      setShowPaymentModal(false);
    } catch (err) {
      setError(err.message || 'Payment request failed');
    } finally {
      setSubmittingPayment(false);
    }
  };

  const toggleArchive = async () => {
    if (!invoice) return;

    try {
      setActionBusy(true);
      setError('');
      const payload = invoice.isArchived ? await restoreInvoice(id) : await archiveInvoice(id);
      setData(payload);
      const listPayload = await listInvoices();
      setInvoices(listPayload.invoices || []);
    } catch (err) {
      setError(err.message || 'Archive action failed');
    } finally {
      setActionBusy(false);
    }
  };

  const updateLine = (index, key, value) => {
    setNewInvoice((prev) => {
      const next = { ...prev, lineItems: [...prev.lineItems] };
      next.lineItems[index] = {
        ...next.lineItems[index],
        [key]: key === 'description' ? value : Number(value)
      };
      return next;
    });
  };

  const addLine = () => {
    setNewInvoice((prev) => ({
      ...prev,
      lineItems: [...prev.lineItems, { description: '', quantity: 1, unitPrice: 0 }]
    }));
  };

  const removeLine = (index) => {
    setNewInvoice((prev) => ({
      ...prev,
      lineItems: prev.lineItems.filter((_, i) => i !== index)
    }));
  };

  const handleCreateInvoice = async (event) => {
    event.preventDefault();

    if (!newInvoice.customerName.trim()) {
      setError('Customer name is required');
      return;
    }

    const validLines = newInvoice.lineItems.filter((line) => line.description.trim() && line.quantity > 0);
    if (validLines.length === 0) {
      setError('Add at least one valid line item');
      return;
    }

    try {
      setCreatingInvoice(true);
      setError('');
      const payload = await createInvoice({
        ...newInvoice,
        lineItems: validLines.map((line) => ({
          ...line,
          unitPrice: Number(line.unitPrice || 0) / (fxRates[newInvoiceCurrency] || 1)
        }))
      });
      setShowCreateModal(false);
      setNewInvoiceCurrency('USD');
      setNewInvoice({
        invoiceNumber: `INV-${Date.now().toString().slice(-6)}`,
        customerName: '',
        issueDate: new Date().toISOString().slice(0, 10),
        dueDate: new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10),
        lineItems: [{ description: '', quantity: 1, unitPrice: 0 }]
      });
      navigate(`/invoices/${payload.invoice.id}`);
    } catch (err) {
      setError(err.message || 'Create invoice failed');
    } finally {
      setCreatingInvoice(false);
    }
  };

  if (loading) return <main className="page-shell"><p className="glass-card">Loading invoice...</p></main>;
  if (error && !data) return <main className="page-shell"><p className="glass-card error-banner">{error}</p></main>;

  return (
    <main className="page-shell">
      <div className="workspace animated-shell">
        <SidebarNav invoiceHref={invoices[0] ? `/invoices/${invoices[0].id}` : '/invoices/1'} />

        <section className="main-panel glass-card">
          <header className="topbar">
            <input className="search-input" placeholder="Search" />
            <div className="topbar-actions">
              <select className="invoice-switch" value={displayCurrency} onChange={(e) => setDisplayCurrency(e.target.value)}>
                {Object.keys(fxRates).map((code) => (
                  <option key={code} value={code}>{code}</option>
                ))}
              </select>
              <select className="invoice-switch" value={id} onChange={(e) => navigate(`/invoices/${e.target.value}`)}>
                {invoices.map((item) => (
                  <option key={item.id} value={item.id}>{item.invoiceNumber}</option>
                ))}
              </select>
              <button
                className="ghost-btn"
                type="button"
                onClick={() => downloadInvoicePdf(invoice, lineItems, payments, {
                  currencyCode: displayCurrency,
                  tax: {
                    ...taxBreakdown,
                    cgst: convert(taxBreakdown.cgst),
                    sgst: convert(taxBreakdown.sgst),
                    igst: convert(taxBreakdown.igst),
                    grandTotal: convert(taxBreakdown.grandTotal)
                  }
                })}
              >
                Download PDF
              </button>
              <button className="ghost-btn" type="button" onClick={() => setShowCreateModal(true)}>New Invoice</button>
              <button className="primary-btn" type="button" onClick={() => setShowPaymentModal(true)} disabled={invoice.status === 'PAID'}>Add Payment</button>
            </div>
          </header>

          <div className="page-header">
            <div>
              <h1>Invoice Details</h1>
              <p>{invoice.invoiceNumber} · {invoice.customerName}</p>
            </div>
            <div className="status-cluster">
              <span className={`status-pill ${invoice.status === 'PAID' ? 'status-paid' : 'status-draft'}`}>{invoice.status}</span>
              {invoice.isOverdue ? <span className="status-pill status-overdue">Overdue {invoice.daysOverdue}d</span> : null}
              <span className={`status-pill ${invoice.isArchived ? 'status-archived' : 'status-live'}`}>{invoice.isArchived ? 'Archived' : 'Active'}</span>
              <button className="archive-btn" onClick={toggleArchive} disabled={actionBusy}>{invoice.isArchived ? 'Restore' : 'Archive'}</button>
            </div>
          </div>

          {error ? <p className="error-banner">{error}</p> : null}

          <section className="content-grid stagger-wrap">
            <div className="form-pane glass-subcard stagger-item">
              <h2>Invoice Details</h2>
              <div className="detail-grid">
                <div className="field"><label>Bill To</label><div className="field-box"><strong>{invoice.customerName}</strong><small>invoice#{invoice.id}@client.com</small></div></div>
                <div className="row-fields">
                  <div className="field"><label>Invoice Number</label><div className="field-box mono">{invoice.invoiceNumber}</div></div>
                  <div className="field"><label>Due Date</label><div className="field-box">{formatDate(invoice.dueDate)}</div></div>
                </div>
                <div className="row-fields">
                  <div className="field"><label>Issue Date</label><div className="field-box">{formatDate(invoice.issueDate)}</div></div>
                  <div className="field"><label>Collection Progress</label><div className="field-box">{paidPercent}%</div></div>
                </div>
                <div className="row-fields">
                  <div className="field">
                    <label>Tax Mode (India GST)</label>
                    <select className="invoice-switch" value={taxType} onChange={(e) => setTaxType(e.target.value)}>
                      <option value="INTRA">Intra-State (CGST + SGST)</option>
                      <option value="INTER">Inter-State (IGST)</option>
                    </select>
                  </div>
                  <div className="field">
                    <label>GST Slab</label>
                    <select className="invoice-switch" value={gstRate} onChange={(e) => setGstRate(Number(e.target.value))}>
                      {GST_SLABS.map((rate) => (<option key={rate} value={rate}>{rate}%</option>))}
                    </select>
                  </div>
                </div>
              </div>

              <h3>Invoice Items</h3>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr><th>Items</th><th>Qty</th><th>Rate</th><th>Total</th></tr>
                  </thead>
                  <tbody>
                    {lineItems.map((line) => (
                      <tr key={line.id}>
                        <td>{line.description}</td>
                        <td>{line.quantity}</td>
                        <td>{formatMoney(convert(line.unitPrice))}</td>
                        <td>{formatMoney(convert(line.lineTotal))}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="preview-pane glass-subcard stagger-item">
              <h2>Preview</h2>
              <article className="invoice-preview">
                <header className="preview-head"><div><h3>Invoice</h3><p>{invoice.invoiceNumber}</p></div><strong>{formatMoney(convert(invoice.total))}</strong></header>
                <div className="preview-meta"><div><small>Billed to</small><p>{invoice.customerName}</p></div><div><small>Due date</small><p>{formatDate(invoice.dueDate)}</p></div></div>
                <div className="table-wrap compact"><table><thead><tr><th>Items</th><th>QTY</th><th>Total</th></tr></thead><tbody>{lineItems.map((line) => (<tr key={`preview-${line.id}`}><td>{line.description}</td><td>{line.quantity}</td><td>{formatMoney(convert(line.lineTotal))}</td></tr>))}</tbody></table></div>
                <div className="totals-card">
                  <div><span>Subtotal</span><strong>{formatMoney(convert(taxBreakdown.subtotal))}</strong></div>
                  {taxType === 'INTRA' ? (
                    <>
                      <div><span>CGST ({gstRate / 2}%)</span><strong>{formatMoney(convert(taxBreakdown.cgst))}</strong></div>
                      <div><span>SGST ({gstRate / 2}%)</span><strong>{formatMoney(convert(taxBreakdown.sgst))}</strong></div>
                    </>
                  ) : (
                    <div><span>IGST ({gstRate}%)</span><strong>{formatMoney(convert(taxBreakdown.igst))}</strong></div>
                  )}
                  <div><span>Grand Total</span><strong>{formatMoney(convert(taxBreakdown.grandTotal))}</strong></div>
                  <div><span>Amount Paid</span><strong>{formatMoney(convert(invoice.amountPaid))}</strong></div>
                  <div className="balance"><span>Balance Due</span><strong>{formatMoney(convert(invoice.balanceDue))}</strong></div>
                </div>
                <div className="progress-track" aria-label="payment progress"><span style={{ width: `${paidPercent}%` }} /></div>
                <div className="payments-wrap"><div className="payments-head"><h4>Payments</h4><span>{payments.length}</span></div><ul className="payments-list">{payments.length === 0 ? <li className="empty">No payments recorded</li> : payments.map((payment) => (<li key={payment.id}><div><p>{formatDate(payment.paymentDate)}</p><small>Payment #{payment.id}</small></div><strong>{formatMoney(convert(payment.amount))}</strong></li>))}</ul></div>
              </article>
            </div>
          </section>
        </section>
      </div>

      {showPaymentModal ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <form className="glass-card modal" onSubmit={handlePaymentSubmit}>
            <h3>Add Payment ({displayCurrency})</h3>
            <p className="meta-note">Remaining balance: {formatMoney(convert(invoice.balanceDue))}</p>
            <label>Amount<input type="number" min="0.01" step="0.01" value={amount} onChange={(event) => setAmount(event.target.value)} required /></label>
            <label>Payment Date<input type="date" value={paymentDate} onChange={(event) => setPaymentDate(event.target.value)} required /></label>
            <div className="modal-actions"><button type="button" className="ghost-btn" onClick={() => setShowPaymentModal(false)}>Cancel</button><button type="submit" className="primary-btn" disabled={submittingPayment}>Save Payment</button></div>
          </form>
        </div>
      ) : null}

      {showCreateModal ? (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <form className="glass-card modal create-modal" onSubmit={handleCreateInvoice}>
            <h3>Create Invoice</h3>
            <label>Invoice Number<input value={newInvoice.invoiceNumber} onChange={(e) => setNewInvoice((p) => ({ ...p, invoiceNumber: e.target.value }))} required /></label>
            <label>Customer Name<input value={newInvoice.customerName} onChange={(e) => setNewInvoice((p) => ({ ...p, customerName: e.target.value }))} required /></label>
            <div className="row-fields">
              <label>Issue Date<input type="date" value={newInvoice.issueDate} onChange={(e) => setNewInvoice((p) => ({ ...p, issueDate: e.target.value }))} required /></label>
              <label>Due Date<input type="date" value={newInvoice.dueDate} onChange={(e) => setNewInvoice((p) => ({ ...p, dueDate: e.target.value }))} required /></label>
            </div>
            <label>Currency<select className="invoice-switch" value={newInvoiceCurrency} onChange={(e) => setNewInvoiceCurrency(e.target.value)}>{Object.keys(fxRates).map((code) => (<option key={code} value={code}>{code}</option>))}</select></label>
            <div className="create-lines">
              {newInvoice.lineItems.map((line, index) => (
                <div key={`new-line-${index}`} className="line-row">
                  <input placeholder="Description" value={line.description} onChange={(e) => updateLine(index, 'description', e.target.value)} required />
                  <input type="number" min="1" step="1" placeholder="Qty" value={line.quantity} onChange={(e) => updateLine(index, 'quantity', e.target.value)} required />
                  <input type="number" min="0" step="0.01" placeholder={`Rate (${newInvoiceCurrency})`} value={line.unitPrice} onChange={(e) => updateLine(index, 'unitPrice', e.target.value)} required />
                  <button type="button" className="ghost-btn" onClick={() => removeLine(index)} disabled={newInvoice.lineItems.length === 1}>X</button>
                </div>
              ))}
              <button type="button" className="ghost-btn" onClick={addLine}>+ Add Line</button>
            </div>
            <div className="modal-actions">
              <button type="button" className="ghost-btn" onClick={() => setShowCreateModal(false)}>Cancel</button>
              <button type="submit" className="primary-btn" disabled={creatingInvoice}>Create Invoice</button>
            </div>
          </form>
        </div>
      ) : null}
    </main>
  );
}

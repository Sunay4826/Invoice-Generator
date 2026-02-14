const escapePdfText = (value) =>
  String(value)
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

const currency = (value, code = 'USD') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: code }).format(Number(value || 0));

const date = (value) =>
  new Date(value).toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

const makeLines = (invoice, lineItems, payments, options = {}) => {
  const currencyCode = options.currencyCode || 'USD';
  const tax = options.tax || null;
  const lines = [
    `Invoice ${invoice.invoiceNumber}`,
    `Customer: ${invoice.customerName}`,
    `Issue Date: ${date(invoice.issueDate)}    Due Date: ${date(invoice.dueDate)}`,
    `Status: ${invoice.status}    Archived: ${invoice.isArchived ? 'Yes' : 'No'}`,
    '',
    'Items',
    'Description                            Qty      Rate        Total'
  ];

  lineItems.forEach((line) => {
    const desc = line.description.length > 34 ? `${line.description.slice(0, 31)}...` : line.description;
    const row = `${desc.padEnd(36)}${String(line.quantity).padEnd(9)}${currency(line.unitPrice, currencyCode).padEnd(12)}${currency(line.lineTotal, currencyCode)}`;
    lines.push(row);
  });

  lines.push('');
  lines.push(`Subtotal: ${currency(invoice.total, currencyCode)}`);
  if (tax) {
    lines.push(`Tax Mode: ${tax.taxType}  GST: ${tax.gstRate}%`);
    if (tax.taxType === 'INTRA') {
      lines.push(`CGST: ${currency(tax.cgst, currencyCode)}  SGST: ${currency(tax.sgst, currencyCode)}`);
    } else {
      lines.push(`IGST: ${currency(tax.igst, currencyCode)}`);
    }
    lines.push(`Grand Total: ${currency(tax.grandTotal, currencyCode)}`);
  }
  lines.push(`Amount Paid: ${currency(invoice.amountPaid, currencyCode)}`);
  lines.push(`Balance Due: ${currency(invoice.balanceDue, currencyCode)}`);
  lines.push('');
  lines.push('Payments');

  if (!payments.length) {
    lines.push('No payments recorded');
  } else {
    payments.forEach((payment) => {
      lines.push(`${date(payment.paymentDate)}    ${currency(payment.amount, currencyCode)}`);
    });
  }

  return lines;
};

export const downloadInvoicePdf = (invoice, lineItems, payments, options = {}) => {
  const lines = makeLines(invoice, lineItems, payments, options).slice(0, 55);

  const streamBody = [
    'BT',
    '/F1 11 Tf',
    '50 790 Td',
    ...lines.flatMap((line, index) => (index === 0 ? [`(${escapePdfText(line)}) Tj`] : ['0 -14 Td', `(${escapePdfText(line)}) Tj`])),
    'ET'
  ].join('\n');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamBody.length} >>\nstream\n${streamBody}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n'
  ];

  let pdf = '%PDF-1.4\n';
  const offsets = [0];

  for (const obj of objects) {
    offsets.push(pdf.length);
    pdf += obj;
  }

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += '0000000000 65535 f \n';
  for (let i = 1; i < offsets.length; i += 1) {
    pdf += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  const blob = new Blob([pdf], { type: 'application/pdf' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${invoice.invoiceNumber}.pdf`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
};

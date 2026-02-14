const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8787';

const checkResponse = async (response) => {
  if (response.ok) return response.json();
  const payload = await response.json().catch(() => ({}));
  throw new Error(payload.message || 'Request failed');
};

const getStoredToken = () => localStorage.getItem('auth_token') || '';

const fetchWithAuth = (path, options = {}, tokenOverride = '') => {
  const token = tokenOverride || getStoredToken();
  const headers = {
    ...(options.headers || {}),
    ...(token ? { Authorization: `Bearer ${token}` } : {})
  };
  return fetch(`${API_BASE_URL}${path}`, { ...options, headers });
};

export const signupUser = async (name, email, password) => {
  const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password })
  });
  return checkResponse(response);
};

export const loginUser = async (email, password) => {
  const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password })
  });
  return checkResponse(response);
};

export const me = async (token) => {
  const response = await fetchWithAuth('/api/auth/me', {}, token);
  return checkResponse(response);
};

export const logoutUser = async (token) => {
  const response = await fetchWithAuth('/api/auth/logout', { method: 'POST' }, token);
  return checkResponse(response);
};

export const getInvoiceDetails = async (invoiceId) => {
  const response = await fetchWithAuth(`/api/invoices/${invoiceId}`);
  return checkResponse(response);
};

export const listInvoices = async () => {
  const response = await fetchWithAuth('/api/invoices');
  return checkResponse(response);
};

export const createInvoice = async (payload) => {
  const response = await fetchWithAuth('/api/invoices', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  return checkResponse(response);
};

export const addPayment = async (invoiceId, amount, paymentDate) => {
  const response = await fetchWithAuth(`/api/invoices/${invoiceId}/payments`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount, paymentDate })
  });
  return checkResponse(response);
};

export const archiveInvoice = async (invoiceId) => {
  const response = await fetchWithAuth('/api/invoices/archive', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: invoiceId })
  });
  return checkResponse(response);
};

export const restoreInvoice = async (invoiceId) => {
  const response = await fetchWithAuth('/api/invoices/restore', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: invoiceId })
  });
  return checkResponse(response);
};

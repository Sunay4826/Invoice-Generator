import { createContext, useContext, useMemo, useState } from 'react';

const FX_RATES = {
  USD: 1,
  EUR: 0.92,
  GBP: 0.79,
  INR: 83.0,
  AED: 3.67
};

const CurrencyContext = createContext(null);

export function CurrencyProvider({ children }) {
  const [currency, setCurrencyState] = useState(localStorage.getItem('display_currency') || 'USD');

  const setCurrency = (next) => {
    const code = FX_RATES[next] ? next : 'USD';
    setCurrencyState(code);
    localStorage.setItem('display_currency', code);
  };

  const value = useMemo(() => {
    const rate = FX_RATES[currency] || 1;

    const fromUsd = (amount) => Number(amount || 0) * rate;
    const toUsd = (amount) => Number(amount || 0) / rate;
    const format = (amount) =>
      new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(Number(amount || 0));

    return {
      currency,
      setCurrency,
      rates: FX_RATES,
      fromUsd,
      toUsd,
      format
    };
  }, [currency]);

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>;
}

export function useCurrency() {
  const context = useContext(CurrencyContext);
  if (!context) {
    throw new Error('useCurrency must be used inside CurrencyProvider');
  }
  return context;
}

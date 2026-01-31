import { createContext, useContext, useState, useEffect } from 'react';
import type { ReactNode } from 'react';

interface CurrencyContextType {
	targetCurrency: string;
	setTargetCurrency: (currency: string) => void;
	rates: Record<string, number>;
	baseCurrency: string;
	isLoading: boolean;
	convertPrice: (amount: number | null, fromCurrency: string) => number | null;
	formatPrice: (amount: number | null, currency?: string) => string;
	currencies: string[];
}

const CurrencyContext = createContext<CurrencyContextType | undefined>(undefined);

export function CurrencyProvider({ children }: { children: ReactNode }) {
	const [targetCurrency, setTargetCurrency] = useState<string>(() => {
		return localStorage.getItem('fumo_currency') || 'usd';
	});
	const [rates, setRates] = useState<Record<string, number>>({});
	const [baseCurrency, setBaseCurrency] = useState('usd');
	const [isLoading, setIsLoading] = useState(true);

	useEffect(() => {
		const fetchRates = async () => {
			try {
				const res = await fetch('/api/currency/rates');
				if (res.ok) {
					const data = await res.json();
					setRates(data.rates);
					setBaseCurrency(data.base);
				}
			} catch (error) {
				console.error('Failed to fetch currency rates:', error);
			} finally {
				setIsLoading(false);
			}
		};

		fetchRates();
	}, []);

	useEffect(() => {
		localStorage.setItem('fumo_currency', targetCurrency);
	}, [targetCurrency]);

	const convertPrice = (amount: number | null, fromCurrency: string): number | null => {
		if (amount === null) return null;

		const from = fromCurrency.toLowerCase();
		const to = targetCurrency.toLowerCase();

		if (from === to) return amount;

		// We need rates relative to base (USD usually)
		// Rate(X) means 1 USD = Rate(X) X
		// To convert From -> To:
		// Amount(USD) = Amount(From) / Rate(From)
		// Amount(To) = Amount(USD) * Rate(To)

		const fromRate = from === baseCurrency ? 1 : rates[from];
		const toRate = to === baseCurrency ? 1 : rates[to];

		if (!fromRate || !toRate) return amount; // Fallback to original if conversion impossible

		return (amount / fromRate) * toRate;
	};

	const formatPrice = (amount: number | null, currency: string = targetCurrency) => {
		if (amount === null) return 'N/A';

		try {
			return new Intl.NumberFormat('en-US', {
				style: 'currency',
				currency: currency,
			}).format(amount);
		} catch (e) {
			// Fallback for weird currency codes
			return `${amount.toFixed(2)} ${currency.toUpperCase()}`;
		}
	};

	const currencies = Object.keys(rates).sort();

	return (
		<CurrencyContext.Provider value={{
			targetCurrency,
			setTargetCurrency,
			rates,
			baseCurrency,
			isLoading,
			convertPrice,
			formatPrice,
			currencies
		}}>
			{children}
		</CurrencyContext.Provider>
	);
}

export function useCurrency() {
	const context = useContext(CurrencyContext);
	if (context === undefined) {
		throw new Error('useCurrency must be used within a CurrencyProvider');
	}
	return context;
}

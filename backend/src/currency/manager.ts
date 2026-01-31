interface CurrencyData {
	date: string;
	[key: string]: any; // Allow dynamic currency keys (like 'usd', 'eur')
}

export class CurrencyManager {
	private static instance: CurrencyManager;
	private rates: Record<string, number> = {};
	private lastUpdated: number = 0;
	private updateInterval: number = 24 * 60 * 60 * 1000; // 24 hours
	private baseCurrency = 'usd';

	private constructor() { }

	public static getInstance(): CurrencyManager {
		if (!CurrencyManager.instance) {
			CurrencyManager.instance = new CurrencyManager();
		}
		return CurrencyManager.instance;
	}

	public async initialize(): Promise<void> {
		await this.updateRates();
		// Schedule periodic updates
		setInterval(() => this.updateRates(), this.updateInterval);
	}

	private async updateRates(): Promise<void> {
		// Don't update if recently updated (debounce/protection)
		if (Date.now() - this.lastUpdated < 1000 * 60) return; // Minimum 1 minute between updates

		try {
			console.log('💱 Updating currency rates...');
			const res = await fetch(`https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/${this.baseCurrency}.json`);

			if (!res.ok) {
				throw new Error(`Failed to fetch rates: ${res.status} ${res.statusText}`);
			}

			const data = await res.json() as CurrencyData;

			if (data && data[this.baseCurrency]) {
				this.rates = data[this.baseCurrency];
				this.lastUpdated = Date.now();
				console.log(`✅ Currency rates updated. Total currencies: ${Object.keys(this.rates).length}`);
			} else {
				throw new Error('Invalid currency data format');
			}
		} catch (error) {
			console.error('❌ Failed to update currency rates:', error);
			// Retry in 1 hour if failed
			setTimeout(() => this.updateRates(), 60 * 60 * 1000);
		}
	}

	public getRate(currency: string): number | null {
		const code = currency.toLowerCase();
		if (code === this.baseCurrency) return 1;
		return this.rates[code] || null;
	}

	public convert(amount: number, from: string, to: string): number | null {
		const fromCode = from.toLowerCase();
		const toCode = to.toLowerCase();

		if (fromCode === toCode) return amount;

		const fromRate = this.getRate(fromCode);
		const toRate = this.getRate(toCode);

		if (fromRate === null || toRate === null) {
			console.warn(`Currency conversion failed: rate not found for ${fromCode} or ${toCode}`);
			return null;
		}

		// Convert to base (USD) then to target
		// Amount in USD = amount / fromRate
		// Amount in Target = (amount / fromRate) * toRate
		return (amount / fromRate) * toRate;
	}

	public getAllRates(): Record<string, number> {
		return { ...this.rates };
	}

	public getLastUpdated(): number {
		return this.lastUpdated;
	}
}

export const getCurrencyManager = () => CurrencyManager.getInstance();

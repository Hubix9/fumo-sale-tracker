import type { ScrapedProduct, ScraperConfig } from './types';

/**
 * Abstract base class for shop scrapers.
 * 
 * Each shop should implement its own scraper by extending this class.
 * Scrapers are free to use any technology (Playwright, Puppeteer, Selenium, axios, fetch, etc.)
 * 
 * The scraper defines its shop name and URL. When registered with the ScrapingManager,
 * the shop is automatically created in the database if it doesn't exist.
 * 
 * @example
 * ```typescript
 * class MyShopScraper extends BaseScraper {
 *   readonly name = 'My Shop';
 *   readonly shopUrl = 'https://myshop.com';
 * 
 *   async scrape(): Promise<ScrapedProduct[]> {
 *     const response = await fetch('https://myshop.com/api/products');
 *     const data = await response.json();
 *     return data.map(item => ({
 *       name: item.title,
 *       url: item.link,
 *       price: this.normalizePrice(item.price),
 *       currency: 'USD',
 *       inStock: item.available,
 *     }));
 *   }
 * }
 * ```
 */
export abstract class BaseScraper {
	/** Human-readable name of this scraper/shop */
	abstract readonly name: string;

	/** Base URL of the shop */
	abstract readonly shopUrl: string;

	/** Shop ID - set automatically during registration */
	private _shopId: number = 0;

	get shopId(): number {
		return this._shopId;
	}

	/** Called by ScrapingManager to set the shop ID after DB registration */
	setShopId(id: number): void {
		this._shopId = id;
	}

	/** Configuration for this scraper */
	protected config: ScraperConfig = {};

	constructor(config?: ScraperConfig) {
		if (config) {
			this.config = config;
		}
	}

	/**
	 * Main scraping method - must be implemented by each scraper.
	 * Use any technology you need: Playwright, Puppeteer, Selenium, axios, fetch, etc.
	 */
	abstract scrape(): Promise<ScrapedProduct[]>;

	/**
	 * Called before scraping starts. Override to set up browser instances, etc.
	 */
	async initialize(): Promise<void> {
		// Default: no-op
	}

	/**
	 * Called after scraping completes. Override to clean up resources.
	 */
	async cleanup(): Promise<void> {
		// Default: no-op
	}

	/**
	 * Normalize a price string to a number.
	 * Handles common formats like "$19.99", "19,99 €", "¥1980", etc.
	 */
	protected normalizePrice(priceStr: string | number | null | undefined): number | null {
		if (priceStr === null || priceStr === undefined) {
			return null;
		}

		if (typeof priceStr === 'number') {
			return priceStr;
		}

		// Remove currency symbols and whitespace
		const cleaned = priceStr
			.replace(/[^0-9.,\-]/g, '')
			.trim();

		if (!cleaned) {
			return null;
		}

		// Handle European format (1.234,56) vs US format (1,234.56)
		const hasCommaDecimal = /,\d{2}$/.test(cleaned);

		let normalized: string;
		if (hasCommaDecimal) {
			// European format: 1.234,56 -> 1234.56
			normalized = cleaned.replace(/\./g, '').replace(',', '.');
		} else {
			// US format: 1,234.56 -> 1234.56
			normalized = cleaned.replace(/,/g, '');
		}

		const result = parseFloat(normalized);
		return isNaN(result) ? null : result;
	}

	/**
	 * Normalize currency string to standard code.
	 */
	protected normalizeCurrency(currencyStr: string): string {
		const currencyMap: Record<string, string> = {
			'$': 'USD',
			'€': 'EUR',
			'£': 'GBP',
			'¥': 'JPY',
			'円': 'JPY',
			'usd': 'USD',
			'eur': 'EUR',
			'gbp': 'GBP',
			'jpy': 'JPY',
			'cny': 'CNY',
			'rmb': 'CNY',
			'元': 'CNY',
		};

		const lower = currencyStr.toLowerCase().trim();
		return currencyMap[lower] || currencyStr.toUpperCase();
	}

	/**
	 * Log a message with scraper context.
	 */
	protected log(message: string, level: 'info' | 'warn' | 'error' = 'info'): void {
		const prefix = `[${this.name}]`;
		switch (level) {
			case 'error':
				console.error(prefix, message);
				break;
			case 'warn':
				console.warn(prefix, message);
				break;
			default:
				console.log(prefix, message);
		}
	}

	/**
	 * Sleep for a specified duration. Useful for rate limiting.
	 */
	protected sleep(ms: number): Promise<void> {
		return new Promise(resolve => setTimeout(resolve, ms));
	}

	/**
	 * Common out-of-stock label patterns to check against.
	 */
	protected readonly outOfStockPatterns = [
		'sold out',
		'out of stock',
		'unavailable',
		'not available',
		'currently unavailable',
		'no longer available',
	];

	/**
	 * Determine if a product is in stock.
	 * 
	 * Rules:
	 * 1. No price = unavailable
	 * 2. Has out-of-stock labels = unavailable
	 * 3. Otherwise = available
	 * 
	 * @param price - The product price (null if not found)
	 * @param labels - Status labels from the product listing
	 * @param customOutOfStockPatterns - Optional additional patterns to check
	 */
	protected checkAvailability(
		price: number | null,
		labels: string[] = [],
		customOutOfStockPatterns: string[] = []
	): boolean {
		// Rule 1: No price = unavailable
		if (price === null) {
			return false;
		}

		// Combine default and custom patterns
		const patterns = [...this.outOfStockPatterns, ...customOutOfStockPatterns];

		// Rule 2: Check for out-of-stock labels
		const hasOutOfStockLabel = labels.some(label =>
			patterns.some(pattern => label.toLowerCase().includes(pattern))
		);

		return !hasOutOfStockLabel;
	}
}


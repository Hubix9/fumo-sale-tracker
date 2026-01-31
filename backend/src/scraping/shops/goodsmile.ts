import { chromium, Browser, Page } from 'playwright';
import { BaseScraper } from '../base';
import type { ScrapedProduct, ScraperConfig } from '../types';

interface GoodSmileScraperConfig extends ScraperConfig {
	maxLoadMoreClicks?: number;
}

/**
 * Scraper for Good Smile Company plushies.
 * Uses Playwright for browser automation to handle dynamic content.
 * 
 * Target URL: https://www.goodsmile.com/en/search?search_category=27
 */
export class GoodSmileScraper extends BaseScraper {
	readonly name = 'Good Smile Company';
	readonly shopUrl = 'https://www.goodsmile.com';

	private browser: Browser | null = null;
	private readonly searchUrl = 'https://www.goodsmile.com/en/search?search_category=27';

	// How many times to click "Load More" to get more products (0 = only initial load)
	private readonly maxLoadMoreClicks: number;

	constructor(options?: GoodSmileScraperConfig) {
		super(options);
		this.maxLoadMoreClicks = options?.maxLoadMoreClicks ?? 5; // Default: load 5 more pages
	}

	async initialize(): Promise<void> {
		this.log('Launching browser...');
		this.browser = await chromium.launch({
			headless: true,
		});
	}

	async cleanup(): Promise<void> {
		if (this.browser) {
			this.log('Closing browser...');
			await this.browser.close();
			this.browser = null;
		}
	}

	async scrape(): Promise<ScrapedProduct[]> {
		if (!this.browser) {
			throw new Error('Browser not initialized. Call initialize() first.');
		}

		const page = await this.browser.newPage();
		const products: ScrapedProduct[] = [];

		try {
			this.log(`Navigating to ${this.searchUrl}`);
			await page.goto(this.searchUrl, { waitUntil: 'networkidle' });

			// Handle cookie consent popup if present
			await this.handleCookieConsent(page);

			// Wait for product cards to load
			await page.waitForSelector('a.p-product-list__link', { timeout: 10000 });

			// Click "Load More" button to get more products
			await this.loadMoreProducts(page);

			// Extract product data
			const productData = await this.extractProducts(page);
			products.push(...productData);

			this.log(`Found ${products.length} products`);
		} catch (error) {
			this.log(`Error during scraping: ${error}`, 'error');
			throw error;
		} finally {
			await page.close();
		}

		return products;
	}

	/**
	 * Handle cookie consent popup if present
	 */
	private async handleCookieConsent(page: Page): Promise<void> {
		try {
			const acceptButton = page.locator('button:has-text("Accept All Cookies")');
			if (await acceptButton.isVisible({ timeout: 3000 })) {
				await acceptButton.click();
				this.log('Accepted cookie consent');
				await this.sleep(500);
			}
		} catch {
			// Cookie popup not present or already dismissed
		}
	}

	/**
	 * Click "Load More" button to load additional products
	 */
	private async loadMoreProducts(page: Page): Promise<void> {
		for (let i = 0; i < this.maxLoadMoreClicks; i++) {
			try {
				const loadMoreButton = page.locator('button.js-more__open.is-visible');

				if (await loadMoreButton.isVisible({ timeout: 2000 })) {
					this.log(`Clicking Load More (${i + 1}/${this.maxLoadMoreClicks})...`);
					await loadMoreButton.click();
					// Wait for new products to load
					await this.sleep(1500);
				} else {
					this.log('No more products to load');
					break;
				}
			} catch {
				// No more "Load More" button or it's hidden
				break;
			}
		}
	}

	/**
	 * Extract product information from the page
	 */
	private async extractProducts(page: Page): Promise<ScrapedProduct[]> {
		const products = await page.$$eval('a.p-product-list__link', (cards, baseUrl) => {
			return cards.map(card => {
				// Get product URL
				const href = card.getAttribute('href') || '';
				const url = href.startsWith('http') ? href : `${baseUrl}${href}`;

				// Get product name
				const titleEl = card.querySelector('h2.c-title');
				const name = titleEl?.textContent?.trim() || 'Unknown Product';

				// Get product price
				const priceEl = card.querySelector('.c-price__main');
				const priceText = priceEl?.textContent?.trim() || '';
				// Remove currency symbol and parse
				const priceMatch = priceText.match(/[\d,]+/);
				const price = priceMatch ? parseInt(priceMatch[0].replace(/,/g, ''), 10) : null;

				// Get currency (default to JPY for Good Smile)
				const currency = priceText.includes('￥') || priceText.includes('¥') ? 'JPY' : 'USD';

				// Get product image - ensure absolute URL
				const imgEl = card.querySelector('.b-product-item__image img');
				const imgSrc = imgEl?.getAttribute('src') || '';
				const imageUrl = imgSrc ? (imgSrc.startsWith('http') ? imgSrc : `${baseUrl}${imgSrc.startsWith('/') ? '' : '/'}${imgSrc}`) : undefined;

				// Get status labels (preorder, in stock, etc.)
				const labelEls = card.querySelectorAll('.c-label');
				const labels = Array.from(labelEls).map(el => el.textContent?.trim() || '');

				// Determine stock status:
				// 1. No price = unavailable
				// 2. Has out-of-stock labels = unavailable
				// 3. Otherwise = available
				const outOfStockLabels = ['sold out', 'out of stock', 'unavailable', 'not available'];
				const hasOutOfStockLabel = labels.some(label =>
					outOfStockLabels.some(oosLabel => label.toLowerCase().includes(oosLabel))
				);
				const inStock = price !== null && !hasOutOfStockLabel;

				return {
					name,
					url,
					price,
					currency,
					inStock,
					imageUrl,
					originalData: { labels },
				};
			});
		}, this.shopUrl);

		return products;
	}
}

import { chromium, Browser, Page } from 'playwright';
import { BaseScraper } from '../base';
import type { ScrapedProduct, ScraperConfig } from '../types';

interface AmiAmiScraperConfig extends ScraperConfig {
	maxPages?: number;
}

/**
 * Scraper for AmiAmi shop (English version).
 * Uses Playwright for browser automation to handle dynamic content.
 * 
 * Target URL: https://www.amiami.com/eng/search/list/?s_cate_tag=37 (Plush/Dolls category)
 */
export class AmiAmiScraper extends BaseScraper {
	readonly name = 'AmiAmi';
	readonly shopUrl = 'https://www.amiami.com';

	private browser: Browser | null = null;
	private readonly baseSearchUrl = 'https://www.amiami.com/eng/search/list/?s_st_list_preorder_available=1&s_st_list_backorder_available=1&s_st_list_newitem_available=1&s_st_condition_flg=1&s_cate_tag=37';
	private readonly maxPages: number;

	constructor(options?: AmiAmiScraperConfig) {
		super(options);
		this.maxPages = options?.maxPages ?? 5;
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

		const context = await this.browser.newContext({
			userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/121.0.0.0 Safari/537.36',
			viewport: { width: 1920, height: 1080 },
			locale: 'en-US',
		});

		const page = await context.newPage();
		const allProducts: ScrapedProduct[] = [];

		try {
			for (let pageNum = 1; pageNum <= this.maxPages; pageNum++) {
				const url = `${this.baseSearchUrl}&pagecnt=${pageNum}`;
				this.log(`Scraping page ${pageNum}/${this.maxPages}: ${url}`);

				await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
				await this.sleep(3000); // Wait for React to render

				// Wait for product cards to load
				try {
					await page.waitForSelector('a[href*="/eng/detail/?gcode="]', { timeout: 10000 });
				} catch {
					this.log(`No products found on page ${pageNum}, stopping pagination`, 'warn');
					break;
				}

				// Extract products from this page
				const products = await this.extractProducts(page);
				this.log(`Page ${pageNum}: Found ${products.length} products`);

				if (products.length === 0) {
					this.log('No more products found, stopping pagination');
					break;
				}

				allProducts.push(...products);

				// Small delay between pages to be respectful
				if (pageNum < this.maxPages) {
					await this.sleep(1000);
				}
			}

			this.log(`Total: Found ${allProducts.length} products`);
		} catch (error) {
			this.log(`Error during scraping: ${error}`, 'error');
			throw error;
		} finally {
			await page.close();
			await context.close();
		}

		return allProducts;
	}

	/**
	 * Extract product information from the current page
	 */
	private async extractProducts(page: Page): Promise<ScrapedProduct[]> {
		const products = await page.$$eval('a[href*="/eng/detail/?gcode="]', (cards, baseUrl) => {
			return cards.map(card => {
				// Get product URL
				const href = card.getAttribute('href') || '';
				const url = href.startsWith('http') ? href : `${baseUrl}${href}`;

				// Get product name
				const nameEl = card.querySelector('.newly-added-items__item__name');
				const name = nameEl?.textContent?.trim() || 'Unknown Product';

				// Get product price
				const priceEl = card.querySelector('.newly-added-items__item__price');
				const priceText = priceEl?.textContent?.trim() || '';
				// Parse price like "6,600 JPY" or "¥6,600"
				const priceMatch = priceText.match(/[\d,]+/);
				const price = priceMatch ? parseInt(priceMatch[0].replace(/,/g, ''), 10) : null;

				// Get currency (AmiAmi uses JPY)
				const currency = 'JPY';

				// Get product image
				const imgEl = card.querySelector('.newly-added-items__item__image_item img');
				const imgSrc = imgEl?.getAttribute('src') || '';
				const imageUrl = imgSrc ? (imgSrc.startsWith('http') ? imgSrc : `${baseUrl}${imgSrc}`) : undefined;

				// Get status tags (preorder, sale, etc.)
				const tagEls = card.querySelectorAll('.newly-added-items__item__tag-list__line');
				const tags = Array.from(tagEls).map(el => el.textContent?.trim() || '');

				// Determine stock status
				// Check for out-of-stock indicators
				const outOfStockLabels = ['sold out', 'out of stock', 'unavailable', 'order closed'];
				const hasOutOfStockLabel = tags.some(tag =>
					outOfStockLabels.some(oosLabel => tag.toLowerCase().includes(oosLabel))
				);
				const inStock = price !== null && !hasOutOfStockLabel;

				// Extract gcode from URL for tracking
				const gcodeMatch = href.match(/gcode=([A-Z0-9-]+)/);
				const gcode = gcodeMatch ? gcodeMatch[1] : null;

				return {
					name,
					url,
					price,
					currency,
					inStock,
					imageUrl,
					originalData: { tags, gcode },
				};
			});
		}, this.shopUrl);

		return products;
	}
}

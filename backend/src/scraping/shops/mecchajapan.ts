import { Builder, Browser, By, WebDriver, WebElement } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { BaseScraper } from '../base';
import type { ScrapedProduct, ScraperConfig } from '../types';

interface MecchaJapanScraperConfig extends ScraperConfig {
	maxPages?: number;
	/** Path to the Firefox geckodriver executable */
	firefoxDriverPath?: string;
}

/**
 * Scraper for Meccha Japan shop using Selenium with Firefox.
 * Target URL: https://meccha-japan.com/en/324-plush
 */
export class MecchaJapanScraper extends BaseScraper {
	readonly name = 'Meccha Japan';
	readonly shopUrl = 'https://meccha-japan.com';

	private driver: WebDriver | null = null;
	private readonly baseSearchUrl = 'https://meccha-japan.com';
	private readonly maxPages: number;
	private readonly firefoxDriverPath?: string;

	constructor(options?: MecchaJapanScraperConfig) {
		super(options);
		this.maxPages = options?.maxPages ?? 5;
		this.firefoxDriverPath = options?.firefoxDriverPath;
	}

	async initialize(): Promise<void> {
		// Driver is created in scrape() to match Python behavior
	}

	async cleanup(): Promise<void> {
		// Driver is closed in scrape() to match Python behavior
	}

	async scrape(): Promise<ScrapedProduct[]> {
		const allProducts: ScrapedProduct[] = [];

		const options = new firefox.Options();
		//options.addArguments('--headless');
		options.setPageLoadStrategy('eager');

		let builder = new Builder()
			.forBrowser(Browser.FIREFOX)
			.setFirefoxOptions(options);

		if (this.firefoxDriverPath) {
			const service = new firefox.ServiceBuilder(this.firefoxDriverPath);
			builder = builder.setFirefoxService(service);
		}

		this.driver = await builder.build();

		try {
			// Step 1: Open Meccha Japan homepage
			this.log('Opening Meccha Japan homepage...');
			await this.driver.get(this.baseSearchUrl);
			await this.randomSleep();

			// Handle robot verification if present
			await this.handleRobotCheck();

			// Accept cookies if present
			await this.acceptCookies();

			// Step 2: Open Sandwich Menu
			this.log('Opening Sandwich Menu...');
			await this.openSandwichMenu();
			await this.randomSleep();

			// Step 3: Navigate to Hobbies category
			this.log('Navigating to Hobbies category...');
			await this.navigateToHobbies();
			await this.randomSleep();

			// Step 4: Navigate to Plush subcategory
			this.log('Navigating to Plush category...');
			await this.navigateToPlush();
			await this.randomSleep();

			// Wait for products to load
			await this.waitForProducts();

			// Get total pages from pagination
			const totalPages = Math.min(await this.getTotalPages(), this.maxPages);
			this.log(`Found ${totalPages} pages to scrape`);

			for (let i = 0; i < totalPages; i++) {
				this.log(`Scraping page ${i + 1}/${totalPages}...`);

				const productCards = await this.findAllProducts();
				console.log(`Page ${i + 1}: Found ${productCards.length} products`);

				for (const productCard of productCards) {
					const product = await this.parseProductInfo(productCard);
					if (product) {
						allProducts.push(product);
					}
				}

				if (i < totalPages - 1) {
					await this.advancePage();
				}
			}

			this.log(`Total: Found ${allProducts.length} products`);
		} finally {
			if (this.driver) {
				try {
					// close() closes the current window, quit() closes all windows and ends the session
					// Just calling quit() is safer and sufficient
					await this.driver.quit();
					this.log('Browser closed');
				} catch (e) {
					// Ignore errors during cleanup to avoid failing the scrape
					// The "Tried to run command without establishing a connection" error often happens here
					this.log(`Warning during browser cleanup: ${e}`, 'warn');
				}
				this.driver = null;
			}
		}

		return allProducts;
	}

	private async acceptCookies(): Promise<void> {
		if (!this.driver) return;
		try {
			const element = await this.driver.findElement(By.xpath('//*[text()[contains(., "Accept")] or text()[contains(., "accept")] or text()[contains(., "I agree")]]'));
			await this.clickAndWait(element);
			this.log('Accepted cookies');
		} catch {
			this.log('No cookie consent found or already accepted');
		}
	}

	private async handleRobotCheck(): Promise<void> {
		if (!this.driver) return;
		try {
			// Check if we're on a robot verification page
			const pageSource = await this.driver.getPageSource();
			if (pageSource.includes('Verify you are human') || pageSource.includes('not a robot') || pageSource.includes('robot check')) {
				this.log('Robot verification detected, waiting...');
				// Wait longer for potential manual intervention or automatic bypass
				await this.sleep(10000);
				// Reload the page
				await this.driver.get(this.baseSearchUrl);
				await this.randomSleep();
			}
		} catch {
			// Ignore errors
		}
	}

	private async waitForProducts(): Promise<void> {
		if (!this.driver) return;
		// Wait for product elements to appear, with retries
		for (let attempt = 0; attempt < 3; attempt++) {
			try {
				await this.sleep(3000);
				const products = await this.driver.findElements(By.css('.product-miniature'));
				if (products.length > 0) {
					this.log(`Products loaded: ${products.length} found`);
					return;
				}
				this.log(`Attempt ${attempt + 1}: No products found yet, retrying...`);
			} catch {
				this.log(`Attempt ${attempt + 1}: Error checking for products, retrying...`);
			}
		}
		this.log('Warning: Could not confirm products loaded', 'warn');
	}

	private async findAllProducts(): Promise<WebElement[]> {
		if (!this.driver) return [];
		// Wait for products to load
		await this.sleep(2000);
		const productCards = await this.driver.findElements(By.css('.product-miniature'));
		return productCards;
	}

	private async parseProductInfo(productCard: WebElement): Promise<ScrapedProduct | null> {
		try {
			// Name and URL from the product title link
			const titleLink = await productCard.findElement(By.css('.product-title a'));
			const name = await titleLink.getText();
			const url = await titleLink.getAttribute('href') || '';

			// Price
			let price: number | null = null;
			try {
				const priceEl = await productCard.findElement(By.css('.product-price-and-shipping .price'));
				const priceText = await priceEl.getText();
				// Parse "¥7,150" -> 7150
				const priceMatch = priceText.match(/[\d,]+/);
				if (priceMatch) {
					price = parseInt(priceMatch[0].replace(/,/g, ''), 10);
				}
			} catch {
				// Price not found
			}

			// Image
			let imageUrl: string | undefined;
			try {
				const imgEl = await productCard.findElement(By.css('.thumbnail img'));
				imageUrl = await imgEl.getAttribute('src') || undefined;
			} catch {
				// Image not found
			}

			// Stock status - check for "out of stock" or "sold out" text
			const cardText = await productCard.getText();
			const isOutOfStock = cardText.toLowerCase().includes('out of stock') ||
				cardText.toLowerCase().includes('sold out');
			const inStock = price !== null && !isOutOfStock;

			return {
				name: name.trim(),
				url,
				price,
				currency: 'JPY',
				imageUrl,
				inStock,
				originalData: {}
			};
		} catch (e) {
			this.log(`Failed to parse product: ${e}`, 'warn');
			return null;
		}
	}

	private async getTotalPages(): Promise<number> {
		if (!this.driver) return 1;
		try {
			// Find the pagination nav and get page links
			const paginationNav = await this.driver.findElement(By.css('nav.pagination'));
			const pageLinks = await paginationNav.findElements(By.css('ul.page-list li a'));

			let maxPage = 1;
			for (const link of pageLinks) {
				try {
					const text = await link.getText();
					const pageNum = parseInt(text.trim(), 10);
					if (!isNaN(pageNum) && pageNum > maxPage) {
						maxPage = pageNum;
					}
				} catch {
					// Ignore individual link errors
				}
			}

			this.log(`Detected ${maxPage} total pages`);
			return maxPage;
		} catch (error) {
			this.log(`Could not determine total pages: ${error}`, 'warn');
			return 1;
		}
	}

	private async advancePage(): Promise<void> {
		if (!this.driver) return;
		try {
			// Scroll to pagination first
			await this.scrollToElement('nav.pagination');
			await this.sleep(500);

			// Find the "Next" button - it has class "next" within the pagination
			const nextButton = await this.driver.findElement(By.css('nav.pagination a.next'));
			await this.scrollToElement('nav.pagination a.next');
			await this.sleep(500);
			await this.clickAndWait(nextButton, 3000);
			this.log('Advanced to next page');
		} catch (error) {
			this.log(`Failed to advance page: ${error}`, 'warn');
			throw error; // Don't fallback to URL, propagate error
		}
	}

	private async scrollToElement(selector: string): Promise<void> {
		if (!this.driver) return;
		try {
			// Smooth scroll to element using JavaScript
			await this.driver.executeScript(`
				const element = document.querySelector('${selector}');
				if (element) {
					element.scrollIntoView({ behavior: 'smooth', block: 'center' });
				}
			`);
			await this.sleep(800); // Wait for smooth scroll to complete
		} catch {
			// Ignore scroll errors
		}
	}

	private async clickAndWait(element: WebElement, waitMs: number = 1000): Promise<void> {
		// Scroll element into view smoothly before clicking
		if (this.driver) {
			try {
				await this.driver.executeScript(
					"arguments[0].scrollIntoView({ behavior: 'smooth', block: 'center' });",
					element
				);
				await this.sleep(500); // Wait for scroll animation
			} catch {
				// Ignore scroll errors
			}
		}
		await element.click();
		await this.sleep(waitMs);
	}

	private async randomSleep(minMs: number = 3000, maxMs: number = 8000): Promise<void> {
		const waitTime = Math.floor(Math.random() * (maxMs - minMs) + minMs);
		this.log(`Waiting ${waitTime}ms...`);
		await this.sleep(waitTime);
	}

	private async openSandwichMenu(): Promise<void> {
		if (!this.driver) return;
		// Click sandwich menu: <div class="side-menu"><div class="menu-btn">...</div></div>
		const menuBtn = await this.driver.findElement(By.css('.side-menu .menu-btn'));
		await this.clickAndWait(menuBtn, 1000);
		this.log('Opened sandwich menu');
	}

	private async navigateToHobbies(): Promise<void> {
		if (!this.driver) return;
		// Click Hobbies expansion arrow: <div class="hb-menu-item hb-arrow-btn"></div>
		// This must be within the same container context as the previous link
		const hobbiesArrow = await this.driver.findElement(By.css('div.hb-menu-item.hb-arrow-btn'));
		await this.clickAndWait(hobbiesArrow, 1000);
		this.log('Expanded Hobbies category');
	}

	private async navigateToPlush(): Promise<void> {
		if (!this.driver) return;
		// Click Plush: <a class="... dropdown-sub-submenu ..." href=".../324-plush">
		const plushLink = await this.driver.findElement(By.css('a.dropdown-sub-submenu[href*="324-plush"]'));
		await this.clickAndWait(plushLink, 3000);
		this.log('Navigated to Plush category');
	}
}

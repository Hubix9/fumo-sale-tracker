import { Builder, Browser, By, WebDriver, WebElement } from 'selenium-webdriver';
import firefox from 'selenium-webdriver/firefox.js';
import { BaseScraper } from '../base';
import type { ScrapedProduct, ScraperConfig } from '../types';

interface FumoxFumoScraperConfig extends ScraperConfig {
	maxPages?: number;
	/** Path to the Firefox geckodriver executable */
	firefoxDriverPath?: string;
}

/**
 * Scraper for FumoxFumo store on AliExpress using Selenium with Firefox.
 * Ported directly from Python Selenium code.
 */
export class FumoxFumoScraper extends BaseScraper {
	readonly name = 'FumoxFumo (AliExpress)';
	readonly shopUrl = 'https://fumoxfumo.pl.aliexpress.com';

	private driver: WebDriver | null = null;
	private readonly storeUrl = 'https://fumoxfumo.pl.aliexpress.com/store/1100175321/pages/all-items.html';
	private readonly maxPages: number;
	private readonly firefoxDriverPath?: string;

	constructor(options?: FumoxFumoScraperConfig) {
		super(options);
		this.maxPages = options?.maxPages ?? 10;
		this.firefoxDriverPath = options?.firefoxDriverPath;
	}

	async initialize(): Promise<void> {
		// Driver is created in scrape() to match Python behavior
	}

	async cleanup(): Promise<void> {
		// Driver is closed in scrape() to match Python behavior
	}

	async scrape(): Promise<ScrapedProduct[]> {
		const fumoData: ScrapedProduct[] = [];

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
			// Step 1: Open base AliExpress page
			this.log('Opening AliExpress base page...');
			await this.driver.get("https://pl.aliexpress.com/");
			await this.randomSleep();

			// Accept cookies on the main page if present
			await this.acceptCookies();

			// Step 2: Search for "fumoxfumo" in the search bar
			this.log('Searching for fumoxfumo...');
			await this.searchForFumoxfumo();
			await this.randomSleep();

			// Step 3: Click the first listing
			this.log('Clicking first listing...');
			await this.clickFirstListing();
			await this.randomSleep();

			// Step 4: Find and click the shop name on the listing page
			this.log('Finding shop name on listing page...');
			await this.clickShopName();
			await this.randomSleep();

			// Step 5: Navigate to "All Products" page
			this.log('Navigating to All Products page...');
			await this.navigateToAllProducts();
			await this.randomSleep();

			// Now configure language/currency on the shop page
			await this.setLanguageAndCurrency();

			const totalPages = Math.min(await this.getTotalPages(), this.maxPages);

			for (let i = 0; i < totalPages; i++) {
				const productCards = await this.findAllProducts();
				console.log(productCards.length);

				for (const productCard of productCards) {
					const product = await this.parseProductInfo(productCard);
					if (product) {
						fumoData.push(product);
					}
				}

				await this.advancePage();
			}
		} finally {
			await this.driver.close();
			await this.driver.quit();
		}

		return fumoData;
	}

	private async acceptCookies(): Promise<void> {
		if (!this.driver) return;
		try {
			const element = await this.driver.findElement(By.xpath('//*[text()[contains(., "Accept cookies")] or text()[contains(., "Akceptuj pliki cookie")] or text()[contains(., "Accept")]]'));
			await this.clickAndWait(element);
			this.log('Accepted cookies');
		} catch {
			this.log('No cookie consent found or already accepted');
		}
	}

	private async setLanguageAndCurrency(): Promise<void> {
		if (!this.driver) return;

		try {
			this.log('Configuring shipment settings...');

			const shipToButton = await this.driver.findElement(By.xpath('//div[contains(@class, "ship-to--menuItem")]'));
			await shipToButton.click();
			await this.sleep(2000);
			this.log('Clicked ship-to button');

			const shipToPopup = await this.driver.findElement(By.xpath('//div[contains(@class, "es--contentWrap")]'));

			let allSelectors = await shipToPopup.findElements(By.xpath('//div[contains(@class, "select--text")]'));
			let allDropdowns = await shipToPopup.findElements(By.xpath('//div[contains(@class, "select--popup")]'));
			const saveButton = await shipToPopup.findElement(By.xpath('//div[contains(@class, "es--saveBtn")]'));

			const selectPoland = async () => {
				const selector = allSelectors[0];
				const dropdown = allDropdowns[0];
				await this.clickAndWait(selector, 2000);
				const expectedValue = await dropdown.findElement(By.xpath('//span[text()[contains(., "Poland")]]'));
				await this.clickAndWait(expectedValue);
				this.log('Selected Poland');
			};

			const selectMalopolskie = async () => {
				const selector = allSelectors[1];
				const dropdown = allDropdowns[1];
				await this.clickAndWait(selector, 2000);
				const expectedValue = await dropdown.findElement(By.xpath('//*[text()[contains(., "Malopolskie")]]'));
				await this.clickAndWait(expectedValue);
				this.log('Selected Malopolskie');
			};

			const selectKrakow = async () => {
				const selector = allSelectors[2];
				const dropdown = allDropdowns[2];
				await this.clickAndWait(selector, 2000);
				const expectedValue = await dropdown.findElement(By.xpath('//*[text()[contains(., "Krakow")]]'));
				await this.clickAndWait(expectedValue);
				this.log('Selected Krakow');
			};

			await selectPoland();

			// Re-fetch selectors after Poland selection (DOM may have changed)
			allSelectors = await shipToPopup.findElements(By.xpath('//div[contains(@class, "select--text")]'));
			allDropdowns = await shipToPopup.findElements(By.xpath('//div[contains(@class, "select--popup")]'));

			try {
				await selectMalopolskie();
			} catch {
				this.log('Malopolskie not found, skipping region selection', 'warn');
			}

			try {
				await selectKrakow();
			} catch {
				this.log('Krakow not found, skipping city selection', 'warn');
			}

			await this.clickAndWait(saveButton, 3000);
			this.log('Shipment settings configured');
		} catch (error) {
			this.log(`Failed to configure shipment settings: ${error}`, 'warn');
		}
	}

	private async findAllProducts(): Promise<WebElement[]> {
		if (!this.driver) return [];
		const productContainer = await this.driver.findElement(By.xpath('//div[@id="bd"]'));
		const productCards = await productContainer.findElements(By.xpath('.//a[@ae_object_type="product"]'));
		return productCards;
	}

	private async parseProductInfo(productCard: WebElement): Promise<ScrapedProduct | null> {
		try {
			const image = await productCard.findElement(By.xpath('.//div/img'));
			const imageUrl = await image.getAttribute('src');
			console.log(imageUrl);

			const nameEl = await productCard.findElement(By.xpath('.//span[@numberoflines="2"]'));
			const name = await nameEl.getText();
			console.log(name);

			const divs = await productCard.findElements(By.xpath('.//div'));
			const priceContainer = divs[3];
			const allSpans = await priceContainer.findElements(By.xpath('.//span'));
			const priceSpans = allSpans.slice(1, 5);

			for (const span of priceSpans) {
				console.log(await span.getText());
			}

			const mergedPrice = (await Promise.all(priceSpans.map(span => span.getText()))).join('');
			console.log(mergedPrice);

			// Parse price
			const priceMatch = mergedPrice.match(/[\d.,]+/);
			let price = 0;
			if (priceMatch) {
				let clean = priceMatch[0].replace(/\s/g, '');
				if (clean.includes(',') && !clean.includes('.')) {
					clean = clean.replace(',', '.');
				} else if (clean.includes(',') && clean.includes('.')) {
					clean = clean.replace(',', '');
				}
				price = parseFloat(clean) || 0;
			}

			// Get URL
			const url = await productCard.getAttribute('href') || '';

			return {
				name: name.trim(),
				url,
				price,
				currency: 'PLN',
				imageUrl: imageUrl || undefined,
				inStock: price > 0,
				originalData: { priceText: mergedPrice }
			};
		} catch (e) {
			this.log(`Failed to parse product: ${e}`, 'warn');
			return null;
		}
	}

	private async getTotalPages(): Promise<number> {
		if (!this.driver) return 1;
		const paginator = await this.driver.findElement(By.xpath('//div[@totalpage]'));
		const totalPages = await paginator.getAttribute('totalpage');
		return parseInt(totalPages || '1', 10);
	}

	private async advancePage(): Promise<void> {
		if (!this.driver) return;
		const paginator = await this.driver.findElement(By.xpath('//div[@totalpage]'));
		const buttons = await paginator.findElements(By.xpath('.//div'));
		const nextButton = buttons[buttons.length - 1];
		await this.clickAndWait(nextButton, 5000);
	}

	private async clickAndWait(element: WebElement, waitMs: number = 1000): Promise<void> {
		await element.click();
		await this.sleep(waitMs);
	}

	private async randomSleep(minMs: number = 3000, maxMs: number = 8000): Promise<void> {
		const waitTime = Math.floor(Math.random() * (maxMs - minMs) + minMs);
		this.log(`Waiting ${waitTime}ms...`);
		await this.sleep(waitTime);
	}

	private async searchForFumoxfumo(): Promise<void> {
		if (!this.driver) return;

		// Find the search input field by ID (discovered from browser exploration)
		const searchInput = await this.driver.findElement(By.id('search-words'));
		await this.clickAndWait(searchInput, 500);

		// Type "fumoxfumo" into the search box
		await searchInput.clear();
		await searchInput.sendKeys('fumoxfumo');
		await this.sleep(1000);

		// Find and click the search button (class: search--submit--2VTbd-T)
		const searchButton = await this.driver.findElement(By.xpath('//input[contains(@class, "search--submit")]'));
		await this.clickAndWait(searchButton, 5000);

		this.log('Search submitted');
	}

	private async clickFirstListing(): Promise<void> {
		if (!this.driver) return;

		// Wait for search results to load
		await this.sleep(3000);

		// Find the first product card in search results (class: search-card-item)
		const firstProduct = await this.driver.findElement(By.xpath('//a[contains(@class, "search-card-item")]'));
		await this.clickAndWait(firstProduct, 5000);

		// Handle potential new tab - switch to the newest window
		const handles = await this.driver.getAllWindowHandles();
		if (handles.length > 1) {
			await this.driver.switchTo().window(handles[handles.length - 1]);
			this.log('Switched to new tab');
		}

		this.log('Clicked first listing');
	}

	private async clickShopName(): Promise<void> {
		if (!this.driver) return;

		// Wait for the product page to load
		await this.sleep(3000);

		// Find the shop name link (class: store-detail--wrap--IhR4e1j)
		const shopLink = await this.driver.findElement(By.xpath('//a[contains(@class, "store-detail--wrap")]'));

		await this.clickAndWait(shopLink, 5000);

		// Handle potential new tab - switch to the newest window
		const handles = await this.driver.getAllWindowHandles();
		if (handles.length > 1) {
			await this.driver.switchTo().window(handles[handles.length - 1]);
			this.log('Switched to new tab');
		}

		this.log('Clicked shop name');
	}

	private async navigateToAllProducts(): Promise<void> {
		if (!this.driver) return;

		// Wait for shop page to load
		await this.sleep(3000);

		// Click the "Produkty" (Products) tab - Polish label (class: pc-store-nav-Produkty)
		const allProductsLink = await this.driver.findElement(By.xpath(
			'//a[contains(@class, "pc-store-nav-Produkty")] | ' +
			'//a[contains(@href, "all-items")] | ' +
			'//a[contains(@href, "pages/all-items")]'
		));

		await this.clickAndWait(allProductsLink, 5000);

		this.log('Navigated to All Products page');
	}
}

/**
 * Standardized product data from scrapers
 */
export interface ScrapedProduct {
	/** Product name as displayed on the shop */
	name: string;
	/** Direct URL to the product page */
	url: string;
	/** Price in the shop's currency, null if unable to parse */
	price: number | null;
	/** Currency code (USD, EUR, JPY, etc.) */
	currency: string;
	/** Whether the product is currently in stock */
	inStock: boolean;
	/** URL to the product image */
	imageUrl?: string;
	/** Any additional data the scraper wants to preserve */
	originalData?: Record<string, unknown>;
}

/**
 * Result from a scraper run
 */
export interface ScraperResult {
	/** ID of the shop that was scraped */
	shopId: number;
	/** When the scrape was performed */
	scrapedAt: Date;
	/** Products found during scraping */
	products: ScrapedProduct[];
	/** Any errors encountered during scraping */
	errors?: string[];
	/** Whether the scrape completed successfully */
	success: boolean;
}

/**
 * Configuration for a scraper
 */
export interface ScraperConfig {
	/** How often to scrape (in minutes) */
	intervalMinutes?: number;
	/** Whether this scraper is enabled */
	enabled?: boolean;
	/** Custom configuration for the scraper */
	custom?: Record<string, unknown>;
}

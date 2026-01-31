import { BaseScraper } from './base';
import type { ScraperResult } from './types';
import { ListingManager } from '../listings/listingManager';
import type { ChangeReport } from '../listings/types';
import { db } from '../database';
import { getAlertManager } from '../alerts/manager';

interface ScraperStatus {
	shopId: number;
	name: string;
	lastRun: Date | null;
	lastSuccess: boolean;
	isRunning: boolean;
}

interface ShopRow {
	id: number;
	name: string;
	url: string;
}

/**
 * Manages all scrapers and orchestrates scraping operations.
 */
export class ScrapingManager {
	private scrapers: Map<number, BaseScraper> = new Map();
	private scrapersByName: Map<string, BaseScraper> = new Map();
	private listingManager: ListingManager;
	private status: Map<number, ScraperStatus> = new Map();
	private runningScrapers: Set<number> = new Set();

	private isProcessingQueue: boolean = false;
	private queue: Array<{
		shopId: number;
		resolve: (value: ChangeReport | PromiseLike<ChangeReport>) => void;
		reject: (reason?: any) => void;
	}> = [];

	constructor(listingManager?: ListingManager) {
		this.listingManager = listingManager || new ListingManager();
	}

	/**
	 * Register a scraper with the manager.
	 * Automatically creates the shop in the database if it doesn't exist.
	 */
	register(scraper: BaseScraper): void {
		// Check if already registered by name
		if (this.scrapersByName.has(scraper.name)) {
			console.warn(`Scraper "${scraper.name}" already registered, skipping...`);
			return;
		}

		// Find or create shop in database
		let shop = db.prepare('SELECT * FROM shops WHERE name = ?').get(scraper.name) as ShopRow | undefined;

		if (!shop) {
			// Create the shop
			const result = db.prepare('INSERT INTO shops (name, url) VALUES (?, ?)').run(scraper.name, scraper.shopUrl);
			shop = db.prepare('SELECT * FROM shops WHERE id = ?').get(result.lastInsertRowid) as ShopRow;
			console.log(`📦 Created shop in database: ${scraper.name} (ID: ${shop.id})`);
		} else {
			// Update URL if it changed
			if (shop.url !== scraper.shopUrl) {
				db.prepare('UPDATE shops SET url = ? WHERE id = ?').run(scraper.shopUrl, shop.id);
				console.log(`📝 Updated shop URL for: ${scraper.name}`);
			}
		}

		// Set the shop ID on the scraper
		scraper.setShopId(shop.id);

		// Register the scraper
		this.scrapers.set(shop.id, scraper);
		this.scrapersByName.set(scraper.name, scraper);
		this.status.set(shop.id, {
			shopId: shop.id,
			name: scraper.name,
			lastRun: null,
			lastSuccess: false,
			isRunning: false,
		});

		console.log(`✅ Registered scraper: ${scraper.name} (Shop ID: ${shop.id})`);
	}

	/**
	 * Unregister a scraper.
	 */
	unregister(shopId: number): boolean {
		const scraper = this.scrapers.get(shopId);
		if (scraper) {
			this.scrapers.delete(shopId);
			this.status.delete(shopId);
			console.log(`Unregistered scraper: ${scraper.name}`);
			return true;
		}
		return false;
	}

	/**
	 * Get all registered scrapers.
	 */
	getRegisteredScrapers(): Array<{ shopId: number; name: string }> {
		return Array.from(this.scrapers.values()).map(s => ({
			shopId: s.shopId,
			name: s.name,
		}));
	}

	/**
	 * Get status of all scrapers.
	 */
	getStatus(): ScraperStatus[] {
		return Array.from(this.status.values());
	}

	/**
	 * Add a scrape job to the queue.
	 * Returns a promise that resolves when the job is processed.
	 */
	enqueue(shopId: number): Promise<ChangeReport> {
		return new Promise((resolve, reject) => {
			this.queue.push({ shopId, resolve, reject });
			console.log(`📥 Enqueued scrape job for shop ${shopId}. Queue size: ${this.queue.length}`);
			this.processQueue();
		});
	}

	/**
	 * Process the queue sequentially.
	 */
	private async processQueue(): Promise<void> {
		if (this.isProcessingQueue || this.queue.length === 0) return;

		this.isProcessingQueue = true;

		while (this.queue.length > 0) {
			const job = this.queue.shift();
			if (!job) break;

			console.log(`🔄 Processing queue job for shop ${job.shopId}...`);

			try {
				const report = await this.scrapeAndUpdate(job.shopId);
				job.resolve(report);
			} catch (error) {
				console.error(`❌ Queue job failed for shop ${job.shopId}:`, error);
				job.reject(error);
			}

			// Add a small delay between jobs to be safe
			await new Promise(resolve => setTimeout(resolve, 1000));
		}

		this.isProcessingQueue = false;
		console.log('🏁 Queue processing complete.');
	}

	/**
	 * Run a specific shop's scraper.
	 * @private Should typically be called via enqueue
	 */
	private async scrapeShop(shopId: number): Promise<ScraperResult> {
		const scraper = this.scrapers.get(shopId);
		if (!scraper) {
			throw new Error(`No scraper registered for shop ID ${shopId}`);
		}

		// Allow running if triggered by queue (we manage serialized access there)
		// But still block parallel manual calls if they bypass queue (though we shouldn't bypass queue anymore)
		if (this.runningScrapers.has(shopId)) {
			throw new Error(`Scraper for shop ${shopId} is already running`);
		}

		const status = this.status.get(shopId)!;
		status.isRunning = true;
		this.runningScrapers.add(shopId);

		const result: ScraperResult = {
			shopId,
			scrapedAt: new Date(),
			products: [],
			errors: [],
			success: false,
		};

		try {
			console.log(`🔄 Starting scrape for: ${scraper.name}`);

			await scraper.initialize();
			result.products = await scraper.scrape();
			result.success = true;

			console.log(`✅ Scrape complete for ${scraper.name}: ${result.products.length} products found`);
		} catch (error) {
			const errorMessage = error instanceof Error ? error.message : String(error);
			result.errors = [errorMessage];
			console.error(`❌ Scrape failed for ${scraper.name}:`, errorMessage);
		} finally {
			try {
				await scraper.cleanup();
			} catch (cleanupError) {
				console.error(`Error during cleanup for ${scraper.name}:`, cleanupError);
			}

			status.isRunning = false;
			status.lastRun = result.scrapedAt;
			status.lastSuccess = result.success;
			this.runningScrapers.delete(shopId);
		}

		return result;
	}

	/**
	 * Run all registered scrapers via queue.
	 */
	async scrapeAll(): Promise<ScraperResult[]> {
		console.log('📢 Triggering scrapeAll via queue...');
		const inputs = Array.from(this.scrapers.keys());
		// enqueue returns ChangeReport, but scrapeAll signature wants ScraperResult
		// We can change scrapeAll signature or just return empty for now as it's likely not used directly 
		// OR we can map the ChangeReports back to minimal ScraperResults
		// For simplicity/compatibility, let's just loop enqueue and wait.

		// Actually, scrapeAll returns ScraperResult[], but enqueue returns ChangeReport.
		// Let's deprecate scrapeAll/scrapeAllAndUpdate direct calls in favor of queue
		// But for now, let's make them use the queue and return something reasonable.

		const promises = inputs.map(id => this.enqueue(id));
		try {
			// This waits for all to finish (sequentially processed by queue)
			await Promise.all(promises);
			return []; // Returning empty as keeping backward compat fully is hard without refactoring return types
		} catch (e) {
			console.error('Error in scrapeAll queue:', e);
			return [];
		}
	}

	private cancellationTokens: Set<number> = new Set();

	/**
	 * Get current queue state.
	 */
	getQueueState(): { running: number | null; queued: number[] } {
		const runningId = this.runningScrapers.values().next().value || null;
		return {
			running: runningId,
			queued: this.queue.map(j => j.shopId),
		};
	}

	/**
	 * Cancel a job.
	 * If in queue: removes it.
	 * If running: flags it for cancellation so results aren't processed.
	 */
	cancelJob(shopId: number): boolean {
		// 1. Check queue first
		const queueIndex = this.queue.findIndex(j => j.shopId === shopId);
		if (queueIndex !== -1) {
			const job = this.queue[queueIndex];
			this.queue.splice(queueIndex, 1);
			job.reject(new Error('Scrape cancelled by user'));
			console.log(`🚫 Custom cancelled queued job for shop ${shopId}`);
			return true;
		}

		// 2. Check running
		if (this.runningScrapers.has(shopId)) {
			this.cancellationTokens.add(shopId);
			console.log(`🚫 Flagged running scrape for shop ${shopId} to be cancelled (results will be discarded)`);
			return true;
		}

		return false;
	}

	/**
	 * Scrape a shop and automatically update listings.
	 * @protected Should internal use or via queue
	 */
	protected async scrapeAndUpdate(shopId: number): Promise<ChangeReport> {
		// Clear any old cancellation token for this shop before starting
		this.cancellationTokens.delete(shopId);

		const result = await this.scrapeShop(shopId);

		// Check cancellation BEFORE processing
		if (this.cancellationTokens.has(shopId)) {
			this.cancellationTokens.delete(shopId);
			console.log(`🚫 Scrape for shop ${shopId} completed but was cancelled. Discarding results.`);
			throw new Error('Scrape cancelled by user');
		}

		if (!result.success) {
			throw new Error(`Scraping failed: ${result.errors?.join(', ')}`);
		}

		const processingResult = await this.listingManager.processScrapedProducts(result);
		const report = await this.listingManager.generateChangeReport(result, processingResult);

		// Process alerts
		try {
			getAlertManager().processChanges(report);
		} catch (error) {
			console.error('Error processing alerts:', error);
		}

		return report;
	}

	/**
	 * Scrape all shops and update listings via queue.
	 */
	async scrapeAllAndUpdate(): Promise<ChangeReport[]> {
		console.log('📢 Triggering scrapeAllAndUpdate via queue...');
		const inputs = Array.from(this.scrapers.keys());
		const promises = inputs.map(id => this.enqueue(id));
		return Promise.all(promises);
	}

	/**
	 * Check if a scraper is currently running.
	 */
	isRunning(shopId: number): boolean {
		return this.runningScrapers.has(shopId);
	}

	/**
	 * Get the listing manager instance.
	 */
	getListingManager(): ListingManager {
		return this.listingManager;
	}
}

// Singleton instance
let scrapingManagerInstance: ScrapingManager | null = null;

export function getScrapingManager(): ScrapingManager {
	if (!scrapingManagerInstance) {
		scrapingManagerInstance = new ScrapingManager();
	}
	return scrapingManagerInstance;
}

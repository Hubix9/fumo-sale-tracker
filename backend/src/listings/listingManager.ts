import { db } from '../database';
import type { ScrapedProduct, ScraperResult } from '../scraping/types';
import type { PriceChange, StockChange, ProcessingResult, PriceHistoryEntry, ChangeReport } from './types';
import { getAiManager } from '../ai';

interface ProductListing {
	id: number;
	product_id: number;
	shop_id: number;
	url: string;
	price: number | null;
	currency: string;
	in_stock: number;
	last_checked: string | null;
}

interface Shop {
	id: number;
	name: string;
}

interface Product {
	id: number;
	name: string;
}

/**
 * Manages product listings - storing, updating, and comparing listing data.
 */
export class ListingManager {
	/**
	 * Process scraped products and update the database.
	 * Creates new listings or updates existing ones, tracking price/stock changes.
	 */
	async processScrapedProducts(result: ScraperResult): Promise<ProcessingResult> {
		const priceChanges: PriceChange[] = [];
		const stockChanges: StockChange[] = [];
		const createdItems: any[] = []; // Typed as ItemDetail[] in interface but implicit here
		let updated = 0;

		const shop = db.prepare('SELECT * FROM shops WHERE id = ?').get(result.shopId) as Shop | undefined;
		if (!shop) {
			throw new Error(`Shop with ID ${result.shopId} not found`);
		}

		for (const scraped of result.products) {
			try {
				const existingListing = await this.findListingByUrl(scraped.url, result.shopId);

				if (existingListing) {
					// Update existing listing
					const changes = await this.updateListing(existingListing, scraped, shop);
					if (changes.priceChange) priceChanges.push(changes.priceChange);
					if (changes.stockChange) stockChanges.push(changes.stockChange);
					updated++;
				} else {
					// Create new listing
					const listingId = await this.createListing(scraped, result.shopId);
					createdItems.push({
						listingId,
						productName: scraped.name,
						shopName: shop.name,
						price: scraped.price,
						currency: scraped.currency,
						url: scraped.url,
						inStock: scraped.inStock
					});
				}
			} catch (error) {
				console.error(`Error processing product "${scraped.name}":`, error);
			}
		}

		// Update last_checked for all processed listings
		if (result.products.length > 0) {
			db.prepare(`
				UPDATE product_listings 
				SET last_checked = ? 
				WHERE shop_id = ? AND url IN (${result.products.map(() => '?').join(',')})
			`).run(result.scrapedAt.toISOString(), result.shopId, ...result.products.map(p => p.url));
		}

		return { createdItems, updated, priceChanges, stockChanges };
	}

	/**
	 * Find an existing listing by URL and shop ID.
	 */
	private async findListingByUrl(url: string, shopId: number): Promise<ProductListing | null> {
		const listing = db.prepare(`
      SELECT * FROM product_listings 
      WHERE url = ? AND shop_id = ?
    `).get(url, shopId) as ProductListing | undefined;

		return listing || null;
	}

	/**
	 * Create a new listing from scraped data.
	 * Also creates a new product if one doesn't exist.
	 */
	private async createListing(scraped: ScrapedProduct, shopId: number): Promise<number> {
		// First, try to find or create a product using embedding-based matching
		const matchResult = await this.matchProduct(scraped, shopId);
		let productId = matchResult.productId;
		const embedding = matchResult.embedding;
		const characterNames = matchResult.characterNames;

		if (!productId) {
			// Create a new product
			const result = db.prepare(`
        INSERT INTO products (name, image_url) VALUES (?, ?)
      `).run(scraped.name, scraped.imageUrl || null);
			productId = result.lastInsertRowid as number;

			// Store the embedding for the new product
			if (embedding) {
				const aiManager = getAiManager();
				aiManager.storeProductEmbedding(productId, embedding);
				console.log(`📊 Stored embedding for new product: ${scraped.name}`);
			}

			// Store character names (already extracted in matchProduct)
			if (characterNames.length > 0) {
				const aiManager = getAiManager();
				aiManager.storeCharacterNames(productId, characterNames);
			}
		} else {
			// Product matched - check if this shop already has a listing for this product
			const existingListing = db.prepare(`
				SELECT id FROM product_listings WHERE product_id = ? AND shop_id = ?
			`).get(productId, shopId) as { id: number } | undefined;

			if (existingListing) {
				// This product already has a listing from this shop
				// This can happen with cross-shop matching - the same product exists in another shop
				// In this case, we should NOT merge but create a new product for this shop's variant
				console.log(`⚠️ Product ${productId} already has a listing from shop ${shopId}, creating new product for: ${scraped.name}`);
				const result = db.prepare(`
					INSERT INTO products (name, image_url) VALUES (?, ?)
				`).run(scraped.name, scraped.imageUrl || null);
				productId = result.lastInsertRowid as number;

				// Store the embedding for the new product
				if (embedding) {
					const aiManager = getAiManager();
					aiManager.storeProductEmbedding(productId, embedding);
				}

				// Store character names (already extracted in matchProduct)
				if (characterNames.length > 0) {
					const aiManager = getAiManager();
					aiManager.storeCharacterNames(productId, characterNames);
				}
			}
		}

		// Create the listing
		const result = db.prepare(`
      INSERT INTO product_listings (product_id, shop_id, url, price, currency, in_stock, last_checked)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
			productId,
			shopId,
			scraped.url,
			scraped.price,
			scraped.currency,
			scraped.inStock ? 1 : 0,
			new Date().toISOString()
		);

		const listingId = result.lastInsertRowid as number;

		// Record initial price in history
		if (scraped.price !== null) {
			this.recordPriceHistory(listingId, scraped.price, scraped.inStock);
		}

		return listingId;
	}

	/**
	 * Update an existing listing with new scraped data.
	 */
	private async updateListing(
		existing: ProductListing,
		scraped: ScrapedProduct,
		shop: Shop
	): Promise<{ priceChange?: PriceChange; stockChange?: StockChange }> {
		const result: { priceChange?: PriceChange; stockChange?: StockChange } = {};

		const product = db.prepare('SELECT * FROM products WHERE id = ?').get(existing.product_id) as Product;
		const productName = product?.name || scraped.name;

		// Check for price change
		if (existing.price !== scraped.price) {
			result.priceChange = {
				listingId: existing.id,
				productName,
				shopName: shop.name,
				oldPrice: existing.price,
				newPrice: scraped.price,
				currency: scraped.currency,
				changedAt: new Date(),
			};
		}

		// Check for stock change
		const wasInStock = existing.in_stock === 1;
		if (wasInStock !== scraped.inStock) {
			result.stockChange = {
				listingId: existing.id,
				productName,
				shopName: shop.name,
				wasInStock,
				nowInStock: scraped.inStock,
				changedAt: new Date(),
			};
		}

		// Update the listing
		db.prepare(`
      UPDATE product_listings 
      SET price = ?, currency = ?, in_stock = ?, last_checked = ?
      WHERE id = ?
    `).run(scraped.price, scraped.currency, scraped.inStock ? 1 : 0, new Date().toISOString(), existing.id);

		// Record in price history on every check (not just when changed)
		// This provides a complete audit trail of when listings were scraped
		this.recordPriceHistory(existing.id, scraped.price ?? 0, scraped.inStock);

		return result;
	}

	/**
	 * Record a price/stock snapshot in history.
	 */
	private recordPriceHistory(listingId: number, price: number, inStock: boolean): void {
		db.prepare(`
      INSERT INTO price_history (listing_id, price, in_stock, recorded_at)
      VALUES (?, ?, ?, ?)
    `).run(listingId, price, inStock ? 1 : 0, new Date().toISOString());
	}

	/**
	 * Try to match a scraped product to an existing product.
	 * Uses URL matching first, then embedding-based similarity + character name matching for cross-shop deduplication.
	 */
	async matchProduct(scraped: ScrapedProduct, shopId: number): Promise<{ productId: number | null; embedding: number[] | null; characterNames: string[] }> {
		// First, check if there's an existing listing with same URL in this shop
		const existing = db.prepare(`
      SELECT product_id FROM product_listings 
      WHERE url = ? AND shop_id = ?
    `).get(scraped.url, shopId) as { product_id: number } | undefined;

		if (existing) {
			return { productId: existing.product_id, embedding: null, characterNames: [] };
		}

		// No URL match - try embedding-based similarity matching (across ALL shops)
		try {
			const aiManager = getAiManager();

			// Extract character names from the new product first
			const characterNames = await aiManager.extractCharacterNames(scraped.name);

			// Generate embedding for the product name
			const embeddingResult = await aiManager.generateEmbedding(scraped.name);
			const embedding = embeddingResult.embedding;

			// Find similar products across all shops (requires both embedding similarity AND character name match)
			const similarProductId = await aiManager.findSimilarProduct(embedding, characterNames);

			if (similarProductId) {
				console.log(`🔗 Merging "${scraped.name}" with existing product (ID: ${similarProductId})`);
				return { productId: similarProductId, embedding: null, characterNames };
			}

			// No match found - return embedding and character names so they can be stored with new product
			return { productId: null, embedding, characterNames };
		} catch (error) {
			console.error('Error during embedding-based matching:', error);
			// Fall back to no match if AI fails
			return { productId: null, embedding: null, characterNames: [] };
		}
	}

	/**
	 * Get price history for a listing.
	 */
	async getPriceHistory(listingId: number): Promise<PriceHistoryEntry[]> {
		const rows = db.prepare(`
      SELECT * FROM price_history 
      WHERE listing_id = ? 
      ORDER BY recorded_at DESC
    `).all(listingId) as Array<{
			id: number;
			listing_id: number;
			price: number;
			in_stock: number;
			recorded_at: string;
		}>;

		return rows.map(row => ({
			id: row.id,
			listingId: row.listing_id,
			price: row.price,
			inStock: row.in_stock === 1,
			recordedAt: new Date(row.recorded_at),
		}));
	}

	/**
	 * Generate a change report for a shop based on latest scrape.
	 */
	async generateChangeReport(result: ScraperResult, processingResult: ProcessingResult): Promise<ChangeReport> {
		const shop = db.prepare('SELECT * FROM shops WHERE id = ?').get(result.shopId) as Shop;

		return {
			shopId: result.shopId,
			shopName: shop?.name || 'Unknown',
			scrapedAt: result.scrapedAt,
			priceChanges: processingResult.priceChanges,
			stockChanges: processingResult.stockChanges,
			newItems: processingResult.createdItems,
			updatedListings: processingResult.updated,
		};
	}
}

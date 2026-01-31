import { Router, Request, Response } from 'express';
import { db } from '../database';

const router = Router();

// Get all products (with optional search and sort)
router.get('/', (req: Request, res: Response) => {
	try {
		const search = req.query.search as string | undefined;
		const sort = req.query.sort as string | undefined;
		const shops = req.query.shops as string | undefined;

		let query = `
      SELECT p.*, 
        (SELECT COUNT(*) FROM product_listings WHERE product_id = p.id) as listing_count,
        (SELECT MIN(price) FROM product_listings WHERE product_id = p.id AND in_stock = 1) as min_price,
        (SELECT currency FROM product_listings WHERE product_id = p.id AND in_stock = 1 ORDER BY price ASC LIMIT 1) as min_currency
      FROM products p
    `;
		const params: string[] = [];
		const conditions: string[] = [];

		if (search && search.trim()) {
			conditions.push(`LOWER(p.name) LIKE LOWER(?)`);
			params.push(`%${search.trim()}%`);
		}

		if (shops && shops.trim()) {
			const shopIds = shops.split(',').map(id => parseInt(id.trim())).filter(id => !isNaN(id));
			if (shopIds.length > 0) {
				const placeholders = shopIds.map(() => '?').join(',');
				conditions.push(`p.id IN (SELECT product_id FROM product_listings WHERE shop_id IN (${placeholders}))`);
				params.push(...shopIds.map(id => id.toString()));
			}
		}

		if (conditions.length > 0) {
			query += ` WHERE ${conditions.join(' AND ')}`;
		}

		// Apply sorting
		switch (sort) {
			case 'name':
				query += ` ORDER BY p.name ASC`;
				break;
			case 'name-desc':
				query += ` ORDER BY p.name DESC`;
				break;
			case 'newest':
				query += ` ORDER BY p.created_at DESC`;
				break;
			case 'oldest':
				query += ` ORDER BY p.created_at ASC`;
				break;
			case 'listings':
			default:
				query += ` ORDER BY listing_count DESC, p.created_at DESC`;
				break;
		}

		const products = db.prepare(query).all(...params);
		res.json(products);
	} catch (error) {
		console.error('Error fetching products:', error);
		res.status(500).json({ error: 'Failed to fetch products' });
	}
});

// Get product by ID with listings and price history
router.get('/:id', (req: Request, res: Response) => {
	try {
		const product = db.prepare(`
			SELECT p.*, 
				CASE WHEN f.id IS NOT NULL THEN 1 ELSE 0 END as is_favorite
			FROM products p
			LEFT JOIN favorites f ON p.id = f.product_id
			WHERE p.id = ?
		`).get(req.params.id) as any;

		if (!product) {
			res.status(404).json({ error: 'Product not found' });
			return;
		}

		// Get listings sorted by price (cheapest first)
		const listings = db.prepare(`
      SELECT pl.*, s.name as shop_name, s.url as shop_url
      FROM product_listings pl
      JOIN shops s ON pl.shop_id = s.id
      WHERE pl.product_id = ?
      ORDER BY CASE WHEN pl.price IS NULL THEN 1 ELSE 0 END, pl.price ASC
    `).all(req.params.id);

		// Get price history for each listing
		const listingsWithHistory = listings.map((listing: any) => {
			const priceHistory = db.prepare(`
        SELECT id, price, in_stock, recorded_at
        FROM price_history
        WHERE listing_id = ?
        ORDER BY recorded_at DESC
        LIMIT 50
      `).all(listing.id);

			return {
				...listing,
				price_history: priceHistory.map((h: any) => ({
					...h,
					in_stock: h.in_stock === 1
				}))
			};
		});

		res.json({ ...product, listings: listingsWithHistory });
	} catch (error) {
		console.error('Error fetching product:', error);
		res.status(500).json({ error: 'Failed to fetch product' });
	}
});

// Get price history for a specific listing
router.get('/listings/:listingId/history', (req: Request, res: Response) => {
	try {
		const listingId = req.params.listingId;

		// Verify listing exists
		const listing = db.prepare('SELECT * FROM product_listings WHERE id = ?').get(listingId);
		if (!listing) {
			res.status(404).json({ error: 'Listing not found' });
			return;
		}

		const priceHistory = db.prepare(`
      SELECT id, price, in_stock, recorded_at
      FROM price_history
      WHERE listing_id = ?
      ORDER BY recorded_at DESC
    `).all(listingId);

		res.json(priceHistory.map((h: any) => ({
			...h,
			in_stock: h.in_stock === 1
		})));
	} catch (error) {
		console.error('Error fetching price history:', error);
		res.status(500).json({ error: 'Failed to fetch price history' });
	}
});

// Create product
router.post('/', (req: Request, res: Response) => {
	try {
		const { name, image_url } = req.body;
		if (!name) {
			res.status(400).json({ error: 'Name is required' });
			return;
		}

		const result = db.prepare('INSERT INTO products (name, image_url) VALUES (?, ?)').run(name, image_url || null);
		const product = db.prepare('SELECT * FROM products WHERE id = ?').get(result.lastInsertRowid);
		res.status(201).json(product);
	} catch (error) {
		console.error('Error creating product:', error);
		res.status(500).json({ error: 'Failed to create product' });
	}
});

// Update product
router.put('/:id', (req: Request, res: Response) => {
	try {
		const { name, image_url } = req.body;
		const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
		if (!existing) {
			res.status(404).json({ error: 'Product not found' });
			return;
		}

		db.prepare('UPDATE products SET name = ?, image_url = ? WHERE id = ?')
			.run(name || (existing as { name: string }).name, image_url, req.params.id);
		const product = db.prepare('SELECT * FROM products WHERE id = ?').get(req.params.id);
		res.json(product);
	} catch (error) {
		console.error('Error updating product:', error);
		res.status(500).json({ error: 'Failed to update product' });
	}
});

// Delete product
router.delete('/:id', (req: Request, res: Response) => {
	try {
		const result = db.prepare('DELETE FROM products WHERE id = ?').run(req.params.id);
		if (result.changes === 0) {
			res.status(404).json({ error: 'Product not found' });
			return;
		}
		res.status(204).send();
	} catch (error) {
		console.error('Error deleting product:', error);
		res.status(500).json({ error: 'Failed to delete product' });
	}
});

export default router;


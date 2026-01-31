import { Router, Request, Response } from 'express';
import { db } from '../database';

const router = Router();

// Get all shops
router.get('/', (_req: Request, res: Response) => {
	try {
		const shops = db.prepare(`
      SELECT s.*, 
        (SELECT COUNT(*) FROM product_listings WHERE shop_id = s.id) as product_count
      FROM shops s
      ORDER BY s.name ASC
    `).all();
		res.json(shops);
	} catch (error) {
		console.error('Error fetching shops:', error);
		res.status(500).json({ error: 'Failed to fetch shops' });
	}
});

// Get shop by ID with listings
router.get('/:id', (req: Request, res: Response) => {
	try {
		const shop = db.prepare('SELECT * FROM shops WHERE id = ?').get(req.params.id);
		if (!shop) {
			res.status(404).json({ error: 'Shop not found' });
			return;
		}

		const listings = db.prepare(`
      SELECT pl.*, p.name as product_name, p.image_url as product_image
      FROM product_listings pl
      JOIN products p ON pl.product_id = p.id
      WHERE pl.shop_id = ?
    `).all(req.params.id);

		res.json({ ...shop, listings });
	} catch (error) {
		console.error('Error fetching shop:', error);
		res.status(500).json({ error: 'Failed to fetch shop' });
	}
});

// Create shop
router.post('/', (req: Request, res: Response) => {
	try {
		const { name, url } = req.body;
		if (!name || !url) {
			res.status(400).json({ error: 'Name and URL are required' });
			return;
		}

		const result = db.prepare('INSERT INTO shops (name, url) VALUES (?, ?)').run(name, url);
		const shop = db.prepare('SELECT * FROM shops WHERE id = ?').get(result.lastInsertRowid);
		res.status(201).json(shop);
	} catch (error: unknown) {
		if (error instanceof Error && error.message.includes('UNIQUE constraint failed')) {
			res.status(409).json({ error: 'Shop with this name already exists' });
			return;
		}
		console.error('Error creating shop:', error);
		res.status(500).json({ error: 'Failed to create shop' });
	}
});

// Update shop
router.put('/:id', (req: Request, res: Response) => {
	try {
		const { name, url } = req.body;
		const existing = db.prepare('SELECT * FROM shops WHERE id = ?').get(req.params.id);
		if (!existing) {
			res.status(404).json({ error: 'Shop not found' });
			return;
		}

		db.prepare('UPDATE shops SET name = ?, url = ? WHERE id = ?')
			.run(
				name || (existing as { name: string }).name,
				url || (existing as { url: string }).url,
				req.params.id
			);
		const shop = db.prepare('SELECT * FROM shops WHERE id = ?').get(req.params.id);
		res.json(shop);
	} catch (error) {
		console.error('Error updating shop:', error);
		res.status(500).json({ error: 'Failed to update shop' });
	}
});

// Delete shop
router.delete('/:id', (req: Request, res: Response) => {
	try {
		const result = db.prepare('DELETE FROM shops WHERE id = ?').run(req.params.id);
		if (result.changes === 0) {
			res.status(404).json({ error: 'Shop not found' });
			return;
		}
		res.status(204).send();
	} catch (error) {
		console.error('Error deleting shop:', error);
		res.status(500).json({ error: 'Failed to delete shop' });
	}
});

// Clear all data for a shop (listings and price history) but keep the shop
router.delete('/:id/data', (req: Request, res: Response) => {
	try {
		const shop = db.prepare('SELECT * FROM shops WHERE id = ?').get(req.params.id);
		if (!shop) {
			res.status(404).json({ error: 'Shop not found' });
			return;
		}

		// Get all listing IDs for this shop
		const listings = db.prepare('SELECT id FROM product_listings WHERE shop_id = ?').all(req.params.id) as { id: number }[];
		const listingIds = listings.map(l => l.id);

		// Delete price history for all listings (if any exist)
		if (listingIds.length > 0) {
			const placeholders = listingIds.map(() => '?').join(',');
			db.prepare(`DELETE FROM price_history WHERE listing_id IN (${placeholders})`).run(...listingIds);
		}

		// Delete all listings for this shop
		const result = db.prepare('DELETE FROM product_listings WHERE shop_id = ?').run(req.params.id);

		// Clean up orphaned products (products with no remaining listings)
		const orphanedProducts = db.prepare(`
			DELETE FROM products 
			WHERE id NOT IN (SELECT DISTINCT product_id FROM product_listings)
		`).run();

		res.json({
			success: true,
			deletedListings: result.changes,
			deletedProducts: orphanedProducts.changes,
			deletedHistoryEntries: listingIds.length > 0 ? 'cleared' : 0
		});
	} catch (error) {
		console.error('Error clearing shop data:', error);
		res.status(500).json({ error: 'Failed to clear shop data' });
	}
});

export default router;


import { Router, Request, Response } from 'express';
import { db } from '../database';

const router = Router();

// Get all favorite products
router.get('/', (_req: Request, res: Response) => {
	try {
		const favorites = db.prepare(`
			SELECT p.*, 
				(SELECT COUNT(*) FROM product_listings WHERE product_id = p.id) as listing_count,
				(SELECT MIN(price) FROM product_listings WHERE product_id = p.id AND in_stock = 1) as min_price,
				(SELECT currency FROM product_listings WHERE product_id = p.id AND in_stock = 1 ORDER BY price ASC LIMIT 1) as min_currency
			FROM products p
			JOIN favorites f ON p.id = f.product_id
			ORDER BY f.created_at DESC
		`).all();

		res.json(favorites);
	} catch (error) {
		console.error('Error fetching favorites:', error);
		res.status(500).json({ error: 'Failed to fetch favorites' });
	}
});

// Toggle favorite status
router.post('/:productId', (req: Request, res: Response) => {
	try {
		const productId = req.params.productId;

		// Check if product exists
		const product = db.prepare('SELECT id FROM products WHERE id = ?').get(productId);
		if (!product) {
			res.status(404).json({ error: 'Product not found' });
			return;
		}

		// Check if already favorited
		const favorite = db.prepare('SELECT id FROM favorites WHERE product_id = ?').get(productId);

		if (favorite) {
			// Remove from favorites
			db.prepare('DELETE FROM favorites WHERE product_id = ?').run(productId);
			res.json({ is_favorite: false });
		} else {
			// Add to favorites
			db.prepare('INSERT INTO favorites (product_id) VALUES (?)').run(productId);
			res.json({ is_favorite: true });
		}
	} catch (error) {
		console.error('Error toggling favorite:', error);
		res.status(500).json({ error: 'Failed to toggle favorite' });
	}
});

export default router;

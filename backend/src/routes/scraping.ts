import { Router, Request, Response } from 'express';
import { getScrapingManager } from '../scraping/manager';

const router = Router();

/**
 * Get status of all registered scrapers
 */
router.get('/status', (_req: Request, res: Response) => {
	try {
		const manager = getScrapingManager();
		const status = manager.getStatus();
		const scrapers = manager.getRegisteredScrapers();

		res.json({
			registeredScrapers: scrapers.length,
			scrapers: status,
		});
	} catch (error) {
		console.error('Error getting scraper status:', error);
		res.status(500).json({ error: 'Failed to get scraper status' });
	}
});

/**
 * Get list of registered scrapers
 */
router.get('/scrapers', (_req: Request, res: Response) => {
	try {
		const manager = getScrapingManager();
		const scrapers = manager.getRegisteredScrapers();
		res.json(scrapers);
	} catch (error) {
		console.error('Error getting scrapers:', error);
		res.status(500).json({ error: 'Failed to get scrapers' });
	}
});

/**
 * Trigger scrape for a specific shop
 */
router.post('/:shopId', async (req: Request, res: Response) => {
	try {
		const shopIdParam = req.params.shopId;
		const shopId = parseInt(Array.isArray(shopIdParam) ? shopIdParam[0] : shopIdParam, 10);
		if (isNaN(shopId)) {
			res.status(400).json({ error: 'Invalid shop ID' });
			return;
		}

		const manager = getScrapingManager();

		if (manager.isRunning(shopId)) {
			res.status(409).json({ error: 'Scraper is already running for this shop' });
			return;
		}

		// Run scrape and update in background
		const report = await manager.scrapeAndUpdate(shopId);

		res.json({
			success: true,
			report,
		});
	} catch (error) {
		console.error('Error triggering scrape:', error);
		res.status(500).json({
			error: error instanceof Error ? error.message : 'Failed to trigger scrape'
		});
	}
});

/**
 * Trigger scrape for all shops
 */
router.post('/', async (_req: Request, res: Response) => {
	try {
		const manager = getScrapingManager();
		const reports = await manager.scrapeAllAndUpdate();

		res.json({
			success: true,
			totalScraped: reports.length,
			reports,
		});
	} catch (error) {
		console.error('Error triggering scrape all:', error);
		res.status(500).json({ error: 'Failed to trigger scrape' });
	}
});

export default router;

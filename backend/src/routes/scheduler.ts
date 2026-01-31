import { Router, Request, Response } from 'express';
import { getScheduler } from '../scheduler';
import { getScrapingManager } from '../scraping/manager';
import { db } from '../database';

const router = Router();

/**
 * Get all schedules with shop info
 */
router.get('/', (_req: Request, res: Response) => {
	try {
		const scheduler = getScheduler();
		const schedules = scheduler.getAllSchedules();

		// Also get shops without schedules
		const shopsWithoutSchedules = db.prepare(`
			SELECT s.id, s.name, s.url
			FROM shops s
			LEFT JOIN schedules sc ON s.id = sc.shop_id
			WHERE sc.id IS NULL
		`).all() as Array<{ id: number; name: string; url: string }>;

		// Create default schedule objects for shops without schedules
		const defaultSchedules = shopsWithoutSchedules.map(shop => ({
			id: null,
			shop_id: shop.id,
			shop_name: shop.name,
			shop_url: shop.url,
			enabled: false,
			schedule_type: 'interval',
			interval_minutes: 60,
			cron_expression: null,
			last_run: null,
			next_run: null,
			created_at: null,
		}));

		res.json([...schedules, ...defaultSchedules]);
	} catch (error) {
		console.error('Error fetching schedules:', error);
		res.status(500).json({ error: 'Failed to fetch schedules' });
	}
});

/**
 * Get scheduler status
 */
router.get('/status', (_req: Request, res: Response) => {
	try {
		const scheduler = getScheduler();
		res.json(scheduler.getStatus());
	} catch (error) {
		console.error('Error getting scheduler status:', error);
		res.status(500).json({ error: 'Failed to get scheduler status' });
	}
});

/**
 * Get schedule for a specific shop
 */
router.get('/:shopId', (req: Request, res: Response) => {
	try {
		const shopId = parseInt(req.params.shopId as string, 10);
		if (isNaN(shopId)) {
			res.status(400).json({ error: 'Invalid shop ID' });
			return;
		}

		const scheduler = getScheduler();
		const schedule = scheduler.getSchedule(shopId);

		if (!schedule) {
			// Return default schedule for shop without one
			const shop = db.prepare('SELECT id, name, url FROM shops WHERE id = ?')
				.get(shopId) as { id: number; name: string; url: string } | undefined;

			if (!shop) {
				res.status(404).json({ error: 'Shop not found' });
				return;
			}

			res.json({
				id: null,
				shop_id: shop.id,
				shop_name: shop.name,
				shop_url: shop.url,
				enabled: false,
				schedule_type: 'interval',
				interval_minutes: 60,
				cron_expression: null,
				last_run: null,
				next_run: null,
			});
			return;
		}

		res.json(schedule);
	} catch (error) {
		console.error('Error fetching schedule:', error);
		res.status(500).json({ error: 'Failed to fetch schedule' });
	}
});

/**
 * Create or update schedule for a shop
 */
router.put('/:shopId', (req: Request, res: Response) => {
	try {
		const shopId = parseInt(req.params.shopId as string, 10);
		if (isNaN(shopId)) {
			res.status(400).json({ error: 'Invalid shop ID' });
			return;
		}

		// Verify shop exists
		const shop = db.prepare('SELECT id FROM shops WHERE id = ?').get(shopId);
		if (!shop) {
			res.status(404).json({ error: 'Shop not found' });
			return;
		}

		const scheduler = getScheduler();
		const schedule = scheduler.upsertSchedule(shopId, req.body);
		res.json(schedule);
	} catch (error) {
		console.error('Error updating schedule:', error);
		res.status(500).json({ error: 'Failed to update schedule' });
	}
});

/**
 * Delete schedule for a shop
 */
router.delete('/:shopId', (req: Request, res: Response) => {
	try {
		const shopId = parseInt(req.params.shopId as string, 10);
		if (isNaN(shopId)) {
			res.status(400).json({ error: 'Invalid shop ID' });
			return;
		}

		const scheduler = getScheduler();
		const deleted = scheduler.deleteSchedule(shopId);

		if (!deleted) {
			res.status(404).json({ error: 'Schedule not found' });
			return;
		}

		res.status(204).send();
	} catch (error) {
		console.error('Error deleting schedule:', error);
		res.status(500).json({ error: 'Failed to delete schedule' });
	}
});

/**
 * Toggle schedule enabled/disabled
 */
router.post('/:shopId/toggle', (req: Request, res: Response) => {
	try {
		const shopId = parseInt(req.params.shopId as string, 10);
		if (isNaN(shopId)) {
			res.status(400).json({ error: 'Invalid shop ID' });
			return;
		}

		// If schedule doesn't exist, create it first
		const scheduler = getScheduler();
		let schedule = scheduler.getSchedule(shopId);

		if (!schedule) {
			// Create default schedule
			schedule = scheduler.upsertSchedule(shopId, { enabled: true });
		} else {
			schedule = scheduler.toggleSchedule(shopId);
		}

		res.json(schedule);
	} catch (error) {
		console.error('Error toggling schedule:', error);
		res.status(500).json({ error: 'Failed to toggle schedule' });
	}
});

/**
 * Run scheduled scrape now
 */
router.post('/:shopId/run', async (req: Request, res: Response) => {
	try {
		const shopId = parseInt(req.params.shopId as string, 10);
		if (isNaN(shopId)) {
			res.status(400).json({ error: 'Invalid shop ID' });
			return;
		}

		const scheduler = getScheduler();
		await scheduler.runNow(shopId);

		res.json({ success: true, message: `Scheduled scrape triggered for shop ${shopId}` });
	} catch (error) {
		console.error('Error running scheduled scrape:', error);
		res.status(500).json({ error: 'Failed to run scheduled scrape' });
	}
});

/**
 * Get queue status
 */
router.get('/queue/status', (_req: Request, res: Response) => {
	try {
		const manager = getScrapingManager();
		res.json(manager.getQueueState());
	} catch (error) {
		console.error('Error getting queue status:', error);
		res.status(500).json({ error: 'Failed to get queue status' });
	}
});

/**
 * Cancel a specific job (queued or running)
 */
router.delete('/queue/:shopId', (req: Request, res: Response) => {
	try {
		const shopId = parseInt(req.params.shopId as string, 10);
		if (isNaN(shopId)) {
			res.status(400).json({ error: 'Invalid shop ID' });
			return;
		}

		const manager = getScrapingManager();
		const cancelled = manager.cancelJob(shopId);

		if (cancelled) {
			res.json({ success: true, message: 'Job cancelled' });
		} else {
			res.status(404).json({ error: 'Job not found in queue or running' });
		}
	} catch (error) {
		console.error('Error cancelling job:', error);
		res.status(500).json({ error: 'Failed to cancel job' });
	}
});

export default router;

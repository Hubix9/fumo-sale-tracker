import { Router, Request, Response } from 'express';
import { getAlertManager } from '../alerts/manager';

const router = Router();

// --- Settings Routes ---

/**
 * Get alert settings
 */
router.get('/settings', (_req: Request, res: Response) => {
	try {
		const manager = getAlertManager();
		res.json(manager.getSettings(false)); // Don't expose password
	} catch (error) {
		console.error('Error getting alert settings:', error);
		res.status(500).json({ error: 'Failed to get alert settings' });
	}
});

/**
 * Update alert settings
 */
router.put('/settings', (req: Request, res: Response) => {
	try {
		const manager = getAlertManager();
		manager.saveSettings(req.body);
		res.json(manager.getSettings(false));
	} catch (error) {
		console.error('Error saving alert settings:', error);
		res.status(500).json({ error: 'Failed to save alert settings' });
	}
});

// --- Alert Rules Routes ---

/**
 * Get all alerts
 */
router.get('/', (_req: Request, res: Response) => {
	try {
		const manager = getAlertManager();
		res.json(manager.getAlerts());
	} catch (error) {
		console.error('Error getting alerts:', error);
		res.status(500).json({ error: 'Failed to get alerts' });
	}
});

/**
 * Create new alert
 */
router.post('/', (req: Request, res: Response) => {
	try {
		const { keyword, type, threshold } = req.body;
		if (!keyword || !type) {
			res.status(400).json({ error: 'Keyword and type are required' });
			return;
		}

		const manager = getAlertManager();
		manager.createAlert({ keyword, type, threshold }); // enabled defaults to 1 in DB
		res.status(201).json({ success: true });
	} catch (error) {
		console.error('Error creating alert:', error);
		res.status(500).json({ error: 'Failed to create alert' });
	}
});

/**
 * Delete alert
 */
router.delete('/:id', (req: Request, res: Response) => {
	try {
		const id = parseInt(req.params.id as string, 10);
		if (isNaN(id)) {
			res.status(400).json({ error: 'Invalid ID' });
			return;
		}

		const manager = getAlertManager();
		manager.deleteAlert(id);
		res.json({ success: true });
	} catch (error) {
		console.error('Error deleting alert:', error);
		res.status(500).json({ error: 'Failed to delete alert' });
	}
});

/**
 * Toggle alert
 */
router.post('/:id/toggle', (req: Request, res: Response) => {
	try {
		const id = parseInt(req.params.id as string, 10);
		if (isNaN(id)) {
			res.status(400).json({ error: 'Invalid ID' });
			return;
		}

		const manager = getAlertManager();
		const newState = manager.toggleAlert(id);
		res.json({ enabled: newState });
	} catch (error) {
		console.error('Error toggling alert:', error);
		res.status(500).json({ error: 'Failed to toggle alert' });
	}
});

export default router;

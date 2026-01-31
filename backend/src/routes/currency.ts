import { Router, Request, Response } from 'express';
import { getCurrencyManager } from '../currency/manager';

const router = Router();

// Get all rates
router.get('/rates', (_req: Request, res: Response) => {
	const manager = getCurrencyManager();
	res.json({
		base: 'usd',
		updated_at: new Date(manager.getLastUpdated()).toISOString(),
		rates: manager.getAllRates()
	});
});

// Convert amount
router.get('/convert', (req: Request, res: Response) => {
	const amount = parseFloat(req.query.amount as string);
	const from = req.query.from as string;
	const to = req.query.to as string;

	if (isNaN(amount) || !from || !to) {
		res.status(400).json({ error: 'Missing required parameters: amount, from, to' });
		return;
	}

	const manager = getCurrencyManager();
	const result = manager.convert(amount, from, to);

	if (result === null) {
		res.status(400).json({ error: 'Conversion failed: Invalid currency code or missing rate' });
		return;
	}

	res.json({
		from,
		to,
		original_amount: amount,
		converted_amount: result,
		rate: result / amount
	});
});

export default router;

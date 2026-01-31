import express from 'express';
import cors from 'cors';
import { initializeDatabase } from './database';
import productsRouter from './routes/products';
import shopsRouter from './routes/shops';
import scrapingRouter from './routes/scraping';
import schedulerRouter from './routes/scheduler';
import favoritesRouter from './routes/favorites';
import alertRouter from './routes/alerts';
import { getScrapingManager } from './scraping/manager';
import { GoodSmileScraper } from './scraping/shops/goodsmile';
import { FumoxFumoScraper } from './scraping/shops/fumoxfumo';
import { AmiAmiScraper } from './scraping/shops/amiami';
import { MecchaJapanScraper } from './scraping/shops/mecchajapan';
import { getAiManager } from './ai';
import { getScheduler } from './scheduler';
import { getCurrencyManager } from './currency/manager';
import currencyRouter from './routes/currency';
import utilitiesRouter from './routes/utilities';

const app = express();
const PORT = process.env.PORT || 3001;

// Middleware
app.use(cors());
app.use(express.json());

// Initialize database
initializeDatabase();

// Initialize AI manager (non-blocking - will retry on first use if fails)
const aiManager = getAiManager();
aiManager.initialize().catch(error => {
	console.warn('⚠️ AI Manager initialization failed (will retry on first use):', error.message);
});

// Initialize scraping manager and register scrapers
// Shops are automatically created in the database when scrapers are registered
const scrapingManager = getScrapingManager();
scrapingManager.register(new GoodSmileScraper({ maxLoadMoreClicks: 3 }));
scrapingManager.register(new FumoxFumoScraper({
	firefoxDriverPath: 'your_path_to_geckodriver'
}));
scrapingManager.register(new AmiAmiScraper({ maxPages: 5 }));
scrapingManager.register(new MecchaJapanScraper({ maxPages: 3 }));

// Initialize scheduler (starts scheduled jobs)
const scheduler = getScheduler();
scheduler.initialize().catch(error => {
	console.warn('⚠️ Scheduler initialization failed:', error.message);
});

// Initialize Currency Manager
const currencyManager = getCurrencyManager();
currencyManager.initialize().catch(error => {
	console.warn('⚠️ Currency Manager initialization failed:', error.message);
});

// Routes
app.use('/api/products', productsRouter);
app.use('/api/shops', shopsRouter);
app.use('/api/scrape', scrapingRouter);
app.use('/api/scheduler', schedulerRouter);
app.use('/api/favorites', favoritesRouter);
app.use('/api/alerts', alertRouter);
app.use('/api/currency', currencyRouter);
app.use('/api/utilities', utilitiesRouter);

// Health check
app.get('/api/health', (_req, res) => {
	const aiStatus = aiManager.isInitialized() ? 'connected' : 'disconnected';
	const schedulerStatus = scheduler.getStatus();
	res.json({
		status: 'ok',
		timestamp: new Date().toISOString(),
		ai: aiStatus,
		scheduler: {
			activeJobs: schedulerStatus.activeJobs
		}
	});
});

app.listen(PORT, () => {
	console.log(`🚀 Server running on http://localhost:${PORT}`);
});

process.on('exit', (code) => {
	console.log(`Process exiting with code: ${code}`);
});

process.on('uncaughtException', (err) => {
	console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
	console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});


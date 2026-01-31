import { db } from '../database';
import { getScrapingManager } from '../scraping/manager';
import type { ScheduleConfig, ScheduleRow } from './types';
import cron, { ScheduledTask } from 'node-cron';

interface ScheduleJob {
	shopId: number;
	timer: NodeJS.Timeout | null;
	cronTask: ScheduledTask | null;
	enabled: boolean;
}

/**
 * Scheduler service for automated scraping operations.
 * Supports interval-based and cron-based scheduling.
 */
export class Scheduler {
	private jobs: Map<number, ScheduleJob> = new Map();
	private initialized: boolean = false;

	/**
	 * Initialize the scheduler and start all enabled schedules.
	 */
	async initialize(): Promise<void> {
		if (this.initialized) return;

		console.log('⏰ Initializing scheduler...');

		// Load all enabled schedules from database
		const schedules = this.getAllSchedules().filter(s => s.enabled);

		for (const schedule of schedules) {
			this.startSchedule(schedule);
		}

		this.initialized = true;
		console.log(`⏰ Scheduler initialized with ${schedules.length} active schedule(s)`);
	}

	/**
	 * Get all schedules with shop info.
	 */
	getAllSchedules(): ScheduleConfig[] {
		const schedules = db.prepare(`
			SELECT s.*, sh.name as shop_name, sh.url as shop_url
			FROM schedules s
			JOIN shops sh ON s.shop_id = sh.id
			ORDER BY sh.name ASC
		`).all() as ScheduleRow[];

		return schedules.map(s => ({
			...s,
			enabled: s.enabled === 1,
		}));
	}

	/**
	 * Get schedule for a specific shop.
	 */
	getSchedule(shopId: number): ScheduleConfig | null {
		const schedule = db.prepare(`
			SELECT s.*, sh.name as shop_name, sh.url as shop_url
			FROM schedules s
			JOIN shops sh ON s.shop_id = sh.id
			WHERE s.shop_id = ?
		`).get(shopId) as ScheduleRow | undefined;

		if (!schedule) return null;

		return {
			...schedule,
			enabled: schedule.enabled === 1,
		};
	}

	/**
	 * Create or update a schedule for a shop.
	 */
	upsertSchedule(shopId: number, config: Partial<ScheduleConfig>): ScheduleConfig {
		const existing = this.getSchedule(shopId);

		if (existing) {
			// Update existing
			db.prepare(`
				UPDATE schedules SET
					enabled = COALESCE(?, enabled),
					schedule_type = COALESCE(?, schedule_type),
					interval_minutes = COALESCE(?, interval_minutes),
					cron_expression = COALESCE(?, cron_expression)
				WHERE shop_id = ?
			`).run(
				config.enabled !== undefined ? (config.enabled ? 1 : 0) : null,
				config.schedule_type || null,
				config.interval_minutes || null,
				config.cron_expression || null,
				shopId
			);
		} else {
			// Create new
			db.prepare(`
				INSERT INTO schedules (shop_id, enabled, schedule_type, interval_minutes, cron_expression)
				VALUES (?, ?, ?, ?, ?)
			`).run(
				shopId,
				config.enabled ? 1 : 0,
				config.schedule_type || 'interval',
				config.interval_minutes || 60,
				config.cron_expression || null
			);
		}

		const updated = this.getSchedule(shopId)!;

		// Restart the schedule if it's running
		this.stopSchedule(shopId);
		if (updated.enabled) {
			this.startSchedule(updated);
		}

		return updated;
	}

	/**
	 * Delete a schedule for a shop.
	 */
	deleteSchedule(shopId: number): boolean {
		this.stopSchedule(shopId);
		const result = db.prepare('DELETE FROM schedules WHERE shop_id = ?').run(shopId);
		return result.changes > 0;
	}

	/**
	 * Toggle a schedule on/off.
	 */
	toggleSchedule(shopId: number): ScheduleConfig | null {
		const schedule = this.getSchedule(shopId);
		if (!schedule) return null;

		return this.upsertSchedule(shopId, { enabled: !schedule.enabled });
	}

	/**
	 * Start a schedule job.
	 */
	private startSchedule(schedule: ScheduleConfig): void {
		if (!schedule.enabled) return;

		// Stop any existing job
		this.stopSchedule(schedule.shop_id);

		let timer: NodeJS.Timeout | null = null;
		let cronTask: ScheduledTask | null = null;

		if (schedule.schedule_type === 'cron' && schedule.cron_expression) {
			if (!cron.validate(schedule.cron_expression)) {
				console.error(`⏰ Invalid cron expression for shop ${schedule.shop_id}: ${schedule.cron_expression}`);
				return;
			}

			console.log(`⏰ Starting CRON schedule for shop ${schedule.shop_id} (${schedule.shop_name}): ${schedule.cron_expression}`);

			cronTask = cron.schedule(schedule.cron_expression, async () => {
				await this.runScheduledScrape(schedule.shop_id);
			});

			// No strictly deterministic next run time for display in DB easily without extra libs, 
			// but we can just update it after run.
		} else {
			// Default to interval
			const intervalMs = schedule.interval_minutes * 60 * 1000;
			console.log(`⏰ Starting INTERVAL schedule for shop ${schedule.shop_id} (${schedule.shop_name}): every ${schedule.interval_minutes} minutes`);

			// Calculate next run time
			const nextRun = new Date(Date.now() + intervalMs);
			db.prepare('UPDATE schedules SET next_run = ? WHERE shop_id = ?')
				.run(nextRun.toISOString(), schedule.shop_id);

			timer = setInterval(async () => {
				await this.runScheduledScrape(schedule.shop_id);
			}, intervalMs);
		}

		this.jobs.set(schedule.shop_id, {
			shopId: schedule.shop_id,
			timer,
			cronTask,
			enabled: true,
		});
	}

	/**
	 * Stop a schedule job.
	 */
	private stopSchedule(shopId: number): void {
		const job = this.jobs.get(shopId);
		if (job) {
			if (job.timer) clearInterval(job.timer);
			if (job.cronTask) job.cronTask.stop();
			this.jobs.delete(shopId);
			console.log(`⏰ Stopped schedule for shop ${shopId}`);
		}
	}

	/**
	 * Run a scheduled scrape.
	 */
	private async runScheduledScrape(shopId: number): Promise<void> {
		console.log(`⏰ Running scheduled scrape for shop ${shopId}...`);

		const now = new Date();

		try {
			const manager = getScrapingManager();

			// We use enqueue now to respect the sequential queue
			const report = await manager.enqueue(shopId);

			// Update last run time and calculate next run
			const schedule = this.getSchedule(shopId);
			let nextRun: Date | null = null;

			if (schedule) {
				if (schedule.schedule_type === 'interval') {
					nextRun = new Date(Date.now() + schedule.interval_minutes * 60 * 1000);
				}
				// For cron, it's harder to predict next run without parsing, 
				// we could use cron-parser if needed but keeping it simple for now. 
				// It will just be null until I add cron-parser or similar.
			}

			const result = db.prepare('UPDATE schedules SET last_run = ?, next_run = ? WHERE shop_id = ?')
				.run(now.toISOString(), nextRun?.toISOString() || null, shopId);

			if (result.changes === 0) {
				// Schedule doesn't exist, create it (default to disabled)
				db.prepare(`
					INSERT INTO schedules (shop_id, enabled, schedule_type, interval_minutes, last_run)
					VALUES (?, 0, 'interval', 60, ?)
				`).run(shopId, now.toISOString());
			}

			console.log(`⏰ Scheduled scrape complete for shop ${shopId}: ${report.newItems.length} new, ${report.updatedListings} updated`);
		} catch (error) {
			console.error(`⏰ Scheduled scrape failed for shop ${shopId}:`, error);
		}
	}

	/**
	 * Manually trigger a scheduled scrape now.
	 */
	async runNow(shopId: number): Promise<void> {
		await this.runScheduledScrape(shopId);
	}

	/**
	 * Stop all schedules.
	 */
	stopAll(): void {
		for (const [shopId] of this.jobs) {
			this.stopSchedule(shopId);
		}
		console.log('⏰ All schedules stopped');
	}

	/**
	 * Get scheduler status.
	 */
	getStatus(): { activeJobs: number; jobs: Array<{ shopId: number; enabled: boolean }> } {
		return {
			activeJobs: this.jobs.size,
			jobs: Array.from(this.jobs.values()).map(j => ({
				shopId: j.shopId,
				enabled: j.enabled,
			})),
		};
	}
}

// Singleton instance
let schedulerInstance: Scheduler | null = null;

export function getScheduler(): Scheduler {
	if (!schedulerInstance) {
		schedulerInstance = new Scheduler();
	}
	return schedulerInstance;
}

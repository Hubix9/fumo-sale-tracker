import nodemailer from 'nodemailer';
import cron, { ScheduledTask } from 'node-cron';
import { db } from '../database';
import { ChangeReport } from '../listings/types';
import { getCurrencyManager } from '../currency/manager';

interface Alert {
	id: number;
	keyword: string;
	type: 'availability' | 'price_below';
	threshold?: number;
	enabled: number;
}

interface SmtpSettings {
	host: string;
	port: number;
	user: string;
	pass: string;
	from: string;
	recipients: string[];
	target_currency?: string;
	alert_schedule_type: 'immediate' | 'interval' | 'cron';
	alert_interval_minutes: number;
	alert_cron_expression: string;
}

interface QueuedAlert {
	id: number;
	product_name: string;
	shop_name: string;
	price: number;
	currency: string;
	url: string;
	reason: string;
	created_at: string;
}

export class AlertManager {
	private transporter: nodemailer.Transporter | null = null;
	private settings: SmtpSettings | null = null;
	private intervalTimer: NodeJS.Timeout | null = null;
	private cronTask: ScheduledTask | null = null;

	constructor() {
		this.loadSettings();
	}

	private loadSettings() {
		try {
			const rows = db.prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[];
			if (rows.length === 0) return;

			const settingsMap: Record<string, string> = {};
			rows.forEach(r => settingsMap[r.key] = r.value);

			this.settings = {
				host: settingsMap['smtp_host'] || '',
				port: parseInt(settingsMap['smtp_port'] || '587'),
				user: settingsMap['smtp_user'] || '',
				pass: settingsMap['smtp_pass'] || '',
				from: settingsMap['smtp_from'] || '',
				recipients: JSON.parse(settingsMap['alert_recipients'] || '[]'),
				target_currency: settingsMap['target_currency'] || 'usd',
				alert_schedule_type: (settingsMap['alert_schedule_type'] as any) || 'immediate',
				alert_interval_minutes: parseInt(settingsMap['alert_interval_minutes'] || '60'),
				alert_cron_expression: settingsMap['alert_cron_expression'] || ''
			};

			if (this.settings.host && this.settings.user && this.settings.pass) {
				this.transporter = nodemailer.createTransport({
					host: this.settings.host,
					port: this.settings.port,
					secure: this.settings.port === 465, // true for 465, false for other ports
					auth: {
						user: this.settings.user,
						pass: this.settings.pass,
					},
				});
				console.log('📧 AlertManager: SMTP Transporter configured.');
			}

			this.restartSchedule();
		} catch (error) {
			console.error('Error loading alert settings:', error);
		}
	}

	public reloadSettings() {
		this.loadSettings();
	}

	public getSettings(includePass = false): Partial<SmtpSettings> {
		if (!this.settings) return {};
		const s = { ...this.settings };
		if (!includePass) {
			s.pass = s.pass ? '********' : '';
		}
		return s;
	}

	public saveSettings(settings: any) {
		const updates = [];
		if (settings.host !== undefined) updates.push({ key: 'smtp_host', value: settings.host });
		if (settings.port !== undefined) updates.push({ key: 'smtp_port', value: String(settings.port) });
		if (settings.user !== undefined) updates.push({ key: 'smtp_user', value: settings.user });
		// Only update password if it's not the masked version
		if (settings.pass !== undefined && settings.pass !== '********') {
			updates.push({ key: 'smtp_pass', value: settings.pass });
		}
		if (settings.from !== undefined) updates.push({ key: 'smtp_from', value: settings.from });
		if (settings.recipients !== undefined) {
			updates.push({ key: 'alert_recipients', value: JSON.stringify(settings.recipients) });
		}
		if (settings.target_currency !== undefined) updates.push({ key: 'target_currency', value: settings.target_currency });

		if (settings.alert_schedule_type !== undefined) updates.push({ key: 'alert_schedule_type', value: settings.alert_schedule_type });
		if (settings.alert_interval_minutes !== undefined) updates.push({ key: 'alert_interval_minutes', value: String(settings.alert_interval_minutes) });
		if (settings.alert_cron_expression !== undefined) updates.push({ key: 'alert_cron_expression', value: settings.alert_cron_expression });


		const insert = db.prepare('INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)');
		const transaction = db.transaction((items) => {
			for (const item of items) insert.run(item.key, item.value);
		});
		transaction(updates);
		this.reloadSettings();
	}

	// Alert CRUD
	public getAlerts(): Alert[] {
		return db.prepare('SELECT * FROM alerts ORDER BY created_at DESC').all() as Alert[];
	}

	public createAlert(alert: Omit<Alert, 'id' | 'enabled'>) {
		const stmt = db.prepare('INSERT INTO alerts (keyword, type, threshold) VALUES (?, ?, ?)');
		return stmt.run(alert.keyword.toLowerCase(), alert.type, alert.threshold || null);
	}

	public deleteAlert(id: number) {
		return db.prepare('DELETE FROM alerts WHERE id = ?').run(id);
	}

	public toggleAlert(id: number) {
		const alert = db.prepare('SELECT enabled FROM alerts WHERE id = ?').get(id) as { enabled: number } | undefined;
		if (!alert) return null;
		const newStatus = alert.enabled ? 0 : 1;
		db.prepare('UPDATE alerts SET enabled = ? WHERE id = ?').run(newStatus, id);
		return newStatus;
	}

	// Scheduling Logic
	private restartSchedule() {
		// Stop existing
		if (this.intervalTimer) clearInterval(this.intervalTimer);
		if (this.cronTask) this.cronTask.stop();
		this.intervalTimer = null;
		this.cronTask = null;

		if (!this.settings) return;

		if (this.settings.alert_schedule_type === 'interval') {
			const intervalMs = this.settings.alert_interval_minutes * 60 * 1000;
			console.log(`📧 AlertManager: Starting INTERVAL schedule (every ${this.settings.alert_interval_minutes} mins)`);
			this.intervalTimer = setInterval(() => this.processQueue(), intervalMs);
		} else if (this.settings.alert_schedule_type === 'cron' && this.settings.alert_cron_expression) {
			if (cron.validate(this.settings.alert_cron_expression)) {
				console.log(`📧 AlertManager: Starting CRON schedule (${this.settings.alert_cron_expression})`);
				this.cronTask = cron.schedule(this.settings.alert_cron_expression, () => this.processQueue());
			} else {
				console.error(`📧 Invalid cron expression: ${this.settings.alert_cron_expression}`);
			}
		} else {
			console.log('📧 AlertManager: Sending alerts IMMEDIATELY');
		}
	}

	private async processQueue() {
		if (!this.transporter || !this.settings || this.settings.recipients.length === 0) return;

		const queue = db.prepare('SELECT * FROM alert_queue ORDER BY created_at ASC').all() as QueuedAlert[];
		if (queue.length === 0) return;

		console.log(`📧 AlertManager: Processing ${queue.length} queued alerts...`);

		// Group by recipient? For now just send one big email or improved summary.
		// Let's create an aggregated email.

		const html = `
			<h2>Fumo Alert Report</h2>
			<p>Here are your new alerts:</p>
			<hr/>
			${queue.map(item => `
				<div style="margin-bottom: 20px;">
					<p><strong>${item.product_name}</strong> (${item.shop_name})</p>
					<p>Status: ${item.reason}</p>
					<p>Price: ${item.currency} ${item.price}</p>
					<a href="${item.url}" style="color: blue;">View Deal</a>
				</div>
				<hr/>
			`).join('')}
		`;

		const subject = `[Fumo Alert] ${queue.length} Update(s)`;

		for (const recipient of this.settings.recipients) {
			try {
				await this.transporter.sendMail({
					from: this.settings.from,
					to: recipient,
					subject,
					html
				});
				console.log(`📧 Buffered email sent to ${recipient}`);
			} catch (error) {
				console.error(`Error sending buffered email to ${recipient}:`, error);
			}
		}

		// Clear queue
		db.prepare('DELETE FROM alert_queue').run();
	}

	private queueAlert(item: any, reason: string) {
		db.prepare(`
			INSERT INTO alert_queue (product_name, shop_name, price, currency, url, reason)
			VALUES (?, ?, ?, ?, ?, ?)
		`).run(item.productName, item.shopName, item.price, item.currency, item.url, reason);
		console.log(`📧 Queued alert for ${item.productName}`);
	}

	// Processing logic
	public async processChanges(report: ChangeReport) {
		if (!this.transporter || !this.settings || this.settings.recipients.length === 0) {
			console.log('📧 AlertManager: Skipping checks (SMTP not configured or no recipients).');
			return;
		}

		const alerts = this.getAlerts().filter(a => a.enabled);
		if (alerts.length === 0) return;

		const currencyManager = getCurrencyManager();
		const targetCurrency = this.settings.target_currency || 'usd';

		// Helper to check and send
		const checkAndSend = async (item: { productName: string, shopName: string, price: number | null, currency: string, inStock: boolean, url: string }) => {
			const productName = item.productName.toLowerCase();

			for (const alert of alerts) {
				if (!productName.includes(alert.keyword.toLowerCase())) continue;

				let shouldAlert = false;
				let reason = '';
				let displayPrice = item.price;
				let displayCurrency = item.currency;

				if (alert.type === 'availability') {
					if (item.inStock) {
						shouldAlert = true;
						reason = 'is now in stock!';
					}
				} else if (alert.type === 'price_below' && alert.threshold && item.price !== null) {
					const convertedPrice = currencyManager.convert(item.price, item.currency, targetCurrency);

					if (convertedPrice !== null && convertedPrice <= alert.threshold && item.inStock) {
						shouldAlert = true;
						displayPrice = parseFloat(convertedPrice.toFixed(2));
						displayCurrency = targetCurrency.toUpperCase();
						reason = `price is ${displayCurrency} ${displayPrice} (below threshold ${alert.threshold})`;
					} else if (convertedPrice === null) {
						// Keep silent on convert fail for now or log
					}
				}

				if (shouldAlert) {
					const emailItem = { ...item, price: displayPrice, currency: displayCurrency };

					if (this.settings?.alert_schedule_type === 'immediate') {
						console.log(`📧 Triggering IMMEDIATE alert for ${item.productName} (${alert.keyword})`);
						await this.sendAlertEmail(emailItem, reason);
					} else {
						this.queueAlert(emailItem, reason);
					}
				}
			}
		};

		// 1. Process New Items
		for (const item of report.newItems) {
			await checkAndSend(item);
		}

		// 2. Process Price Changes
		for (const change of report.priceChanges) {
			// Fetch extra details if needed (URL)
			const listing = db.prepare('SELECT url, is_in_stock FROM product_listings WHERE id = ?').get(change.listingId) as { url: string; is_in_stock: number } | undefined;

			const item = {
				productName: change.productName,
				shopName: change.shopName,
				price: change.newPrice,
				currency: change.currency,
				inStock: listing ? !!listing.is_in_stock : true,
				url: listing?.url || '',
			};
			await checkAndSend(item);
		}

		// 3. Process Stock Changes
		for (const change of report.stockChanges) {
			if (change.nowInStock) {
				const listing = db.prepare('SELECT url, price_current, currency FROM product_listings WHERE id = ?').get(change.listingId) as { url: string; price_current: number; currency: string } | undefined;

				const item = {
					productName: change.productName,
					shopName: change.shopName,
					price: listing?.price_current || 0,
					currency: listing?.currency || '???',
					inStock: true,
					url: listing?.url || '',
				};
				await checkAndSend(item);
			}
		}
	}

	private async sendAlertEmail(item: any, reason: string) {
		if (!this.transporter || !this.settings) return;

		const subject = `[Fumo Alert] ${item.productName} ${reason}`;
		const html = `
			<h2>Fumo Alert Triggered!</h2>
			<p><strong>Product:</strong> ${item.productName}</p>
			<p><strong>Shop:</strong> ${item.shopName}</p>
			<p><strong>Price:</strong> ${item.currency} ${item.price}</p>
			<p><strong>Status:</strong> ${reason}</p>
			<br/>
			<a href="${item.url}" style="background-color: #4CAF50; color: white; padding: 10px 20px; text-decoration: none; border-radius: 5px;">View Deal</a>
		`;

		for (const recipient of this.settings.recipients) {
			try {
				await this.transporter.sendMail({
					from: this.settings.from,
					to: recipient,
					subject,
					html
				});
				console.log(`📧 Email sent to ${recipient}`);
			} catch (error) {
				console.error(`Error sending email to ${recipient}:`, error);
			}
		}
	}
}

// Singleton instance
let alertManager: AlertManager | null = null;
export function getAlertManager(): AlertManager {
	if (!alertManager) {
		alertManager = new AlertManager();
	}
	return alertManager;
}

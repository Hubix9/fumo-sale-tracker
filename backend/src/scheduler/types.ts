/**
 * Types for the scheduler service
 */

export interface ScheduleConfig {
	id: number;
	shop_id: number;
	shop_name?: string;
	shop_url?: string;
	enabled: boolean;
	schedule_type: 'interval' | 'cron';
	interval_minutes: number;
	cron_expression: string | null;
	last_run: string | null;
	next_run: string | null;
	created_at: string;
}

export interface ScheduleRow {
	id: number;
	shop_id: number;
	shop_name?: string;
	shop_url?: string;
	enabled: number; // DB stores boolean as 0/1
	schedule_type: 'interval' | 'cron';
	interval_minutes: number;
	cron_expression: string | null;
	last_run: string | null;
	next_run: string | null;
	created_at: string;
}

export interface ScheduleInput {
	enabled?: boolean;
	schedule_type?: 'interval' | 'cron';
	interval_minutes?: number;
	cron_expression?: string;
}

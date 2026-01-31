import { useState, useEffect } from "react";
import { Link } from "react-router-dom";

interface ScheduleConfig {
	id: number | null;
	shop_id: number;
	shop_name: string;
	shop_url: string;
	enabled: boolean;
	schedule_type: 'interval' | 'cron';
	interval_minutes: number;
	cron_expression: string | null;
	last_run: string | null;
	next_run: string | null;
}

export function Scheduler() {
	const [schedules, setSchedules] = useState<ScheduleConfig[]>([]);
	const [loading, setLoading] = useState(true);
	const [editingId, setEditingId] = useState<number | null>(null);
	const [editForm, setEditForm] = useState<{
		schedule_type: 'interval' | 'cron';
		interval_minutes: number;
		cron_expression: string;
		enabled: boolean;
	}>({ schedule_type: 'interval', interval_minutes: 60, cron_expression: '0 * * * *', enabled: true });

	const [schedulerStatus, setSchedulerStatus] = useState<{ activeJobs: number } | null>(null);
	const [queueStatus, setQueueStatus] = useState<{ running: number | null; queued: number[] } | null>(null);

	const fetchSchedules = async () => {
		try {
			const res = await fetch('/api/scheduler');
			if (res.ok) {
				const data = await res.json();
				setSchedules(data);
			}

			// Also fetch status
			const statusRes = await fetch('/api/scheduler/status');
			if (statusRes.ok) {
				const status = await statusRes.json();
				setSchedulerStatus(status);
			}

			// Fetch queue status
			const queueRes = await fetch('/api/scheduler/queue/status');
			if (queueRes.ok) {
				const queue = await queueRes.json();
				setQueueStatus(queue);
			}
		} catch (error) {
			console.error("Error fetching schedules:", error);
		} finally {
			setLoading(false);
		}
	};

	useEffect(() => {
		fetchSchedules();
		const interval = setInterval(fetchSchedules, 2000); // Poll status more frequently for responsiveness
		return () => clearInterval(interval);
	}, []);

	const handleToggle = async (shopId: number) => {
		try {
			const res = await fetch(`/api/scheduler/${shopId}/toggle`, {
				method: 'POST'
			});
			if (res.ok) {
				fetchSchedules();
			}
		} catch (error) {
			console.error("Error toggling schedule:", error);
		}
	};

	const handleRunNow = async (shopId: number) => {
		try {
			const res = await fetch(`/api/scheduler/${shopId}/run`, {
				method: 'POST'
			});
			if (res.ok) {
				fetchSchedules(); // Update immediately to see queue state
			}
		} catch (error) {
			console.error("Error running scrape:", error);
		}
	};

	const handleCancel = async (shopId: number) => {
		try {
			const res = await fetch(`/api/scheduler/queue/${shopId}`, {
				method: 'DELETE'
			});
			if (res.ok) {
				fetchSchedules();
			}
		} catch (error) {
			console.error("Error cancelling scrape:", error);
		}
	};

	const handleEdit = (schedule: ScheduleConfig) => {
		setEditingId(schedule.shop_id);
		setEditForm({
			schedule_type: schedule.schedule_type || 'interval',
			interval_minutes: schedule.interval_minutes || 60,
			cron_expression: schedule.cron_expression || '0 * * * *',
			enabled: schedule.enabled
		});
	};

	const handleSave = async (shopId: number) => {
		try {
			const res = await fetch(`/api/scheduler/${shopId}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					schedule_type: editForm.schedule_type,
					interval_minutes: editForm.interval_minutes,
					cron_expression: editForm.cron_expression,
					enabled: editForm.enabled
				})
			});
			if (res.ok) {
				setEditingId(null);
				fetchSchedules();
			}
		} catch (error) {
			console.error("Error updating schedule:", error);
		}
	};

	const setPreset = (cron: string) => {
		setEditForm({ ...editForm, cron_expression: cron });
	};

	const getJobState = (shopId: number) => {
		if (queueStatus?.running === shopId) return 'running';
		if (queueStatus?.queued?.includes(shopId)) return 'queued';
		return 'idle';
	};

	if (loading) {
		return <div className="text-center p-8">Loading schedules...</div>;
	}

	return (
		<div className="container mx-auto p-6">
			<div className="flex justify-between items-center mb-6">
				<h1 className="text-3xl font-bold bg-gradient-to-r from-blue-500 to-indigo-600 bg-clip-text text-transparent">
					Scheduler
				</h1>
				<Link to="/" className="btn btn-ghost">Back to Home</Link>
			</div>

			<div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-6">
				<div className="stats shadow w-full">
					<div className="stat">
						<div className="stat-title">Active Schedules</div>
						<div className="stat-value text-primary">{schedulerStatus?.activeJobs ?? 0}</div>
						<div className="stat-desc">Shops being monitored automatically</div>
					</div>
				</div>

				{/* Queue Status Panel */}
				<div className="card bg-base-100 shadow-xl">
					<div className="card-body p-4">
						<h3 className="card-title text-sm">Scraping Queue</h3>
						{queueStatus && (queueStatus.queued.length > 0 || queueStatus.running !== null) ? (
							<ul className="steps steps-vertical lg:steps-horizontal text-xs">
								{queueStatus.running !== null && (
									<li className="step step-primary" data-content="▶">
										Running: {schedules.find(s => s.shop_id === queueStatus.running)?.shop_name || queueStatus.running}
									</li>
								)}
								{queueStatus.queued.map(id => (
									<li key={id} className="step" data-content="⏳">
										{schedules.find(s => s.shop_id === id)?.shop_name || id}
									</li>
								))}
							</ul>
						) : (
							<div className="text-base-content/50 text-sm">No active jobs</div>
						)}
					</div>
				</div>
			</div>

			<div className="card bg-base-100 shadow-xl overflow-hidden">
				<div className="overflow-x-auto">
					<table className="table w-full">
						<thead>
							<tr>
								<th>Shop</th>
								<th>Status</th>
								<th>Schedule</th>
								<th>Last Run</th>
								<th>Next Run</th>
								<th>Actions</th>
							</tr>
						</thead>
						<tbody>
							{schedules.map((schedule) => {
								const jobState = getJobState(schedule.shop_id);
								return (
									<tr key={schedule.shop_id} className={`hover ${jobState === 'running' ? 'bg-primary/5' : ''}`}>
										<td className="w-1/4">
											<div className="flex items-center space-x-3">
												{jobState === 'running' && (
													<span className="loading loading-spinner loading-xs text-primary"></span>
												)}
												<div>
													<div className="font-bold">{schedule.shop_name}</div>
													<div className="text-sm opacity-50 truncate max-w-xs">{schedule.shop_url}</div>
												</div>
											</div>
										</td>
										<td>
											<div className="flex flex-col gap-1">
												{schedule.enabled ? (
													<div className="badge badge-success gap-2">Active</div>
												) : (
													<div className="badge badge-error gap-2">Disabled</div>
												)}
												{jobState === 'queued' && <div className="badge badge-warning badge-outline text-xs">Queued</div>}
												{jobState === 'running' && <div className="badge badge-primary badge-outline text-xs animate-pulse">Running</div>}
											</div>
										</td>
										<td className="w-1/3">
											{editingId === schedule.shop_id ? (
												<div className="flex flex-col gap-2 p-2 bg-base-200 rounded-lg">
													<div className="tabs tabs-boxed tabs-xs">
														<a
															className={`tab ${editForm.schedule_type === 'interval' ? 'tab-active' : ''}`}
															onClick={() => setEditForm({ ...editForm, schedule_type: 'interval' })}
														>
															Interval
														</a>
														<a
															className={`tab ${editForm.schedule_type === 'cron' ? 'tab-active' : ''}`}
															onClick={() => setEditForm({ ...editForm, schedule_type: 'cron' })}
														>
															Advanced
														</a>
													</div>

													{editForm.schedule_type === 'interval' ? (
														<div className="flex items-center gap-2">
															<span>Every</span>
															<input
																type="number"
																className="input input-bordered input-sm w-20"
																value={editForm.interval_minutes}
																onChange={(e) => setEditForm({ ...editForm, interval_minutes: parseInt(e.target.value) || 60 })}
															/>
															<span>minutes</span>
														</div>
													) : (
														<div className="space-y-2">
															<input
																type="text"
																className="input input-bordered input-sm w-full font-mono text-xs"
																value={editForm.cron_expression}
																onChange={(e) => setEditForm({ ...editForm, cron_expression: e.target.value })}
																placeholder="* * * * *"
															/>
															<div className="flex flex-wrap gap-1">
																<button className="btn btn-xs btn-ghost" onClick={() => setPreset('0 * * * *')}>Hourly</button>
																<button className="btn btn-xs btn-ghost" onClick={() => setPreset('0 0 * * *')}>Daily</button>
																<button className="btn btn-xs btn-ghost" onClick={() => setPreset('0 9 * * 1')}>Mon 9am</button>
															</div>
														</div>
													)}
												</div>
											) : (
												<div>
													{schedule.schedule_type === 'cron' ? (
														<div className="flex flex-col">
															<span className="badge badge-primary badge-outline mb-1">Advanced</span>
															<span className="font-mono text-xs bg-base-300 px-2 py-1 rounded">{schedule.cron_expression}</span>
														</div>
													) : (
														<span className="font-mono text-sm">Every {schedule.interval_minutes} min</span>
													)}
												</div>
											)}
										</td>
										<td>
											{schedule.last_run ? (
												<div className="flex flex-col text-xs">
													<span>{new Date(schedule.last_run).toLocaleDateString()}</span>
													<span className="opacity-70">{new Date(schedule.last_run).toLocaleTimeString()}</span>
												</div>
											) : (
												<span className="opacity-50 text-xs">Never</span>
											)}
										</td>
										<td>
											{schedule.next_run && schedule.enabled ? (
												<div className="flex flex-col text-xs text-primary font-medium">
													<span>{new Date(schedule.next_run).toLocaleDateString()}</span>
													<span className="opacity-70">{new Date(schedule.next_run).toLocaleTimeString()}</span>
												</div>
											) : (
												<span className="opacity-50 text-xs">-</span>
											)}
										</td>
										<td>
											<div className="flex items-center gap-2">
												{editingId === schedule.shop_id ? (
													<>
														<button
															className="btn btn-success btn-xs"
															onClick={() => handleSave(schedule.shop_id)}
														>
															Save
														</button>
														<button
															className="btn btn-ghost btn-xs"
															onClick={() => setEditingId(null)}
														>
															Cancel
														</button>
													</>
												) : (
													<>
														{jobState === 'idle' ? (
															<>
																<input
																	type="checkbox"
																	className="toggle toggle-primary toggle-sm"
																	checked={schedule.enabled}
																	onChange={() => handleToggle(schedule.shop_id)}
																/>
																<button
																	className="btn btn-ghost btn-xs"
																	onClick={() => handleEdit(schedule)}
																>
																	Edit
																</button>
																<button
																	className="btn btn-primary btn-outline btn-xs"
																	onClick={() => handleRunNow(schedule.shop_id)}
																	title="Run scrape immediately"
																>
																	Run Now
																</button>
															</>
														) : (
															<button
																className="btn btn-error btn-outline btn-xs"
																onClick={() => handleCancel(schedule.shop_id)}
																title={jobState === 'running' ? "Stop running scrape" : "Remove from queue"}
															>
																{jobState === 'running' ? 'Stop' : 'Remove'}
															</button>
														)}
													</>
												)}
											</div>
										</td>
									</tr>
								);
							})}
						</tbody>
					</table>
				</div>
			</div>
		</div>
	);
}

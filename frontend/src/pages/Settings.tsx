
import { useState, useEffect } from 'react';
import { useCurrency } from '../context/CurrencyContext';

interface SmtpSettings {
	host: string;
	port: number;
	user: string;
	pass: string;
	from: string;
	recipients: string[];
	alert_schedule_type?: 'immediate' | 'interval' | 'cron';
	alert_interval_minutes?: number;
	alert_cron_expression?: string;
}

interface Alert {
	id: number;
	keyword: string;
	type: 'availability' | 'price_below';
	threshold?: number;
	enabled: number;
}

function Settings() {
	const { targetCurrency, setTargetCurrency, currencies, isLoading: currencyLoading } = useCurrency();
	const [activeTab, setActiveTab] = useState<'app' | 'alerts'>('app');

	// Alerts State
	const [smtp, setSmtp] = useState<Partial<SmtpSettings>>({
		port: 587,
		recipients: []
	});
	const [newRecipient, setNewRecipient] = useState('');
	const [alerts, setAlerts] = useState<Alert[]>([]);
	const [newAlert, setNewAlert] = useState<{ keyword: string; type: 'availability' | 'price_below'; threshold: string }>({
		keyword: '',
		type: 'availability',
		threshold: ''
	});
	const [loading, setLoading] = useState(true);
	const [saving, setSaving] = useState(false);
	const [showUtilitiesTab, setShowUtilitiesTab] = useState(() => {
		return localStorage.getItem('showUtilitiesTab') === 'true';
	});

	const handleUtilitiesToggle = (checked: boolean) => {
		setShowUtilitiesTab(checked);
		localStorage.setItem('showUtilitiesTab', String(checked));
		// Dispatch custom event for Layout to pick up immediately
		window.dispatchEvent(new Event('utilitiesTabChanged'));
	};

	useEffect(() => {
		fetchSettings();
		fetchAlerts();
	}, []);

	const fetchSettings = async () => {
		try {
			const res = await fetch('/api/alerts/settings');
			if (res.ok) {
				const data = await res.json();
				setSmtp(data);
			}
		} catch (error) {
			console.error("Error fetching settings:", error);
		}
	};

	const fetchAlerts = async () => {
		try {
			const res = await fetch('/api/alerts');
			if (res.ok) {
				const data = await res.json();
				setAlerts(data);
			}
		} catch (error) {
			console.error("Error fetching alerts:", error);
		} finally {
			setLoading(false);
		}
	};

	const handleSaveSmtp = async () => {
		setSaving(true);
		try {
			const res = await fetch('/api/alerts/settings', {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(smtp)
			});
			if (res.ok) {
				const data = await res.json();
				setSmtp(data);
				// alert("Settings saved!");
			}
		} catch (error) {
			console.error("Error saving settings:", error);
		} finally {
			setSaving(false);
		}
	};

	const handleAddRecipient = () => {
		if (!newRecipient || !newRecipient.includes('@')) return;
		const updatedRecipients = [...(smtp.recipients || []), newRecipient];
		setSmtp({ ...smtp, recipients: updatedRecipients });
		setNewRecipient('');
	};

	const handleRemoveRecipient = (email: string) => {
		const updatedRecipients = (smtp.recipients || []).filter(r => r !== email);
		setSmtp({ ...smtp, recipients: updatedRecipients });
	};

	const handleCreateAlert = async () => {
		if (!newAlert.keyword) return;
		try {
			const payload = {
				...newAlert,
				threshold: newAlert.type === 'price_below' ? parseFloat(newAlert.threshold) : undefined
			};
			const res = await fetch('/api/alerts', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(payload)
			});
			if (res.ok) {
				fetchAlerts();
				setNewAlert({ keyword: '', type: 'availability', threshold: '' });
			}
		} catch (error) {
			console.error("Error creating alert:", error);
		}
	};

	const handleDeleteAlert = async (id: number) => {
		try {
			await fetch(`/api/alerts/${id}`, { method: 'DELETE' });
			fetchAlerts();
		} catch (error) {
			console.error("Error deleting alert:", error);
		}
	};

	const handleToggleAlert = async (id: number) => {
		try {
			await fetch(`/api/alerts/${id}/toggle`, { method: 'POST' });
			fetchAlerts();
		} catch (error) {
			console.error("Error toggling alert:", error);
		}
	};

	if (currencyLoading || loading) {
		return (
			<div className="flex justify-center items-center min-h-[200px]">
				<span className="loading loading-spinner loading-lg"></span>
			</div>
		);
	}

	return (
		<div className="max-w-4xl mx-auto space-y-6">
			<div className="flex justify-between items-center">
				<h1 className="text-3xl font-bold">⚙️ Settings</h1>
			</div>

			<div className="tabs tabs-boxed">
				<a className={`tab ${activeTab === 'app' ? 'tab-active' : ''}`} onClick={() => setActiveTab('app')}>General</a>
				<a className={`tab ${activeTab === 'alerts' ? 'tab-active' : ''}`} onClick={() => setActiveTab('alerts')}>Alerts & Notifications</a>
			</div>

			{activeTab === 'app' && (
				<div className="card bg-base-100 shadow-xl">
					<div className="card-body">
						<h2 className="card-title">Preferences</h2>
						<div className="form-control">
							<label className="label cursor-pointer justify-start gap-4">
								<input
									type="checkbox"
									className="toggle toggle-warning"
									checked={showUtilitiesTab}
									onChange={(e) => handleUtilitiesToggle(e.target.checked)}
								/>
								<div>
									<span className="label-text">Show Utilities Tab</span>
									<p className="text-xs opacity-60">Enables a developer tools tab in the navigation bar</p>
								</div>
							</label>
						</div>
						<div className="divider"></div>
						<div className="form-control w-full max-w-sm">
							<label className="label">
								<span className="label-text">Display Currency</span>
							</label>
							<select
								className="select select-bordered w-full"
								value={targetCurrency}
								onChange={(e) => {
									const newCurrency = e.target.value;
									setTargetCurrency(newCurrency);
									// Sync with backed settings for alerts
									fetch('/api/alerts/settings', {
										method: 'PUT',
										headers: { 'Content-Type': 'application/json' },
										body: JSON.stringify({ target_currency: newCurrency })
									}).catch(err => console.error('Failed to sync currency to backend:', err));
								}}
							>
								<option value="usd">USD - US Dollar</option>
								<option value="eur">EUR - Euro</option>
								<option value="jpy">JPY - Japanese Yen</option>
								<option value="gbp">GBP - British Pound</option>
								<option disabled>──────────</option>
								{currencies.map(code => (
									<option key={code} value={code}>
										{code.toUpperCase()}
									</option>
								))}
							</select>
							<label className="label">
								<span className="label-text-alt text-base-content/60">
									All prices across the app will be converted to this currency.
								</span>
							</label>
						</div>
					</div>
				</div>
			)}

			{activeTab === 'alerts' && (
				<div className="space-y-6">
					{/* SMTP Configuration */}
					<div className="card bg-base-100 shadow-xl">
						<div className="card-body">
							<h2 className="card-title mb-4">Email Configuration (SMTP)</h2>
							<div className="grid grid-cols-1 md:grid-cols-2 gap-4">
								<div className="form-control">
									<label className="label"><span className="label-text">SMTP Host</span></label>
									<input type="text" className="input input-bordered w-full" placeholder="smtp.gmail.com"
										value={smtp.host || ''} onChange={e => setSmtp({ ...smtp, host: e.target.value })} />
								</div>
								<div className="form-control">
									<label className="label"><span className="label-text">Port</span></label>
									<input type="number" className="input input-bordered w-full" placeholder="587"
										value={smtp.port || ''} onChange={e => setSmtp({ ...smtp, port: parseInt(e.target.value) })} />
								</div>
								<div className="form-control">
									<label className="label"><span className="label-text">Username</span></label>
									<input type="text" className="input input-bordered w-full" placeholder="user@example.com"
										value={smtp.user || ''} onChange={e => setSmtp({ ...smtp, user: e.target.value })} />
								</div>
								<div className="form-control">
									<label className="label"><span className="label-text">Password</span></label>
									<input type="password" className="input input-bordered w-full" placeholder={smtp.pass ? "********" : "Enter password"}
										onChange={e => setSmtp({ ...smtp, pass: e.target.value })} />
								</div>
								<div className="form-control md:col-span-2">
									<label className="label"><span className="label-text">From Address</span></label>
									<input type="text" className="input input-bordered w-full" placeholder="Alerts <alerts@example.com>"
										value={smtp.from || ''} onChange={e => setSmtp({ ...smtp, from: e.target.value })} />
								</div>
							</div>

							<div className="divider">Recipients</div>

							<div className="flex gap-2">
								<input type="email" className="input input-bordered w-full flex-1" placeholder="Add recipient email"
									value={newRecipient} onChange={e => setNewRecipient(e.target.value)}
									onKeyDown={e => e.key === 'Enter' && handleAddRecipient()} />
								<button className="btn btn-primary" onClick={handleAddRecipient}>Add</button>
							</div>

							<div className="flex flex-wrap gap-2 mt-4">
								{smtp.recipients?.map(email => (
									<div key={email} className="badge badge-lg gap-2 pr-1 h-auto py-1">
										{email}
										<button className="btn btn-ghost btn-xs btn-circle text-error" onClick={() => handleRemoveRecipient(email)}>✕</button>
									</div>
								))}
								{(!smtp.recipients || smtp.recipients.length === 0) && (
									<span className="text-sm opacity-50 italic">No recipients configured</span>
								)}
							</div>

							<div className="divider">Delivery Schedule</div>

							<div className="form-control">
								<label className="label cursor-pointer justify-start gap-4">
									<input type="radio" name="schedule_type" className="radio radio-primary"
										checked={!smtp.alert_schedule_type || smtp.alert_schedule_type === 'immediate'}
										onChange={() => setSmtp({ ...smtp, alert_schedule_type: 'immediate' })} />
									<span className="label-text">Send Immediately</span>
								</label>
							</div>

							<div className="form-control">
								<label className="label cursor-pointer justify-start gap-4">
									<input type="radio" name="schedule_type" className="radio radio-primary"
										checked={smtp.alert_schedule_type === 'interval'}
										onChange={() => setSmtp({ ...smtp, alert_schedule_type: 'interval' })} />
									<span className="label-text">Interval (Batch)</span>
								</label>
							</div>

							{smtp.alert_schedule_type === 'interval' && (
								<div className="pl-8 mt-2">
									<div className="flex items-center gap-2">
										<span>Send gathered alerts every</span>
										<input type="number" className="input input-bordered input-sm w-24"
											value={smtp.alert_interval_minutes || 60}
											onChange={e => setSmtp({ ...smtp, alert_interval_minutes: parseInt(e.target.value) || 60 })} />
										<span>minutes</span>
									</div>
								</div>
							)}

							<div className="form-control">
								<label className="label cursor-pointer justify-start gap-4">
									<input type="radio" name="schedule_type" className="radio radio-primary"
										checked={smtp.alert_schedule_type === 'cron'}
										onChange={() => setSmtp({ ...smtp, alert_schedule_type: 'cron' })} />
									<span className="label-text flex items-center gap-2">Advanced (Cron) <span className="badge badge-xs badge-ghost">Expert</span></span>
								</label>
							</div>

							{smtp.alert_schedule_type === 'cron' && (
								<div className="pl-8 mt-2 space-y-2 max-w-md">
									<input type="text" className="input input-bordered input-sm w-full font-mono text-xs"
										placeholder="0 9 * * *"
										value={smtp.alert_cron_expression || ''}
										onChange={e => setSmtp({ ...smtp, alert_cron_expression: e.target.value })} />
									<div className="flex gap-1">
										<button className="btn btn-xs btn-ghost" onClick={() => setSmtp({ ...smtp, alert_cron_expression: '0 9 * * *' })}>Daily 9am</button>
										<button className="btn btn-xs btn-ghost" onClick={() => setSmtp({ ...smtp, alert_cron_expression: '0 9 * * 1' })}>Mondays</button>
									</div>
								</div>
							)}

							<div className="card-actions justify-end mt-6">
								<button className="btn btn-primary" onClick={handleSaveSmtp} disabled={saving}>
									{saving ? <span className="loading loading-spinner"></span> : 'Save Configuration'}
								</button>
							</div>
						</div>
					</div>

					{/* Alert Rules */}
					<div className="card bg-base-100 shadow-xl">
						<div className="card-body">
							<h2 className="card-title mb-4">Alert Rules</h2>

							{/* New Rule Form */}
							<div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-end bg-base-200 p-4 rounded-lg">
								<div className="form-control md:col-span-5 w-full">
									<label className="label"><span className="label-text text-xs">Keyword (e.g. "reimu")</span></label>
									<input type="text" className="input input-bordered input-sm w-full" placeholder="Search term..."
										value={newAlert.keyword} onChange={e => setNewAlert({ ...newAlert, keyword: e.target.value })} />
								</div>
								<div className="form-control md:col-span-3 w-full">
									<label className="label"><span className="label-text text-xs">Condition</span></label>
									<select className="select select-bordered select-sm w-full"
										value={newAlert.type} onChange={e => setNewAlert({ ...newAlert, type: e.target.value as any })}>
										<option value="availability">Available</option>
										<option value="price_below">Price Below</option>
									</select>
								</div>
								<div className="form-control md:col-span-2 w-full">
									{newAlert.type === 'price_below' && (
										<>
											<label className="label"><span className="label-text text-xs">Price ({targetCurrency.toUpperCase()})</span></label>
											<input type="number" className="input input-bordered input-sm w-full" placeholder="10000"
												value={newAlert.threshold} onChange={e => setNewAlert({ ...newAlert, threshold: e.target.value })} />
										</>
									)}
								</div>
								<div className="form-control md:col-span-2 w-full">
									<button className="btn btn-accent btn-sm w-full" onClick={handleCreateAlert} disabled={!newAlert.keyword}>Add Rule</button>
								</div>
							</div>

							<div className="overflow-x-auto mt-4">
								<table className="table w-full">
									<thead>
										<tr>
											<th>Keyword</th>
											<th>Condition</th>
											<th>Enabled</th>
											<th>Actions</th>
										</tr>
									</thead>
									<tbody>
										{alerts.map(alert => (
											<tr key={alert.id}>
												<td className="font-bold">{alert.keyword}</td>
												<td>
													{alert.type === 'availability' ? (
														<span className="badge badge-success badge-outline">In Stock</span>
													) : (
														<span className="badge badge-info badge-outline">Price &lt; {alert.threshold} {targetCurrency.toUpperCase()}</span>
													)}
												</td>
												<td>
													<input type="checkbox" className="toggle toggle-xs toggle-success"
														checked={!!alert.enabled} onChange={() => handleToggleAlert(alert.id)} />
												</td>
												<td>
													<button className="btn btn-ghost btn-xs text-error" onClick={() => handleDeleteAlert(alert.id)}>Delete</button>
												</td>
											</tr>
										))}
										{alerts.length === 0 && (
											<tr><td colSpan={4} className="text-center opacity-50">No rules defined.</td></tr>
										)}
									</tbody>
								</table>
							</div>
						</div>
					</div>
				</div>
			)}
		</div>
	);
}

export default Settings;

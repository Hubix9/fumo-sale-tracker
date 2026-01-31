import { useState, useEffect, useCallback } from 'react';

interface Shop {
	id: number;
	name: string;
	url: string;
	product_count: number;
	created_at: string;
}

interface ScrapeReport {
	shopId: number;
	shopName: string;
	scrapedAt: string;
	priceChanges: Array<{ productName: string; oldPrice: number; newPrice: number; currency: string }>;
	stockChanges: Array<{ productName: string; wasInStock: boolean; nowInStock: boolean }>;
	newListings: number;
	updatedListings: number;
}

function Shops() {
	const [shops, setShops] = useState<Shop[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [showModal, setShowModal] = useState(false);
	const [formData, setFormData] = useState({ name: '', url: '' });

	// Scraping state
	const [scrapingShopId, setScrapingShopId] = useState<number | null>(null);
	const [scrapeResult, setScrapeResult] = useState<ScrapeReport | null>(null);
	const [scrapeError, setScrapeError] = useState<string | null>(null);
	const [showScrapeModal, setShowScrapeModal] = useState(false);

	const fetchShops = useCallback(async () => {
		try {
			const res = await fetch('/api/shops');
			if (!res.ok) throw new Error('Failed to fetch shops');
			const data = await res.json();
			setShops(data);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Unknown error');
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		fetchShops();
	}, [fetchShops]);

	const handleSubmit = async (e: React.FormEvent) => {
		e.preventDefault();
		try {
			const res = await fetch('/api/shops', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(formData),
			});

			if (!res.ok) {
				const errorData = await res.json();
				throw new Error(errorData.error || 'Failed to save shop');
			}

			setShowModal(false);
			setFormData({ name: '', url: '' });
			fetchShops();
		} catch (err) {
			alert(err instanceof Error ? err.message : 'Failed to save');
		}
	};

	const handleScrape = async (shopId: number) => {
		setScrapingShopId(shopId);
		setScrapeResult(null);
		setScrapeError(null);

		try {
			const res = await fetch(`/api/scrape/${shopId}`, { method: 'POST' });
			const data = await res.json();

			if (!res.ok) {
				throw new Error(data.error || 'Failed to scrape shop');
			}

			setScrapeResult(data.report);
			setShowScrapeModal(true);
			fetchShops(); // Refresh shop data to show updated product counts
		} catch (err) {
			setScrapeError(err instanceof Error ? err.message : 'Failed to scrape');
			setShowScrapeModal(true);
		} finally {
			setScrapingShopId(null);
		}
	};

	const handleClearData = async (id: number, name: string) => {
		if (!confirm(`Are you sure you want to clear ALL data for "${name}"?\n\nThis will delete all product listings and price history for this shop, but keep the shop itself.`)) return;

		try {
			const res = await fetch(`/api/shops/${id}/data`, { method: 'DELETE' });
			if (!res.ok) throw new Error('Failed to clear shop data');
			const data = await res.json();
			alert(`Cleared ${data.deletedListings} listings from ${name}`);
			fetchShops();
		} catch (err) {
			alert(err instanceof Error ? err.message : 'Failed to clear data');
		}
	};

	if (loading) {
		return (
			<div className="flex justify-center items-center min-h-[400px]">
				<span className="loading loading-spinner loading-lg"></span>
			</div>
		);
	}

	if (error) {
		return (
			<div className="alert alert-error">
				<span>Error: {error}</span>
			</div>
		);
	}

	return (
		<div className="space-y-6">
			<div className="flex justify-between items-center">
				<h1 className="text-3xl font-bold">🏪 Shops</h1>
				<button
					className="btn btn-primary"
					onClick={() => {
						setFormData({ name: '', url: '' });
						setShowModal(true);
					}}
				>
					+ Add Shop
				</button>
			</div>

			{shops.length === 0 ? (
				<div className="card bg-base-100 shadow-xl">
					<div className="card-body items-center text-center">
						<span className="text-6xl">🏪</span>
						<h2 className="card-title">No shops yet!</h2>
						<p className="text-base-content/60">Add shops to start tracking Fumo prices.</p>
					</div>
				</div>
			) : (
				<div className="overflow-x-auto">
					<table className="table bg-base-100">
						<thead>
							<tr>
								<th>Shop Name</th>
								<th>Website</th>
								<th>Products</th>
								<th>Added</th>
								<th>Actions</th>
							</tr>
						</thead>
						<tbody>
							{shops.map((shop) => (
								<tr key={shop.id}>
									<td className="font-medium">{shop.name}</td>
									<td>
										<a
											href={shop.url}
											target="_blank"
											rel="noopener noreferrer"
											className="link link-primary"
										>
											{new URL(shop.url).hostname}
										</a>
									</td>
									<td>
										<span className="badge badge-ghost">{shop.product_count}</span>
									</td>
									<td className="text-sm text-base-content/60">
										{new Date(shop.created_at).toLocaleDateString()}
									</td>
									<td>
										<div className="flex gap-2">
											<button
												className={`btn btn-sm btn-secondary ${scrapingShopId === shop.id ? 'loading' : ''}`}
												onClick={() => handleScrape(shop.id)}
												disabled={scrapingShopId !== null}
											>
												{scrapingShopId === shop.id ? 'Scraping...' : '🔄 Scrape'}
											</button>
											<button
												className="btn btn-sm btn-warning btn-outline"
												onClick={() => handleClearData(shop.id, shop.name)}
											>
												Clear Data
											</button>

										</div>
									</td>
								</tr>
							))}
						</tbody>
					</table>
				</div>
			)}

			{/* Add Modal */}
			<dialog className={`modal ${showModal ? 'modal-open' : ''}`}>
				<div className="modal-box">
					<h3 className="font-bold text-lg">
						Add New Shop
					</h3>
					<form onSubmit={handleSubmit} className="space-y-4 mt-4">
						<div className="form-control">
							<label className="label">
								<span className="label-text">Shop Name</span>
							</label>
							<input
								type="text"
								placeholder="e.g., Gift Shop Plus"
								className="input input-bordered"
								value={formData.name}
								onChange={(e) => setFormData({ ...formData, name: e.target.value })}
								required
							/>
						</div>
						<div className="form-control">
							<label className="label">
								<span className="label-text">Website URL</span>
							</label>
							<input
								type="url"
								placeholder="https://..."
								className="input input-bordered"
								value={formData.url}
								onChange={(e) => setFormData({ ...formData, url: e.target.value })}
								required
							/>
						</div>
						<div className="modal-action">
							<button
								type="button"
								className="btn"
								onClick={() => setShowModal(false)}
							>
								Cancel
							</button>
							<button type="submit" className="btn btn-primary">
								Add Shop
							</button>
						</div>
					</form>
				</div>
				<form method="dialog" className="modal-backdrop">
					<button onClick={() => setShowModal(false)}>close</button>
				</form>
			</dialog>

			{/* Scrape Result Modal */}
			<dialog className={`modal ${showScrapeModal ? 'modal-open' : ''}`}>
				<div className="modal-box">
					<h3 className="font-bold text-lg">
						{scrapeError ? '❌ Scrape Failed' : '✅ Scrape Complete'}
					</h3>

					{scrapeError ? (
						<div className="alert alert-error mt-4">
							<span>{scrapeError}</span>
						</div>
					) : scrapeResult && (
						<div className="mt-4 space-y-4">
							<div className="stats stats-vertical lg:stats-horizontal shadow w-full">
								<div className="stat">
									<div className="stat-title">New Listings</div>
									<div className="stat-value text-success">{scrapeResult.newListings}</div>
								</div>
								<div className="stat">
									<div className="stat-title">Updated</div>
									<div className="stat-value text-info">{scrapeResult.updatedListings}</div>
								</div>
							</div>

							{scrapeResult.priceChanges.length > 0 && (
								<div>
									<h4 className="font-semibold mb-2">💰 Price Changes</h4>
									<ul className="list-disc list-inside text-sm">
										{scrapeResult.priceChanges.map((change, i) => (
											<li key={i}>
												{change.productName}: {change.oldPrice} → {change.newPrice} {change.currency}
											</li>
										))}
									</ul>
								</div>
							)}

							{scrapeResult.stockChanges.length > 0 && (
								<div>
									<h4 className="font-semibold mb-2">📦 Stock Changes</h4>
									<ul className="list-disc list-inside text-sm">
										{scrapeResult.stockChanges.map((change, i) => (
											<li key={i}>
												{change.productName}: {change.wasInStock ? 'In Stock' : 'Out of Stock'} → {change.nowInStock ? 'In Stock' : 'Out of Stock'}
											</li>
										))}
									</ul>
								</div>
							)}

							<p className="text-sm text-base-content/60">
								Scraped at: {new Date(scrapeResult.scrapedAt).toLocaleString()}
							</p>
						</div>
					)}

					<div className="modal-action">
						<button className="btn" onClick={() => setShowScrapeModal(false)}>
							Close
						</button>
					</div>
				</div>
				<form method="dialog" className="modal-backdrop">
					<button onClick={() => setShowScrapeModal(false)}>close</button>
				</form>
			</dialog>
		</div>
	);
}

export default Shops;


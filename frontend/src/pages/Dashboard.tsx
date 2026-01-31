import { useState, useEffect } from 'react';

interface Product {
	id: number;
	name: string;
	image_url: string | null;
	listing_count: number;
	created_at: string;
}

interface Shop {
	id: number;
	name: string;
	url: string;
	product_count: number;
	created_at: string;
}

function Dashboard() {
	const [products, setProducts] = useState<Product[]>([]);
	const [shops, setShops] = useState<Shop[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);

	useEffect(() => {
		async function fetchData() {
			try {
				const [productsRes, shopsRes] = await Promise.all([
					fetch('/api/products'),
					fetch('/api/shops'),
				]);

				if (!productsRes.ok || !shopsRes.ok) {
					throw new Error('Failed to fetch data');
				}

				const [productsData, shopsData] = await Promise.all([
					productsRes.json(),
					shopsRes.json(),
				]);

				setProducts(productsData);
				setShops(shopsData);
			} catch (err) {
				setError(err instanceof Error ? err.message : 'Unknown error');
			} finally {
				setLoading(false);
			}
		}

		fetchData();
	}, []);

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
			<h1 className="text-3xl font-bold">Dashboard</h1>

			{/* Stats */}
			<div className="stats shadow w-full">
				<div className="stat">
					<div className="stat-figure text-primary">
						<span className="text-4xl">🧸</span>
					</div>
					<div className="stat-title">Products Tracked</div>
					<div className="stat-value text-primary">{products.length}</div>
				</div>

				<div className="stat">
					<div className="stat-figure text-secondary">
						<span className="text-4xl">🏪</span>
					</div>
					<div className="stat-title">Shops Monitored</div>
					<div className="stat-value text-secondary">{shops.length}</div>
				</div>

				<div className="stat">
					<div className="stat-figure text-accent">
						<span className="text-4xl">📦</span>
					</div>
					<div className="stat-title">Total Listings</div>
					<div className="stat-value text-accent">
						{products.reduce((sum, p) => sum + p.listing_count, 0)}
					</div>
				</div>
			</div>

			{/* Recent Products */}
			<div className="card bg-base-100 shadow-xl">
				<div className="card-body">
					<h2 className="card-title">Recent Products</h2>
					{products.length === 0 ? (
						<p className="text-base-content/60">No products tracked yet. Add your first Fumo!</p>
					) : (
						<div className="overflow-x-auto">
							<table className="table">
								<thead>
									<tr>
										<th>Name</th>
										<th>Listings</th>
										<th>Added</th>
									</tr>
								</thead>
								<tbody>
									{products.slice(0, 5).map((product) => (
										<tr key={product.id}>
											<td className="font-medium">{product.name}</td>
											<td>
												<span className="badge badge-ghost">{product.listing_count}</span>
											</td>
											<td className="text-sm text-base-content/60">
												{new Date(product.created_at).toLocaleDateString()}
											</td>
										</tr>
									))}
								</tbody>
							</table>
						</div>
					)}
				</div>
			</div>

			{/* Shops */}
			<div className="card bg-base-100 shadow-xl">
				<div className="card-body">
					<h2 className="card-title">Monitored Shops</h2>
					{shops.length === 0 ? (
						<p className="text-base-content/60">No shops added yet. Add shops to track prices!</p>
					) : (
						<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
							{shops.map((shop) => (
								<div key={shop.id} className="card bg-base-200">
									<div className="card-body p-4">
										<h3 className="font-semibold">{shop.name}</h3>
										<p className="text-sm text-base-content/60">
											{shop.product_count} products tracked
										</p>
									</div>
								</div>
							))}
						</div>
					)}
				</div>
			</div>
		</div>
	);
}

export default Dashboard;

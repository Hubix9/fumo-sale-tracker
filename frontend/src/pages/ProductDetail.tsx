import { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
	LineChart,
	Line,
	XAxis,
	YAxis,
	CartesianGrid,
	Tooltip,
	ResponsiveContainer
} from 'recharts';
import { useCurrency } from '../context/CurrencyContext';

interface PriceHistoryEntry {
	id: number;
	price: number;
	in_stock: boolean;
	recorded_at: string;
}

interface Listing {
	id: number;
	shop_id: number;
	shop_name: string;
	shop_url: string;
	url: string;
	price: number | null;
	currency: string;
	in_stock: boolean;
	last_checked: string;
	price_history: PriceHistoryEntry[];
}

interface ProductDetail {
	id: number;
	name: string;
	image_url: string | null;
	created_at: string;
	listings: Listing[];
	is_favorite: boolean;
	character_names: string | null;
}

function ProductDetail() {
	const { id } = useParams<{ id: string }>();
	const [product, setProduct] = useState<ProductDetail | null>(null);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [lowestPriceHistory, setLowestPriceHistory] = useState<any[]>([]);
	const [expandedListingId, setExpandedListingId] = useState<number | null>(null);
	const { targetCurrency, convertPrice, formatPrice: formatCurrencyPrice } = useCurrency();

	useEffect(() => {
		const fetchProduct = async () => {
			try {
				const res = await fetch(`/api/products/${id}`);
				if (!res.ok) throw new Error('Product not found');
				const data = await res.json();
				setProduct(data);
			} catch (err) {
				setError(err instanceof Error ? err.message : 'Unknown error');
			} finally {
				setLoading(false);
			}
		};

		fetchProduct();
	}, [id]);

	// Calculate Global Lowest Price History
	useEffect(() => {
		if (!product || !product.listings) return;

		// We need to normalize all history points to the target currency
		// 1. Collect all history points: { date, price, shop, listingId, convertedPrice }
		const allHistoryPoints: {
			date: string;
			price: number;
			shop_name: string;
			listing_id: number;
			in_stock: boolean;
			currency: string;
		}[] = [];

		product.listings.forEach(listing => {
			if (listing.price_history) {
				listing.price_history.forEach(h => {
					allHistoryPoints.push({
						date: h.recorded_at,
						price: h.price,
						shop_name: listing.shop_name,
						listing_id: listing.id,
						in_stock: h.in_stock,
						currency: listing.currency
					});
				});
			}
		});

		// 2. Sort chronologically
		allHistoryPoints.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());

		// 3. Replay history to find lowest price at each point
		// We need to keep track of the *last known price* for each listing
		const listingState: Record<number, { price: number; currency: string; in_stock: boolean }> = {};
		const history: any[] = [];

		allHistoryPoints.forEach(point => {
			// Update state for this listing
			listingState[point.listing_id] = {
				price: point.price,
				currency: point.currency,
				in_stock: point.in_stock
			};

			// Find current lowest price across all *in-stock* listings
			let minPrice = Infinity;

			Object.values(listingState).forEach(state => {
				if (state.in_stock) {
					// Convert to target currency for comparison
					const converted = convertPrice(state.price, state.currency);
					if (converted !== null && converted < minPrice) {
						minPrice = converted;
					}
				}
			});

			// Re-find shop name for the winner
			let winnerShop = '';
			minPrice = Infinity;

			Object.entries(listingState).forEach(([lId, state]) => {
				if (state.in_stock) {
					const converted = convertPrice(state.price, state.currency);
					if (converted !== null && converted < minPrice) {
						minPrice = converted;
						const listing = product.listings.find(l => l.id === parseInt(lId));
						if (listing) winnerShop = listing.shop_name;
					}
				}
			});


			if (minPrice !== Infinity) {
				history.push({
					date: point.date,
					price: minPrice,
					shop_name: winnerShop
				});
			}
		});

		// De-duplicate adjacent identical points to smooth chart
		let smoothedHistory = history.filter((item, index, arr) => {
			if (index === 0) return true;
			const prev = arr[index - 1];
			// Keep if price (rounded) changed OR shop changed
			return Math.abs(item.price - prev.price) > 0.01 || item.shop_name !== prev.shop_name;
		});

		// Ensure we valid points to show
		if (smoothedHistory.length === 1) {
			smoothedHistory.push({
				...smoothedHistory[0],
				date: new Date().toISOString() // Project to now
			});
		}

		setLowestPriceHistory(smoothedHistory);
	}, [product, targetCurrency, convertPrice]);

	const formatPriceBase = (price: number | null, currency: string) => {
		if (price === null) return 'N/A';
		return new Intl.NumberFormat('en-US', {
			style: 'currency',
			currency: currency,
		}).format(price);
	};

	const formatDate = (dateStr: string | null) => {
		if (!dateStr) return 'Never';
		return new Date(dateStr).toLocaleString();
	};

	const getRelativeTime = (dateStr: string | null) => {
		if (!dateStr) return 'Never';
		const date = new Date(dateStr);
		const now = new Date();
		const diffMs = now.getTime() - date.getTime();
		const diffMins = Math.floor(diffMs / 60000);
		const diffHours = Math.floor(diffMs / 3600000);
		const diffDays = Math.floor(diffMs / 86400000);

		if (diffMins < 1) return 'Just now';
		if (diffMins < 60) return `${diffMins}m ago`;
		if (diffHours < 24) return `${diffHours}h ago`;
		return `${diffDays}d ago`;
	};

	if (loading) {
		return (
			<div className="flex justify-center items-center min-h-[400px]">
				<span className="loading loading-spinner loading-lg"></span>
			</div>
		);
	}

	if (error || !product) {
		return (
			<div className="alert alert-error">
				<span>Error: {error || 'Product not found'}</span>
			</div>
		);
	}

	return (
		<div className="space-y-6">
			{/* Breadcrumb */}
			<div className="text-sm breadcrumbs">
				<ul>
					<li><Link to="/products">Products</Link></li>
					<li>{product.name}</li>
				</ul>
			</div>

			{/* Product Header */}
			<div className="card bg-base-100 shadow-xl">
				<div className="card-body">
					<div className="flex flex-col md:flex-row gap-6">
						{/* Product Image */}
						<div className="flex-shrink-0">
							{product.image_url ? (
								<img
									src={product.image_url}
									alt={product.name}
									className="rounded-xl w-full md:w-64 h-64 object-contain bg-base-200"
								/>
							) : (
								<div className="rounded-xl w-full md:w-64 h-64 bg-base-200 flex items-center justify-center">
									<span className="text-8xl">🧸</span>
								</div>
							)}
						</div>

						{/* Product Info */}
						<div className="flex-1">
							<div className="flex justify-between items-start">
								<h1 className="text-3xl font-bold">{product.name}</h1>
								<button
									className={`btn btn-circle btn-ghost text-2xl ${product.is_favorite ? 'text-yellow-400' : 'text-base-content/20'}`}
									onClick={async () => {
										try {
											const res = await fetch(`/api/favorites/${product.id}`, { method: 'POST' });
											if (res.ok) {
												const data = await res.json();
												setProduct(prev => prev ? { ...prev, is_favorite: data.is_favorite } : null);
											}
										} catch (error) {
											console.error('Failed to toggle favorite');
										}
									}}
								>
									★
								</button>
							</div>
							<p className="text-base-content/60 mt-2">
								Added: {formatDate(product.created_at)}
							</p>
							<div className="mt-4 flex flex-wrap gap-2">
								<span className="badge badge-lg badge-primary">
									{product.listings.length} listing{product.listings.length !== 1 ? 's' : ''}
								</span>
								{product.character_names && (() => {
									try {
										const names = typeof product.character_names === 'string'
											? JSON.parse(product.character_names)
											: product.character_names;
										if (Array.isArray(names) && names.length > 0) {
											return names.map((name: string, idx: number) => (
												<span
													key={idx}
													className="badge badge-lg badge-secondary gap-1"
												>
													🎭 {name}
												</span>
											));
										}
									} catch { return null; }
									return null;
								})()}
							</div>
						</div>
					</div>
				</div>
			</div>

			{/* Global Price History Chart */}
			{lowestPriceHistory.length > 0 && (
				<div className="card bg-base-100 shadow-xl">
					<div className="card-body">
						<h2 className="card-title mb-4">📉 Lowest Price History ({targetCurrency.toUpperCase()})</h2>
						<div className="h-[300px]">
							<ResponsiveContainer width="100%" height="100%">
								<LineChart data={lowestPriceHistory}>
									<CartesianGrid strokeDasharray="3 3" opacity={0.3} />
									<XAxis
										dataKey="date"
										tickFormatter={(date) => new Date(date).toLocaleDateString()}
									/>
									<YAxis
										domain={['auto', 'auto']}
										tickFormatter={(val) => new Intl.NumberFormat('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(val)}
									/>
									<Tooltip
										labelFormatter={(label: any) => new Date(label).toLocaleString()}
										formatter={(value: number | undefined) => [
											formatCurrencyPrice(value ?? null), // Use the global formatter which uses target currency
											'Lowest Price'
										]}
										content={({ active, payload, label }) => {
											if (active && payload && payload.length) {
												const data = payload[0].payload;
												const dateStr = label ? new Date(label).toLocaleString() : 'Unknown Date';
												return (
													<div className="bg-base-100 p-4 shadow-xl rounded-lg border border-base-300">
														<p className="font-bold">{dateStr}</p>
														<p className="text-primary text-lg">{formatCurrencyPrice(data.price)}</p>
														<p className="text-sm text-base-content/60">via {data.shop_name}</p>
													</div>
												);
											}
											return null;
										}}
									/>
									<Line
										type="monotone"
										dataKey="price"
										stroke="#000000"
										strokeWidth={3}
										dot={{ fill: '#000000', r: 4, stroke: '#000000' }}
										activeDot={{ r: 8, fill: '#000000', stroke: '#000000' }}
									/>
								</LineChart>
							</ResponsiveContainer>
						</div>
					</div>
				</div>
			)}

			{/* Listings Table */}
			<div className="card bg-base-100 shadow-xl">
				<div className="card-body">
					<h2 className="card-title mb-4">Available at Shops</h2>
					<div className="overflow-x-auto">
						<table className="table table-zebra w-full">
							<thead>
								<tr>
									<th>Shop</th>
									<th>Price</th>
									<th>History</th>
									<th>Status</th>
									<th>Last Checked</th>
									<th>Action</th>
								</tr>
							</thead>
							<tbody>
								{product.listings.map((listing) => (
									<>
										<tr
											key={listing.id}
											className="hover cursor-pointer"
											onClick={() => setExpandedListingId(expandedListingId === listing.id ? null : listing.id)}
										>
											<td>
												<div className="flex items-center gap-2">
													<button
														className="btn btn-xs btn-square btn-ghost"
													// No onClick needed here as row handles it, but keep for visual indicator
													>
														{expandedListingId === listing.id ? (
															<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
																<path fillRule="evenodd" d="M5.23 7.21a.75.75 0 011.06.02L10 11.168l3.71-3.938a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z" clipRule="evenodd" />
															</svg>
														) : (
															<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" fill="currentColor" className="w-5 h-5">
																<path fillRule="evenodd" d="M7.21 14.77a.75.75 0 01.02-1.06L11.168 10 7.23 6.29a.75.75 0 111.04-1.08l4.5 4.25a.75.75 0 010 1.08l-4.5 4.25a.75.75 0 01-1.06-.02z" clipRule="evenodd" />
															</svg>
														)}
													</button>
													{listing.shop_name === 'Good Smile Company' && '🎭'}
													{listing.shop_name === 'AmiAmi' && '🏪'}
													{listing.shop_name === 'FumoxFumo' && '🐼'}
													<span className="font-bold">{listing.shop_name}</span>
												</div>
											</td>
											<td>
												<div className="font-mono text-lg">
													{formatPriceBase(listing.price, listing.currency)}
													{listing.currency.toLowerCase() !== targetCurrency.toLowerCase() && (
														<div className="text-xs text-base-content/60">
															≈ {formatCurrencyPrice(convertPrice(listing.price, listing.currency))}
														</div>
													)}
												</div>
											</td>
											<td>
												<div className="w-32 h-16">
													{listing.price_history && listing.price_history.length > 0 ? (
														<ResponsiveContainer width="100%" height="100%">
															<LineChart data={[...listing.price_history].reverse()}>
																<Line
																	type="monotone"
																	dataKey="price"
																	stroke="#000000"
																	strokeWidth={2}
																	dot={false}
																/>
																<YAxis domain={['auto', 'auto']} hide />
															</LineChart>
														</ResponsiveContainer>
													) : (
														<span className="text-xs text-base-content/40">No history</span>
													)}
												</div>
											</td>
											<td>
												<div className={`badge ${listing.in_stock ? 'badge-success gap-2' : 'badge-error gap-2'}`}>
													{listing.in_stock ? (
														<>
															<span className="w-2 h-2 rounded-full bg-white animate-pulse"></span>
															In Stock
														</>
													) : (
														'Out of Stock'
													)}
												</div>
											</td>
											<td>
												<div className="tooltip" data-tip={formatDate(listing.last_checked)}>
													{getRelativeTime(listing.last_checked)}
												</div>
											</td>
											<td>
												<a
													href={listing.url}
													target="_blank"
													rel="noopener noreferrer"
													className="btn btn-sm btn-primary"
													onClick={(e) => e.stopPropagation()}
												>
													View Deal ↗
												</a>
											</td>
										</tr>
										{expandedListingId === listing.id && (
											<tr>
												<td colSpan={6} className="bg-base-200/50 p-4">
													<div className="h-[300px] w-full bg-base-100 rounded-box p-4 shadow-sm">
														<h4 className="font-bold mb-2">Price History - {listing.shop_name}</h4>
														{listing.price_history && listing.price_history.length > 0 ? (
															<ResponsiveContainer width="100%" height="100%">
																<LineChart data={[...listing.price_history].reverse()}>
																	<CartesianGrid strokeDasharray="3 3" opacity={0.3} />
																	<XAxis
																		dataKey="recorded_at"
																		tickFormatter={(date) => new Date(date).toLocaleDateString()}
																	/>
																	<YAxis
																		domain={['auto', 'auto']}
																		tickFormatter={(val) => formatPriceBase(val, listing.currency)}
																	/>
																	<Tooltip
																		labelFormatter={(label: any) => new Date(label).toLocaleString()}
																		formatter={(value: number | undefined) => [formatPriceBase(value ?? null, listing.currency), 'Price']}
																		contentStyle={{ backgroundColor: 'var(--fallback-b1,oklch(var(--b1)/1))' }}
																	/>
																	<Line
																		type="monotone"
																		dataKey="price"
																		stroke="#000000"
																		strokeWidth={3}
																		dot={{ fill: '#000000', r: 4, stroke: '#000000' }}
																		activeDot={{ r: 8, fill: '#000000', stroke: '#000000' }}
																	/>
																</LineChart>
															</ResponsiveContainer>
														) : (
															<div className="flex justify-center items-center h-full text-base-content/60">
																No detailed history available
															</div>
														)}
													</div>
												</td>
											</tr>
										)}
									</>
								))}
							</tbody>
						</table>
					</div>
				</div>
			</div>
		</div>
	);
}

export default ProductDetail;

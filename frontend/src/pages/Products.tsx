import { useState, useEffect, useCallback } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useCurrency } from '../context/CurrencyContext';

interface Listing {
	price: number;
	currency: string;
	in_stock: boolean;
}

interface Product {
	id: number;
	name: string;
	image_url: string | null;
	listing_count: number;
	created_at: string;
	min_price: number | null;
	min_currency: string | null;
	listings: Listing[];
}

interface Shop {
	id: number;
	name: string;
}

const SORT_OPTIONS = [
	{ value: 'listings', label: 'Most Listings' },
	{ value: 'name', label: 'Name (A-Z)' },
	{ value: 'name-desc', label: 'Name (Z-A)' },
	{ value: 'newest', label: 'Newest First' },
	{ value: 'oldest', label: 'Oldest First' },
];

function Products() {
	const [products, setProducts] = useState<Product[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const [searchParams, setSearchParams] = useSearchParams();
	const searchQuery = searchParams.get('search') || '';
	const sortBy = searchParams.get('sort') || 'listings';

	const [hideOutOfStock, setHideOutOfStock] = useState(false);
	const [shops, setShops] = useState<Shop[]>([]);
	const shopsParam = searchParams.get('shops');
	const selectedShops = shopsParam ? shopsParam.split(',').map(id => parseInt(id)).filter(id => !isNaN(id)) : [];

	const { convertPrice, formatPrice } = useCurrency();

	const updateParams = (updates: Record<string, string | null>) => {
		const newParams = new URLSearchParams(searchParams);
		Object.entries(updates).forEach(([key, value]) => {
			if (value) {
				newParams.set(key, value);
			} else {
				newParams.delete(key);
			}
		});
		setSearchParams(newParams);
	};

	const setSearchQuery = (query: string) => {
		updateParams({ search: query || null });
	};

	const setSortBy = (sort: string) => {
		updateParams({ sort: sort === 'listings' ? null : sort });
	};

	// Fetch available shops
	useEffect(() => {
		fetch('/api/shops')
			.then(res => res.json())
			.then(data => setShops(data))
			.catch(err => console.error('Failed to fetch shops:', err));
	}, []);

	const toggleShop = (shopId: number) => {
		const newShops = selectedShops.includes(shopId)
			? selectedShops.filter(id => id !== shopId)
			: [...selectedShops, shopId];
		updateParams({ shops: newShops.length > 0 ? newShops.join(',') : null });
	};

	const fetchProducts = useCallback(async (search?: string, sort?: string, shopFilters?: number[]) => {
		try {
			const params = new URLSearchParams();
			if (search) params.set('search', search);
			if (sort) params.set('sort', sort);
			if (shopFilters && shopFilters.length > 0) params.set('shops', shopFilters.join(','));
			const res = await fetch(`/api/products?${params}`);
			if (!res.ok) throw new Error('Failed to fetch products');
			const data = await res.json();
			setProducts(data);
		} catch (err) {
			setError(err instanceof Error ? err.message : 'Unknown error');
		} finally {
			setLoading(false);
		}
	}, []);

	// Debounced search
	useEffect(() => {
		const timer = setTimeout(() => {
			// Cast search and sort to string or undefined if needed, though fetching logic handles optional
			fetchProducts(searchQuery, sortBy, selectedShops);
		}, 300);
		return () => clearTimeout(timer);
	}, [searchQuery, sortBy, shopsParam, fetchProducts]);

	// Helper to find lowest price
	const getLowestPrice = (product: Product) => {
		// Use the server-provided min_price if available (it filters for in_stock)
		if (product.min_price !== null && product.min_currency) {
			const converted = convertPrice(product.min_price, product.min_currency);
			// Fallback to original if conversion fails (shouldn't happen loop)
			return converted !== null ? converted : product.min_price;
		}
		return null;
	};

	if (loading) {
		return (
			<div className="flex justify-center items-center min-h-[400px]">
				<span className="loading loading-spinner loading-lg"></span>
			</div>
		);
	}

	const filteredProducts = products.filter(product => {
		if (!hideOutOfStock) return true;
		const lowestPrice = getLowestPrice(product);
		return lowestPrice !== null;
	});

	if (error) {
		return (
			<div className="alert alert-error">
				<span>Error: {error}</span>
			</div>
		);
	}

	return (
		<div className="space-y-4">
			{/* Header with search and sort */}
			<div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
				<div>
					<h1 className="text-2xl font-bold">🧸 Products</h1>
					<p className="text-sm text-base-content/60">{products.length} products tracked</p>
				</div>
				<div className="flex flex-col sm:flex-row gap-2 w-full sm:w-auto items-center">
					{/* Out of Stock Toggle */}
					<label className="label cursor-pointer gap-2 border border-base-300 rounded-lg px-3 py-1 bg-base-100 hover:bg-base-200 transition-colors">
						<span className="label-text whitespace-nowrap text-sm font-medium">Hide Out of Stock</span>
						<input
							type="checkbox"
							className="checkbox checkbox-sm checkbox-primary"
							checked={hideOutOfStock}
							onChange={(e) => setHideOutOfStock(e.target.checked)}
						/>
					</label>

					{/* Shop Filter */}
					<div className="dropdown dropdown-end">
						<div tabIndex={0} role="button" className={`btn btn-sm ${selectedShops.length > 0 ? 'btn-primary' : 'btn-ghost border-base-300'}`}>
							Shop Filter
							{selectedShops.length > 0 && <span className="badge badge-sm badge-white text-primary">{selectedShops.length}</span>}
						</div>
						<ul tabIndex={0} className="dropdown-content z-[1] menu p-2 shadow bg-base-100 rounded-box w-52">
							{shops.map(shop => (
								<li key={shop.id}>
									<label className="label cursor-pointer justify-start gap-3">
										<input
											type="checkbox"
											className="checkbox checkbox-sm checkbox-primary"
											checked={selectedShops.includes(shop.id)}
											onChange={() => toggleShop(shop.id)}
										/>
										<span className="label-text">{shop.name}</span>
									</label>
								</li>
							))}
							{shops.length === 0 && <li className="disabled"><a>No shops found</a></li>}
						</ul>
					</div>

					{/* Sort dropdown */}
					<select
						className="select select-bordered select-sm"
						value={sortBy}
						onChange={(e) => setSortBy(e.target.value)}
					>
						{SORT_OPTIONS.map((option) => (
							<option key={option.value} value={option.value}>
								{option.label}
							</option>
						))}
					</select>
					{/* Search input */}
					<div className="relative">
						<input
							type="text"
							placeholder="Search products..."
							className="input input-bordered input-sm w-full sm:w-72 pl-9"
							value={searchQuery}
							onChange={(e) => setSearchQuery(e.target.value)}
						/>
						<svg
							className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-base-content/40"
							fill="none"
							stroke="currentColor"
							viewBox="0 0 24 24"
						>
							<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
						</svg>
					</div>
				</div>
			</div>

			{filteredProducts.length === 0 ? (
				<div className="card bg-base-100 shadow-xl">
					<div className="card-body items-center text-center py-12">
						<span className="text-6xl">🧸</span>
						<h2 className="card-title mt-2">No products found</h2>
						<p className="text-base-content/60">
							{searchQuery ? `No products match "${searchQuery}"` : 'Run a scrape to start tracking products.'}
						</p>
					</div>
				</div>
			) : (
				<div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
					{filteredProducts.map((product) => (
						<Link
							key={product.id}
							to={`/products/${product.id}`}
							className="card bg-base-100 shadow-md hover:shadow-xl transition-all hover:-translate-y-1 cursor-pointer group"
						>
							{/* Image takes up most of the card */}
							<figure className="aspect-square bg-base-200 relative overflow-hidden">
								{product.image_url ? (
									<img
										src={product.image_url}
										alt={product.name}
										className="w-full h-full object-contain p-2 group-hover:scale-105 transition-transform"
									/>
								) : (
									<div className="w-full h-full flex items-center justify-center">
										<span className="text-5xl">🧸</span>
									</div>
								)}
								{/* Listing count badge overlay */}
								<div className="absolute top-1 right-1">
									<span className="badge badge-sm badge-primary">
										{product.listing_count}
									</span>
								</div>
							</figure>

							{/* Compact info section */}
							<div className="p-2">
								<h3 className="font-medium text-sm leading-tight line-clamp-2" title={product.name}>
									{product.name}
								</h3>
								<div className="mt-1 flex justify-between items-end">
									{(() => {
										const lowestPrice = getLowestPrice(product);
										if (lowestPrice !== null) {
											return (
												<div className="text-sm font-bold text-primary">
													{formatPrice(lowestPrice)}
												</div>
											);
										} else if (product.listing_count > 0) {
											return <div className="text-xs text-error">Out of Stock</div>;
										} else {
											return <div className="text-xs text-base-content/40">--</div>;
										}
									})()}
								</div>
							</div>
						</Link>
					))}
				</div>
			)}
		</div>
	);
}

export default Products;

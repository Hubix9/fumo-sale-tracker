import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useCurrency } from '../context/CurrencyContext';

interface FavoriteProduct {
	id: number;
	name: string;
	image_url: string | null;
	created_at: string;
	listing_count: number;
	min_price: number | null;
	min_currency: string | null;
}

function Favorites() {
	const [favorites, setFavorites] = useState<FavoriteProduct[]>([]);
	const [loading, setLoading] = useState(true);
	const [error, setError] = useState<string | null>(null);
	const { convertPrice, formatPrice } = useCurrency();

	useEffect(() => {
		const fetchFavorites = async () => {
			try {
				const res = await fetch('/api/favorites');
				if (!res.ok) throw new Error('Failed to fetch favorites');
				const data = await res.json();
				setFavorites(data);
			} catch (err) {
				setError(err instanceof Error ? err.message : 'Unknown error');
			} finally {
				setLoading(false);
			}
		};

		fetchFavorites();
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
			<div className="flex justify-between items-center">
				<h1 className="text-3xl font-bold">⭐ Your Favorites</h1>
			</div>

			{favorites.length === 0 ? (
				<div className="hero bg-base-100 rounded-xl p-8">
					<div className="hero-content text-center">
						<div className="max-w-md">
							<h2 className="text-2xl font-bold">No favorites yet</h2>
							<p className="py-6">Start exploring products and click the star icon to save them here!</p>
							<Link to="/products" className="btn btn-primary">Browse Products</Link>
						</div>
					</div>
				</div>
			) : (
				<div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
					{favorites.map((product) => (
						<Link
							key={product.id}
							to={`/products/${product.id}`}
							className="card bg-base-100 shadow-xl hover:shadow-2xl transition-shadow"
						>
							<figure className="aspect-square bg-base-200">
								{product.image_url ? (
									<img
										src={product.image_url}
										alt={product.name}
										className="w-full h-full object-contain p-4"
									/>
								) : (
									<span className="text-6xl">🧸</span>
								)}
							</figure>
							<div className="card-body">
								<h2 className="card-title text-base sm:text-lg">{product.name}</h2>
								<div className="mt-auto flex justify-between items-end">
									<div className="text-sm text-base-content/60">
										{product.listing_count} listing{product.listing_count !== 1 ? 's' : ''}
									</div>
									{product.min_price !== null && (
										<div className="text-lg font-bold text-primary">
											From {formatPrice(convertPrice(product.min_price, product.min_currency || 'usd'))}
										</div>
									)}
								</div>
							</div>
						</Link>
					))}
				</div>
			)}
		</div>
	);
}

export default Favorites;

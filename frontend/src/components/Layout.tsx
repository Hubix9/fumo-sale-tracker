import { Outlet, Link, useLocation } from 'react-router-dom';
import { useState, useEffect } from 'react';

function Layout() {
	const location = useLocation();
	const [showUtilitiesTab, setShowUtilitiesTab] = useState(false);

	useEffect(() => {
		const stored = localStorage.getItem('showUtilitiesTab');
		setShowUtilitiesTab(stored === 'true');

		// Listen for storage changes (in case Settings is open in another tab)
		const handleStorage = (e: StorageEvent) => {
			if (e.key === 'showUtilitiesTab') {
				setShowUtilitiesTab(e.newValue === 'true');
			}
		};
		window.addEventListener('storage', handleStorage);
		return () => window.removeEventListener('storage', handleStorage);
	}, []);

	// Listen for custom event from Settings page (same tab)
	useEffect(() => {
		const handleCustomEvent = () => {
			const stored = localStorage.getItem('showUtilitiesTab');
			setShowUtilitiesTab(stored === 'true');
		};
		window.addEventListener('utilitiesTabChanged', handleCustomEvent);
		return () => window.removeEventListener('utilitiesTabChanged', handleCustomEvent);
	}, []);

	const navItems = [
		{ path: '/', label: 'Dashboard', icon: '📊' },
		{ path: '/products', label: 'Products', icon: '🧸' },
		{ path: '/shops', label: 'Shops', icon: '🏪' },
		{ path: '/favorites', label: 'Favorites', icon: '⭐' },
		{ path: '/scheduler', label: 'Scheduler', icon: '⏰' },
		{ path: '/settings', label: 'Settings', icon: '⚙️' },
		...(showUtilitiesTab ? [{ path: '/utilities', label: 'Utilities', icon: '🔧' }] : []),
	];

	return (
		<div className="min-h-screen bg-base-200">
			{/* Navbar */}
			<nav className="navbar bg-base-100 shadow-lg">
				<div className="flex-1">
					<Link to="/" className="btn btn-ghost text-xl">
						🎀 Fumo Tracker
					</Link>
				</div>
				<div className="flex-none">
					<ul className="menu menu-horizontal px-1">
						{navItems.map((item) => (
							<li key={item.path}>
								<Link
									to={item.path}
									className={location.pathname === item.path ? 'active' : ''}
								>
									<span>{item.icon}</span>
									{item.label}
								</Link>
							</li>
						))}
					</ul>
				</div>
			</nav>

			{/* Main Content */}
			<main className="container mx-auto p-4">
				<Outlet />
			</main>

			{/* Footer */}
			<footer className="footer footer-center p-4 bg-base-100 text-base-content mt-auto">
				<div>
					<p>Fumo Sale Tracker - Track your favorite plushies!</p>
				</div>
			</footer>
		</div>
	);
}

export default Layout;

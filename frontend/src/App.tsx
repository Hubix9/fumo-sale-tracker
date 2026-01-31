import { BrowserRouter, Routes, Route } from 'react-router-dom';
import Layout from './components/Layout';
import Dashboard from './pages/Dashboard';
import Products from './pages/Products';
import ProductDetail from './pages/ProductDetail';
import Shops from './pages/Shops';
import Favorites from './pages/Favorites';
import { Scheduler } from './pages/Scheduler';
import { CurrencyProvider } from './context/CurrencyContext';
import Settings from './pages/Settings';
import Utilities from './pages/Utilities';

function App() {
  return (
    <CurrencyProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/" element={<Layout />}>
            <Route index element={<Dashboard />} />
            <Route path="products" element={<Products />} />
            <Route path="products/:id" element={<ProductDetail />} />
            <Route path="shops" element={<Shops />} />
            <Route path="favorites" element={<Favorites />} />
            <Route path="scheduler" element={<Scheduler />} />
            <Route path="settings" element={<Settings />} />
            <Route path="utilities" element={<Utilities />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </CurrencyProvider>
  );
}

export default App;


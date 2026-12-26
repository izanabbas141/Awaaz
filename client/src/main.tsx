import {Component, lazy, StrictMode, Suspense, type ReactNode} from 'react';
import {createRoot} from 'react-dom/client';
import './app.css';
import {AppProvider, useApp} from './lib/app';
import {Loading, Empty} from './components/ui';
import {ActionHost} from './components/forms';
import {Shell} from './components/shell';
import * as R from './pages/records';
import * as M from './pages/misc';
import {Login, Onboarding, Portal, PublicInvoice} from './pages/account';
const Dashboard = lazy(() => import('./pages/dashboard').then(m => ({default: m.Dashboard}))), Reports = lazy(() => import('./pages/dashboard').then(m => ({default: m.Reports})));
function Page() {
  const {route: [page = 'dashboard', id], t} = useApp();
  switch (page) {
    case 'dashboard': return <Dashboard />; case 'assistant': return <M.Assistant key={location.hash} />; case 'customers': return id ? <R.CustomerPage id={id} /> : <R.Customers />; case 'invoices': return id ? <R.InvoicePage id={id} /> : <R.Invoices />; case 'payments': return <R.Payments />; case 'products': return <R.Products />; case 'inventory': return <R.Inventory id={id} />; case 'suppliers': return id ? <R.SupplierPage id={id} /> : <R.Suppliers />;
    case 'purchases': return <R.Purchases />; case 'expenses': return <R.Expenses />; case 'discounts': return <R.Discounts />; case 'reminders': return <R.Reminders />; case 'reports': return <Reports />; case 'notifications': return <M.Notifications />; case 'activity': return <M.ActivityPage />; case 'settings': return <M.SettingsPage />; case 'services': return <M.Services />; case 'help': return <M.Help />;
    default: return <Empty text={t('err.NOT_FOUND')} />;
  }
}
function Root() {
  const {ready, me, route} = useApp(); if (route[0] === 'i' && route[1]) return <PublicInvoice token={route[1]} />; if (!ready) return <div className="min-h-dvh grid place-items-center"><Loading /></div>; if (!me) return <Login />; if (me.role === 'customer') return <Portal />; if (!me.name) return <Onboarding />;
  return <ActionHost><Shell><Suspense fallback={<Loading />}><Page /></Suspense></Shell></ActionHost>;
}
function Crash() { const {t} = useApp(); return <div className="min-h-dvh grid place-content-center text-center gap-4 p-6"><p className="font-semibold">{t('err.PROCESSING_FAILED')}</p><button className="btn btn-main" onClick={() => location.reload()}>{t('retry')}</button></div>; }
class Guard extends Component<{children: ReactNode}, {bad: boolean}> { state = {bad: false}; static getDerivedStateFromError() { return {bad: true}; } render() { return this.state.bad ? <Crash /> : this.props.children; } }
createRoot(document.getElementById('root')!).render(<StrictMode><AppProvider><Guard><Root /></Guard></AppProvider></StrictMode>);
if ('serviceWorker' in navigator && import.meta.env.PROD) addEventListener('load', () => { navigator.serviceWorker.register('/sw.js').catch(() => {}); });

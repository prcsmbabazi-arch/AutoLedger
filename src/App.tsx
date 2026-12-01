import { useEffect, useMemo, useState } from 'react';
import { FileText, Truck, ReceiptText, Settings, WalletCards, Plus, Trash2, Printer, Menu, X, CheckCircle2 } from 'lucide-react';

type Product = { id: string; code: string; name: string; unitPrice: number };
type Pharmacy = { id: string; name: string; address: string };
type InvoiceItem = Product & { quantity: number };
type Payment = { id: string; invoiceId: string; pharmacy: string; amount: number; date: string; method: 'EFT' | 'Cash' | 'Other'; reference: string; notes: string };
type Invoice = { id: string; date: string; pharmacy: string; items: InvoiceItem[]; paid: boolean; paidDate?: string };
type BusinessProfile = { name: string; logo: string; address: string; vatNumber: string; phone: string; email: string; tagline: string; bankName: string; bankHolder: string; accountNumber: string; branchCode: string };
const emptyBusinessProfile: BusinessProfile = { name: '', logo: '', address: '', vatNumber: '', phone: '', email: '', tagline: '', bankName: '', bankHolder: '', accountNumber: '', branchCode: '' };

const defaultProducts: Product[] = [
    { id: '1', code: 'HIG01', name: 'Highblood Pressure', unitPrice: 83.93 },
    { id: '2', code: 'DRP01', name: 'Drop/STIs', unitPrice: 83.93 },
    { id: '3', code: 'KIB01', name: 'Kidney Bladder and Backache', unitPrice: 83.93 },
    { id: '4', code: 'PIL01', name: 'Piles/Mulium', unitPrice: 83.93 },
    { id: '5', code: 'MEN01', name: 'Men Supersex', unitPrice: 83.93 },
    { id: '6', code: 'SUP01', name: 'Supersize, sex, early ejaculation & sper', unitPrice: 83.93 },
    { id: '7', code: 'UT01', name: 'UTI - Fungus/Yeast/Warts', unitPrice: 83.93 },
    { id: '8', code: 'ULC01', name: 'Stomach Ulcers', unitPrice: 83.93 },
];
const defaultPharmacies: Pharmacy[] = [
    { id: '1', name: 'TLC LITEEM PHARMACY', address: '24 DARLING STREET\\nCAPE TOWN' },
    { id: '2', name: 'TLC VERONICA PHARMACY', address: '53 DOLERITE CRESCENT\\nSHOP NO.5 RETAIL CITY\\nMIDDELBURG' },
    { id: '3', name: 'HARTSWATER PHARMACY', address: 'HARTSWATER, NORTHERN CAPE' },
];
const formatAddress = (address: string) => address.replace(/\\n/g, '\n');
const money = (value: number) => new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' }).format(value);
const today = () => new Date().toISOString().slice(0, 10);
const nextInvoiceNumber = (existing: Invoice[]) => {
    const prefix = String(new Date().getFullYear()).slice(-2);
    const numbers = existing.map(inv => inv.id).filter(id => id.startsWith(prefix)).map(id => Number(id.slice(2))).filter(Number.isFinite);
    return prefix + String(numbers.length ? Math.max(...numbers) + 1 : 1).padStart(2, '0');
};
const invoiceAmount = (invoice: Invoice) => invoice.items.reduce((sum, item) => sum + item.quantity * item.unitPrice * 1.15, 0);

function App() {
    const [tab, setTab] = useState<'invoice' | 'delivery' | 'statement' | 'payments' | 'admin'>('invoice');
    const [mobileNav, setMobileNav] = useState(false);
    const [business, setBusiness] = useState<BusinessProfile>(() => ({ ...emptyBusinessProfile, ...JSON.parse(localStorage.getItem('autobusiness') || '{}') }));
    const [products, setProducts] = useState<Product[]>(() => JSON.parse(localStorage.getItem('autoproducts') || 'null') || defaultProducts);
    const [pharmacies, setPharmacies] = useState<Pharmacy[]>(() => { const saved = JSON.parse(localStorage.getItem('autopharmacies') || 'null') as Pharmacy[] | null; return saved ? saved.map(p => ({ ...p, address: formatAddress(p.address) })) : defaultPharmacies.map(p => ({ ...p, address: formatAddress(p.address) })); });
    const [users, setUsers] = useState<string[]>(() => JSON.parse(localStorage.getItem('autousers') || 'null') || ['Admin User']);
    const [invoices, setInvoices] = useState<Invoice[]>(() => JSON.parse(localStorage.getItem('autoinvoices') || 'null') || []);
    const [payments, setPayments] = useState<Payment[]>(() => JSON.parse(localStorage.getItem('autopayments') || 'null') || []);
    const [invoiceNo, setInvoiceNo] = useState(() => nextInvoiceNumber(JSON.parse(localStorage.getItem('autoinvoices') || 'null') || []));
    const [invoiceMode, setInvoiceMode] = useState<'email' | 'manual'>('email');
    const [orderEmail, setOrderEmail] = useState('');
    const [extractMessage, setExtractMessage] = useState('');
    const [date] = useState(today());
    const [pharmacyId, setPharmacyId] = useState('1');
    const [items, setItems] = useState<InvoiceItem[]>([{ ...defaultProducts[0], quantity: 3 }]);
    const [deliveryBy, setDeliveryBy] = useState('Mr. Rogers');
    const [deliveryDate, setDeliveryDate] = useState(today());
    const [deliveryInvoiceId, setDeliveryInvoiceId] = useState('');
    const [deliveryBoxes, setDeliveryBoxes] = useState('');
    const [deliveryBottles, setDeliveryBottles] = useState('');
    const [deliveryAddress, setDeliveryAddress] = useState('');
    const [deliveryComment, setDeliveryComment] = useState('');
    const [receivedName, setReceivedName] = useState('');
    const [receivedSignature, setReceivedSignature] = useState('');
    const [receivedDate, setReceivedDate] = useState('');
    const [newProduct, setNewProduct] = useState({ code: '', name: '', unitPrice: '' });
    const [newPharmacy, setNewPharmacy] = useState({ name: '', address: '' });
    const [newUser, setNewUser] = useState('');
    const [paymentInvoiceId, setPaymentInvoiceId] = useState('');
    const [paymentAmount, setPaymentAmount] = useState('');
    const [paymentDate, setPaymentDate] = useState(today());
    const [paymentMethod, setPaymentMethod] = useState<Payment['method']>('EFT');
    const [paymentReference, setPaymentReference] = useState('');
    const [paymentNotes, setPaymentNotes] = useState('');
    const [paymentMessage, setPaymentMessage] = useState('');
    const [installPrompt, setInstallPrompt] = useState<any>(null);
    const [installMessage, setInstallMessage] = useState('');

    useEffect(() => {
        const handler = (event: Event) => {
            event.preventDefault();
            setInstallPrompt(event);
        };
        window.addEventListener('beforeinstallprompt', handler);
        return () => window.removeEventListener('beforeinstallprompt', handler);
    }, []);

    const installAutoledger = async () => {
        if (installPrompt) {
            installPrompt.prompt();
            const choice = await installPrompt.userChoice;
            setInstallMessage(choice?.outcome === 'accepted' ? 'Autoledger was added to your device.' : 'Installation was cancelled.');
            setInstallPrompt(null);
            return;
        }
        setInstallMessage('On desktop, use your browser menu and choose Install Autoledger. On mobile, use Add to Home Screen.');
    };

    useEffect(() => localStorage.setItem('autoproducts', JSON.stringify(products)), [products]);
    useEffect(() => localStorage.setItem('autopharmacies', JSON.stringify(pharmacies)), [pharmacies]);
    useEffect(() => localStorage.setItem('autousers', JSON.stringify(users)), [users]);
    useEffect(() => localStorage.setItem('autoinvoices', JSON.stringify(invoices)), [invoices]);
    useEffect(() => localStorage.setItem('autopayments', JSON.stringify(payments)), [payments]);
    useEffect(() => localStorage.setItem('autobusiness', JSON.stringify(business)), [business]);

    const pharmacy = pharmacies.find(p => p.id === pharmacyId) || pharmacies[0];
    const subtotal = useMemo(() => items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0), [items]);
    const vatRate = 15;
    const tax = subtotal * (vatRate / 100);
    const total = subtotal + tax;
    const totalQty = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    const boxes = totalQty / 12;
    const bottles = boxes * 12;
    const effectiveDeliveryBoxes = deliveryBoxes === '' ? String(boxes) : deliveryBoxes;
    const effectiveDeliveryBottles = deliveryBottles === '' ? String(bottles) : deliveryBottles;
    const effectiveDeliveryAddress = deliveryAddress === '' ? formatAddress(pharmacy?.address || '') : formatAddress(deliveryAddress);
    const pharmacyInvoices = useMemo(() => invoices.filter(inv => inv.pharmacy === pharmacy?.name), [invoices, pharmacy?.name]);
    const invoicePaidAmount = (invoiceId: string) => payments.filter(p => p.invoiceId === invoiceId).reduce((sum, p) => sum + p.amount, 0);
    const invoiceOutstanding = (invoice: Invoice) => Math.max(0, invoiceAmount(invoice) - invoicePaidAmount(invoice.id));
    const invoiceStatus = (invoice: Invoice) => {
        const paid = invoicePaidAmount(invoice.id);
        const amount = invoiceAmount(invoice);
        return paid <= 0 ? 'UNPAID' : paid + 0.005 >= amount ? 'PAID' : 'PARTIALLY PAID';
    };
    const selectedStatementTotal = pharmacyInvoices.reduce((sum, inv) => sum + invoiceAmount(inv), 0);
    const selectedStatementPaid = pharmacyInvoices.reduce((sum, inv) => sum + invoicePaidAmount(inv.id), 0);
    const selectedStatementOutstanding = selectedStatementTotal - selectedStatementPaid;
    const statementAsOf = today();
    const invoiceLastPaymentDate = (invoiceId: string) => {
        const payment = payments.filter(p => p.invoiceId === invoiceId).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0];
        return payment?.date || '';
    };

    const extractOrder = () => {
        const source = orderEmail.trim();
        if (!source) { setExtractMessage('Paste the order email first.'); return; }
        const normalized = source.toLowerCase();
        const matched = pharmacies.find(p => normalized.includes(p.name.toLowerCase())) || pharmacies.find(p => normalized.includes(p.name.toLowerCase().replace(' pharmacy', '')));
        if (matched) setPharmacyId(matched.id);
        const extracted: InvoiceItem[] = [];
        products.forEach(product => {
            const code = product.code.replace(/[.*+?^${}()|[\\]\\/g, '\\$&');
            const name = product.name.replace(/[.*+?^${}()|[\\]\\/g, '\\$&');
            const patterns = [new RegExp('(?:' + code + '|' + name + ')\\s*(?:x|:|=|-)?\\s*(\\d+(?:\\.\\d+)?)', 'i'), new RegExp('(\\d+(?:\\.\\d+)?)\\s*(?:x|boxes?|units?|qty)?\\s*(?:of\\s*)?(?:' + code + '|' + name + ')', 'i')];
            let quantity = 0;
            for (const pattern of patterns) { const match = source.match(pattern); if (match) { quantity = Number(match[1]); break; } }
            if (quantity > 0) extracted.push({ ...product, quantity });
        });
        if (extracted.length) { setItems(extracted); setExtractMessage('Order extracted: ' + extracted.length + ' product' + (extracted.length === 1 ? '' : 's') + (matched ? ' and pharmacy detected.' : '.')); }
        else setExtractMessage('No products were confidently detected. Check the order or use Manual entry.');
    };
    const addItem = () => { if (products[0]) setItems(prev => [...prev, { ...products[0], quantity: 1 }]); };
    const updateItemProduct = (index: number, productId: string) => { const product = products.find(p => p.id === productId); if (product) setItems(prev => prev.map((item, i) => i === index ? { ...product, quantity: item.quantity } : item)); };
    const applyInvoiceToDelivery = (invoice: Invoice) => {
        const matched = pharmacies.find(p => p.name === invoice.pharmacy);
        setDeliveryInvoiceId(invoice.id);
        if (matched) { setPharmacyId(matched.id); setDeliveryAddress(formatAddress(matched.address)); }
        setDeliveryDate(invoice.date);
        const quantity = invoice.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
        setDeliveryBoxes(String(quantity / 12));
        setDeliveryBottles(String(quantity));
    };
    const saveInvoice = () => {
        if (!pharmacy || !items.length) return;
        const invoice: Invoice = { id: invoiceNo, date, pharmacy: pharmacy.name, items, paid: false };
        const saved = [invoice, ...invoices.filter(inv => inv.id !== invoiceNo)];
        setInvoices(saved); setInvoiceNo(nextInvoiceNumber(saved)); applyInvoiceToDelivery(invoice); setTab('delivery');
    };
    const selectDeliveryInvoice = (id: string) => { const invoice = invoices.find(inv => inv.id === id); if (invoice) applyInvoiceToDelivery(invoice); };
    const openPayment = (id: string) => { const invoice = invoices.find(inv => inv.id === id); if (!invoice) return; setPaymentInvoiceId(id); setPaymentAmount(invoiceOutstanding(invoice).toFixed(2)); setPaymentMessage('Full outstanding amount loaded. You can change it for a partial payment.'); setTab('payments'); };
    const recordPayment = () => {
        const invoice = invoices.find(inv => inv.id === paymentInvoiceId);
        const amount = Number(paymentAmount);
        if (!invoice) { setPaymentMessage('Select an invoice first.'); return; }
        if (!Number.isFinite(amount) || amount <= 0) { setPaymentMessage('Enter a payment amount greater than R0.00.'); return; }
        const outstanding = invoiceOutstanding(invoice);
        if (amount > outstanding + 0.005) { setPaymentMessage('Payment exceeds the outstanding balance by ' + money(amount - outstanding) + '. Reduce the amount or allocate the excess separately.'); return; }
        const payment: Payment = { id: crypto.randomUUID(), invoiceId: invoice.id, pharmacy: invoice.pharmacy, amount, date: paymentDate || today(), method: paymentMethod, reference: paymentReference.trim(), notes: paymentNotes.trim() };
        const newPaidTotal = invoicePaidAmount(invoice.id) + amount;
        setPayments(prev => [payment, ...prev]);
        setInvoices(prev => prev.map(inv => inv.id === invoice.id ? { ...inv, paid: newPaidTotal + 0.005 >= invoiceAmount(inv), paidDate: newPaidTotal + 0.005 >= invoiceAmount(inv) ? payment.date : inv.paidDate } : inv));
        setPaymentAmount(''); setPaymentReference(''); setPaymentNotes('');
        setPaymentMessage('Payment recorded: ' + money(amount) + '. Invoice is now ' + (newPaidTotal + 0.005 >= invoiceAmount(invoice) ? 'PAID.' : 'PARTIALLY PAID.'));
    };
    const printDoc = () => {
        document.body.classList.add('printing');
        const printable = document.querySelector(`[data-print-tab="${tab}"]`) as HTMLElement | null;
        document.querySelectorAll('.workspace[data-print-tab], .admin-grid[data-print-tab]').forEach(el => {
            const element = el as HTMLElement;
            element.style.display = element === printable ? '' : 'none';
        });
        if (printable) {
            printable.scrollIntoView({ behavior: 'instant', block: 'start' });
        }
        window.setTimeout(() => {
            window.print();
            window.setTimeout(() => {
                document.body.classList.remove('printing');
                document.querySelectorAll('.workspace[data-print-tab], .admin-grid[data-print-tab]').forEach(el => {
                    (el as HTMLElement).style.display = '';
                });
            }, 800);
        }, 120);
    };

    const nav = [
        { key: 'invoice', label: 'Invoice', icon: FileText },
        { key: 'delivery', label: 'Delivery Note', icon: Truck },
        { key: 'statement', label: 'Statement', icon: ReceiptText },
        { key: 'payments', label: 'Payments', icon: WalletCards },
        { key: 'admin', label: 'Admin Panel', icon: Settings },
    ] as const;

    return <div className='app-shell'>
        <aside className={'sidebar ' + (mobileNav ? 'open' : '')}>
            <div className='brand'><div className='logo-fallback'>{business.logo ? <img src={business.logo} alt='' /> : 'A'}</div><div><strong>Autoledger</strong><span>{business.name || 'Business workspace'}</span></div><button className='close-nav' onClick={() => setMobileNav(false)}><X size={20} /></button></div>
            <nav>{nav.map(({ key, label, icon: Icon }) => <button key={key} className={tab === key ? 'active' : ''} onClick={() => { setTab(key); setMobileNav(false); }}><Icon size={19} />{label}</button>)}</nav>
            <div className='sidebar-foot'>{business.tagline || 'Your business documents, made simple.'}</div>
        </aside>
        <main>
            <header className='topbar'><button className='menu-btn' onClick={() => setMobileNav(true)}><Menu size={22} /></button><div><h1>{tab === 'delivery' ? 'Delivery Note Workspace' : tab === 'statement' ? 'Statement Centre' : tab === 'payments' ? 'Payment Centre' : tab === 'admin' ? 'Admin Panel' : 'Invoice Workspace'}</h1><p>Generate, review and manage your business documents.</p></div><div className='topbar-actions'><button className='install-btn' onClick={installAutoledger}>Install Autoledger</button><button className='print-btn' onClick={printDoc}><Printer size={17} /> Print</button></div></header>{installMessage && <div className='install-message' role='status'>{installMessage}</div>}

            {tab === 'invoice' && <section className='workspace split' data-print-tab='invoice'><div className='panel form-panel'>
                <div className='section-title'><span>Create invoice</span><small>Paste the customer order first, or switch to manual entry.</small></div>
                <div className='mode-switch'><button className={invoiceMode === 'email' ? 'mode-active' : ''} onClick={() => setInvoiceMode('email')}>1. Paste order email</button><button className={invoiceMode === 'manual' ? 'mode-active' : ''} onClick={() => setInvoiceMode('manual')}>2. Manual entry</button></div>
                {invoiceMode === 'email' && <div className='order-extract-card'><strong>Main workflow: extract order from email</strong><p>Paste the full customer order email. Autoledger will look for the pharmacy, product codes or product names, and quantities.</p><textarea value={orderEmail} onChange={e => setOrderEmail(e.target.value)} placeholder={'Paste order email here...\nExample: TLC LITEEM PHARMACY\nHIG01 x 3\nDRP01 x 2'} /><button className='primary wide' onClick={extractOrder}>Extract order into invoice</button>{extractMessage && <div className='extract-message'>{extractMessage}</div>}</div>}
                <div className={invoiceMode === 'manual' ? '' : 'manual-secondary'}><div className='section-title secondary-title'><span>Invoice details</span><small>{invoiceMode === 'manual' ? 'Manual entry mode' : 'Review extracted details below'}</small></div>
                    <div className='grid2'><label>Invoice number<input value={invoiceNo} readOnly /></label><label>Date<input type='date' value={date} readOnly /></label></div>
                    <label>Pharmacy<select value={pharmacyId} onChange={e => setPharmacyId(e.target.value)}>{pharmacies.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
                    <div className='address-box'><strong>NAME & ADDRESS</strong><pre>{pharmacy?.name + '\n' + formatAddress(pharmacy?.address || '')}</pre></div>
                    <div className='items-head'><strong>Products</strong><button className='ghost' onClick={addItem}><Plus size={16} /> Add product</button></div>
                    <div className='items-list'>{items.map((item, index) => <div className='item-row' key={index}><ProductPicker item={item} index={index} products={products} onSelect={productId => updateItemProduct(index, productId)} /><input type='number' min='1' value={item.quantity} onChange={e => setItems(prev => prev.map((x, i) => i === index ? { ...x, quantity: Number(e.target.value) } : x))} /><span>{money(item.quantity * item.unitPrice)}</span><button aria-label='Remove item' className='icon-danger' onClick={() => setItems(prev => prev.filter((_, i) => i !== index))}><Trash2 size={16} /></button></div>)}</div>
                    <div className='totals'><span>Subtotal <b>{money(subtotal)}</b></span><span>VAT (15%) <b>{money(tax)}</b></span><strong>Total <b>{money(total)}</b></strong></div><button className='primary wide' onClick={saveInvoice}>Save invoice & generate delivery note</button>
                </div></div><div className='panel preview-panel invoice-preview exact-invoice'><div className='invoice-top-grid'><div className='invoice-company'>{business.logo && <img className='invoice-business-logo' src={business.logo} alt={business.name || 'Company logo'} />}<br />{business.name || 'Your Company Name'}<br />{formatAddress(business.address)}<br />{business.vatNumber ? 'VAT No: ' + business.vatNumber : ''}<br />{business.phone}<br />{business.email}</div><div className='invoice-doc-meta'><h2>Copy Tax Invoice</h2><div><span>Date</span><b>{date}</b></div><div><span>Page</span><b>1</b></div><div><span>Document No</span><b>{invoiceNo}</b></div></div></div><div className='invoice-customer-grid'><div className='invoice-customer'>{pharmacy?.name}<br /><span className='preline'>{formatAddress(pharmacy?.address || '')}</span></div><div className='invoice-deliver'><strong>Deliver to</strong><br />{pharmacy?.name}<br /><span className='preline'>{formatAddress(pharmacy?.address || '')}</span></div></div><div className='invoice-account-box'><div className='invoice-account-row'><span>Account</span><span>Your Reference</span><span>Tax Exempt</span><span>Tax Reference</span><span>Sales Code</span></div><div className='invoice-account-row values'><span>{pharmacy?.name.slice(0, 12).toUpperCase() || 'TLCIT'}</span><span>{pharmacy?.name.toUpperCase() || 'KOBUS'}</span><span>N</span><span>{invoiceNo}</span><span>Exclusive</span></div></div><table className='exact-invoice-table'><thead><tr><th>Code</th><th>Description</th><th>Quantity</th><th>Unit</th><th>Unit Price</th><th>Disc%</th><th>Tax</th><th>Nett Price</th></tr></thead><tbody>{items.map((item, i) => <tr key={i}><td>{item.code}</td><td>{item.name}</td><td>{item.quantity.toFixed(2)}</td><td></td><td>{item.unitPrice.toFixed(2)}</td><td>0.00%</td><td>{vatRate.toFixed(2)}%</td><td>{(item.quantity * item.unitPrice).toFixed(2)}</td></tr>)}</tbody></table><div className='invoice-bottom exact-bottom'><div className='bank-box'><strong>{business.bankName || 'Bank details'}</strong><br />{business.bankHolder ? 'Account holder: ' + business.bankHolder : ''}<br />{business.accountNumber ? 'Account no.: ' + business.accountNumber : ''}<br />{business.branchCode ? 'Branch code: ' + business.branchCode : ''}<br /><br />Received in good order<div className='invoice-receipt-signature'><span>Signed</span><span>Date</span></div><div className='invoice-copyright'>{business.name ? '© ' + business.name : 'Generated with Autoledger'}</div></div><div className='invoice-totals-box'><div>Sub Total <b>{subtotal.toFixed(2)}</b></div><div>Discount @ <b>0.00</b></div><div>Amount Excl Tax <b>{subtotal.toFixed(2)}</b></div><div>Tax <b>{tax.toFixed(2)}</b></div><div className='grand-total'>Total <b>{total.toFixed(2)}</b></div></div></div></div></section>}

            {tab === 'delivery' && <section className='workspace split' data-print-tab='delivery'><div className='panel form-panel'><div className='section-title'><span>Delivery note controls</span><small>Automatically generated from a saved invoice, then editable before printing.</small></div><label>Source invoice<select value={deliveryInvoiceId} onChange={e => selectDeliveryInvoice(e.target.value)}><option value=''>Select a saved invoice</option>{invoices.map(inv => <option key={inv.id} value={inv.id}>{inv.id} — {inv.pharmacy} — {inv.date}</option>)}</select></label><div className='grid2'><label>Delivery date<input type='date' value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} /></label><label>Delivery by<input value={deliveryBy} onChange={e => setDeliveryBy(e.target.value)} /></label></div><label>Pharmacy<select value={pharmacyId} onChange={e => { setPharmacyId(e.target.value); const p = pharmacies.find(x => x.id === e.target.value); if (p) setDeliveryAddress(formatAddress(p.address)); }}>{pharmacies.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Delivery address<textarea value={effectiveDeliveryAddress} onChange={e => setDeliveryAddress(e.target.value)} /></label><div className='grid2'><label>Boxes<input type='number' value={effectiveDeliveryBoxes} onChange={e => setDeliveryBoxes(e.target.value)} /></label><label>Bottles<input type='number' value={effectiveDeliveryBottles} onChange={e => setDeliveryBottles(e.target.value)} /></label></div><label>Comment<textarea value={deliveryComment} onChange={e => setDeliveryComment(e.target.value)} placeholder='Add a delivery comment' /></label><div className='grid2'><label>Received name<input value={receivedName} onChange={e => setReceivedName(e.target.value)} /></label><label>Signature<input value={receivedSignature} onChange={e => setReceivedSignature(e.target.value)} /></label></div><label>Received date<input type='date' value={receivedDate} onChange={e => setReceivedDate(e.target.value)} /></label><div className='notice'><CheckCircle2 size={18} /> {deliveryInvoiceId ? 'Linked to invoice ' + deliveryInvoiceId + '. Changes here affect the delivery note only.' : 'Choose a saved invoice above to auto-fill this delivery note.'}</div><button className='primary wide' onClick={printDoc}><Printer size={17} /> Print delivery note</button></div><div className='panel delivery-preview delivery-document'><DocumentHeader business={business} /><h2 className='doc-title'>DELIVERY NOTE</h2><div className='delivery-info'><p><strong>DELIVERY DATE:</strong> {deliveryDate}</p><p><strong>DELIVERY BY:</strong> {deliveryBy}</p><p><strong>NAME & ADDRESS:</strong><br /><b>{pharmacy?.name}</b><br /><span className='preline'>{effectiveDeliveryAddress}</span></p></div><table className='delivery-table'><thead><tr><th>DESCRIPTION</th><th>QUANTITY</th><th>COMMENT</th></tr></thead><tbody><tr><td><b>{effectiveDeliveryBoxes}</b> BOXES</td><td><b>{effectiveDeliveryBottles}</b> BOTTLES</td><td>{deliveryComment}</td></tr></tbody></table><div className='received'><b>RECEIVED IN ORDER</b><div>NAME: {receivedName || '____________________'}<br />SIGNATURE: {receivedSignature || '________________'}<br />DATE: {receivedDate || '____________________'}</div></div><DocumentFooter business={business} /></div></section>}

            {tab === 'statement' && <section className='workspace statement-wrap' data-print-tab='statement'><div className='statement-toolbar'><label>Pharmacy<select value={pharmacyId} onChange={e => setPharmacyId(e.target.value)}>{pharmacies.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label><div className='statement-summary-mini'><span>Invoices <b>{pharmacyInvoices.length}</b></span><span>Outstanding <b>{money(selectedStatementOutstanding)}</b></span></div><button className='primary' onClick={printDoc}><Printer size={17} /> Print statement</button></div><div className='panel statement-doc'><DocumentHeader business={business} /><div className='statement-top-strip'><div className='statement-pharmacy'>{pharmacy?.name}</div></div><div className='statement-title'>STATEMENT FOR {pharmacy?.name}</div><table className='statement-table'><thead><tr><th>DATE</th><th>INVOICE NO.</th><th>AMOUNT (R)</th><th>PAID (R)</th><th>PAY DATE</th></tr></thead><tbody>{pharmacyInvoices.length ? pharmacyInvoices.slice(0, 100).map(inv => {
            const amount = invoiceAmount(inv);
            const paid = invoicePaidAmount(inv.id);
            const payDate = invoiceLastPaymentDate(inv.id);
            return <tr key={inv.id} className={paid + 0.005 >= amount ? 'paid-row' : 'unpaid-row'}><td>{inv.date.replace(/-/g, '/')}</td><td>{inv.id}</td><td>{money(amount)}</td><td>{money(paid)}</td><td>{payDate ? payDate.replace(/-/g, '/') : ''}</td></tr>;
        }) : <tr><td colSpan={5} className='empty'>No invoices saved yet for this pharmacy.</td></tr>}</tbody></table><div className='statement-summary-row'><span>TOTAL OUTSTANDING AMOUNT:</span><b>{money(selectedStatementOutstanding)}</b><span>AS AT</span><b>{statementAsOf.replace(/-/g, '/')}</b></div><div className='statement-banking'><div className='banking-head'>BANKING DETAILS:</div>{business.bankName && <div className='banking-row'><span>BANK NAME:</span><strong>{business.bankName}</strong></div>}{business.bankHolder && <div className='banking-row'><span>BANK HOLDER:</span><strong>{business.bankHolder}</strong></div>}{business.accountNumber && <div className='banking-row'><span>ACC NUMBER:</span><strong>{business.accountNumber}</strong></div>}{business.branchCode && <div className='banking-row'><span>BRANCH CODE:</span><strong>{business.branchCode}</strong></div>}</div><DocumentFooter business={business} /></div></section>}

            {tab === 'payments' && <section className='workspace split' data-print-tab='payments'><div className='panel form-panel'><div className='section-title'><span>Record customer payment</span><small>Partial and full payments update invoices and statements automatically.</small></div><label>Invoice<select value={paymentInvoiceId} onChange={e => { setPaymentInvoiceId(e.target.value); const inv = invoices.find(x => x.id === e.target.value); if (inv) setPaymentAmount(invoiceOutstanding(inv).toFixed(2)); }}>{invoices.map(inv => <option key={inv.id} value={inv.id}>{inv.id} — {inv.pharmacy} — {money(invoiceOutstanding(inv))} outstanding</option>)}</select></label>{paymentInvoiceId && (() => { const inv = invoices.find(x => x.id === paymentInvoiceId); return inv ? <div className='payment-balance-card'><span>Invoice total <b>{money(invoiceAmount(inv))}</b></span><span>Already paid <b>{money(invoicePaidAmount(inv.id))}</b></span><span>Outstanding <b>{money(invoiceOutstanding(inv))}</b></span></div> : null; })()}<div className='grid2'><label>Amount received<input type='number' min='0.01' step='0.01' value={paymentAmount} onChange={e => setPaymentAmount(e.target.value)} placeholder='0.00' /></label><label>Payment date<input type='date' value={paymentDate} onChange={e => setPaymentDate(e.target.value)} /></label></div><div className='grid2'><label>Payment method<select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value as Payment['method'])}><option>EFT</option><option>Cash</option><option>Other</option></select></label><label>Reference<input value={paymentReference} onChange={e => setPaymentReference(e.target.value)} placeholder='EFT reference' /></label></div><label>Notes<textarea value={paymentNotes} onChange={e => setPaymentNotes(e.target.value)} placeholder='Optional payment notes' /></label><button className='primary wide' onClick={recordPayment}>Record payment</button>{paymentMessage && <div className='notice'>{paymentMessage}</div>}</div><div className='panel statement-doc'><div className='section-title'><span>Payment history</span><small>Every payment is retained and linked to its invoice.</small></div><table className='statement-table'><thead><tr><th>DATE</th><th>INVOICE</th><th>CUSTOMER</th><th>AMOUNT</th><th>METHOD</th><th>REFERENCE</th></tr></thead><tbody>{payments.length ? payments.map(p => <tr key={p.id}><td>{p.date}</td><td>{p.invoiceId}</td><td>{p.pharmacy}</td><td>{money(p.amount)}</td><td>{p.method}</td><td>{p.reference || '—'}</td></tr>) : <tr><td colSpan={6} className='empty'>No payments recorded yet.</td></tr>}</tbody></table></div></section>}

            {tab === 'admin' && <section className='admin-grid' data-print-tab='admin'><AdminCard title='Business profile' subtitle='Add your company details once. They will appear on invoices, delivery notes and statements.'><div className='add-stack'><label>Company logo<input type='file' accept='image/png,image/jpeg,image/webp,image/svg+xml' onChange={e => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 1024 * 1024) { window.alert('Please choose a logo smaller than 1 MB.'); e.target.value = ''; return; } const reader = new FileReader(); reader.onload = () => setBusiness(prev => ({ ...prev, logo: String(reader.result || '') })); reader.readAsDataURL(file); }} /></label>{business.logo && <div className='business-logo-preview'><img src={business.logo} alt='Company logo preview' /><button className='ghost' onClick={() => setBusiness(prev => ({ ...prev, logo: '' }))}>Remove logo</button></div>}<label>Company / trading name<input value={business.name} onChange={e => setBusiness(prev => ({ ...prev, name: e.target.value }))} placeholder='Your company name' /></label><label>Business address<textarea value={business.address} onChange={e => setBusiness(prev => ({ ...prev, address: e.target.value }))} placeholder='Street, suburb, city and postal code' /></label><div className='grid2'><label>VAT number<input value={business.vatNumber} onChange={e => setBusiness(prev => ({ ...prev, vatNumber: e.target.value }))} placeholder='Optional' /></label><label>Contact number<input value={business.phone} onChange={e => setBusiness(prev => ({ ...prev, phone: e.target.value }))} placeholder='Business phone' /></label></div><label>Business email<input type='email' value={business.email} onChange={e => setBusiness(prev => ({ ...prev, email: e.target.value }))} placeholder='name@company.co.za' /></label><label>Tagline / slogan<input value={business.tagline} onChange={e => setBusiness(prev => ({ ...prev, tagline: e.target.value }))} placeholder='Optional slogan' /></label><h3>Banking details (optional)</h3><div className='grid2'><label>Bank name<input value={business.bankName} onChange={e => setBusiness(prev => ({ ...prev, bankName: e.target.value }))} /></label><label>Account holder<input value={business.bankHolder} onChange={e => setBusiness(prev => ({ ...prev, bankHolder: e.target.value }))} /></label></div><div className='grid2'><label>Account number<input value={business.accountNumber} onChange={e => setBusiness(prev => ({ ...prev, accountNumber: e.target.value }))} /></label><label>Branch code<input value={business.branchCode} onChange={e => setBusiness(prev => ({ ...prev, branchCode: e.target.value }))} /></label></div></div></AdminCard><AdminCard title='Products' subtitle='Add products available in invoice dropdowns'><div className='add-row'><input placeholder='Code' value={newProduct.code} onChange={e => setNewProduct({ ...newProduct, code: e.target.value })} /><input placeholder='Product name' value={newProduct.name} onChange={e => setNewProduct({ ...newProduct, name: e.target.value })} /><input placeholder='Price' type='number' value={newProduct.unitPrice} onChange={e => setNewProduct({ ...newProduct, unitPrice: e.target.value })} /><button className='primary' onClick={() => { if (newProduct.code && newProduct.name) { setProducts([...products, { id: crypto.randomUUID(), code: newProduct.code, name: newProduct.name, unitPrice: Number(newProduct.unitPrice || 0) }]); setNewProduct({ code: '', name: '', unitPrice: '' }); } }}>Add</button></div>{products.map(p => <div className='admin-list' key={p.id}><span>{p.code} — {p.name}</span><b>{money(p.unitPrice)}</b><button onClick={() => setProducts(products.filter(x => x.id !== p.id))}><Trash2 size={15} /></button></div>)}</AdminCard><AdminCard title='Pharmacies' subtitle='Manage pharmacy names and automatic addresses'><div className='add-stack'><input placeholder='Pharmacy name' value={newPharmacy.name} onChange={e => setNewPharmacy({ ...newPharmacy, name: e.target.value })} /><textarea placeholder='Address' value={newPharmacy.address} onChange={e => setNewPharmacy({ ...newPharmacy, address: e.target.value })} /><button className='primary' onClick={() => { if (newPharmacy.name) { setPharmacies([...pharmacies, { id: crypto.randomUUID(), name: newPharmacy.name.trim(), address: formatAddress(newPharmacy.address) }]); setNewPharmacy({ name: '', address: '' }); } }}>Add pharmacy</button></div>{pharmacies.map(p => <div className='admin-list' key={p.id}><span>{p.name}</span><button onClick={() => setPharmacies(pharmacies.filter(x => x.id !== p.id))}><Trash2 size={15} /></button></div>)}</AdminCard><AdminCard title='Users' subtitle='Add users for the Autoledger workspace'><div className='add-row'><input placeholder='User name' value={newUser} onChange={e => setNewUser(e.target.value)} /><button className='primary' onClick={() => { if (newUser.trim()) { setUsers([...users, newUser.trim()]); setNewUser(''); } }}>Add user</button></div>{users.map((user, i) => <div className='admin-list' key={i}><span>{user}</span><button onClick={() => setUsers(users.filter((_, index) => index !== i))}><Trash2 size={15} /></button></div>)}</AdminCard><AdminCard title='Reference documents' subtitle='Original layouts supplied for this Autoledger build'><div className='reference-note'>Invoice reference: DOC-20260723-WA0011.pdf</div><div className='reference-note'>Delivery note reference: delivery-note.pdf</div><div className='reference-note'>Statement reference: HARTSWATER.pdf</div></AdminCard></section>}
        </main>
    </div>;
}

function ProductPicker({ item, index, products, onSelect }: { item: InvoiceItem; index: number; products: Product[]; onSelect: (productId: string) => void }) {
    const display = item.code + ' — ' + item.name;
    const [query, setQuery] = useState(display);
    const [open, setOpen] = useState(false);
    useEffect(() => setQuery(display), [display]);
    const filtered = products.filter(p => { const q = query.trim().toLowerCase(); return !q || q === display.toLowerCase() || (p.code + ' ' + p.name).toLowerCase().includes(q); }).slice(0, 8);
    return <div className='product-picker'><input value={query} onFocus={() => setOpen(true)} onChange={e => { setQuery(e.target.value); setOpen(true); }} placeholder='Search product by code or name...' aria-label={'Product ' + (index + 1)} autoComplete='off' />{open && filtered.length > 0 && <div className='product-results' role='listbox'>{filtered.map(product => <button type='button' key={product.id} className='product-result' onMouseDown={e => e.preventDefault()} onClick={() => { onSelect(product.id); setQuery(product.code + ' — ' + product.name); setOpen(false); }}><strong>{product.code}</strong><span>{product.name}</span></button>)}</div>}</div>;
}
function DocumentHeader({ business }: { business: BusinessProfile }) { return <div className='doc-header'><div className='doc-brand'>{business.logo ? <img className='doc-logo-image' src={business.logo} alt={business.name || 'Company logo'} /> : <div className='doc-logo-fallback'>LOGO</div>}<div><strong>{business.name || 'Your Company Name'}</strong>{business.tagline && <small>{business.tagline}</small>}</div></div><div className='doc-address'><b>BUSINESS DETAILS</b><br />{formatAddress(business.address)}<br />{business.vatNumber ? 'VAT: ' + business.vatNumber : ''}<br />{business.phone}<br />{business.email}</div></div>; }
function DocumentFooter({ business }: { business: BusinessProfile }) { return <div className='doc-footer'>{business.tagline || (business.name ? business.name : 'Generated with Autoledger')}</div>; }
function AdminCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) { return <div className='panel admin-card'><h2>{title}</h2><p>{subtitle}</p>{children}</div>; }
export default App;
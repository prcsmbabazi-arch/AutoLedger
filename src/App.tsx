import { useEffect, useId, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { BarChart3, FileText, Truck, ReceiptText, Settings, WalletCards, Plus, Trash2, Printer, Menu, X, CheckCircle2, Users, Package } from 'lucide-react';
import type { Session } from '@supabase/supabase-js';
import { supabase, supabaseConfigured } from './supabase';
import { createPdfBlob, documentArchiveBucket } from './document-archive';

type Product = { id: string; code: string; name: string; unitPrice: number };
type ProductImportRow = Pick<Product, 'code' | 'name' | 'unitPrice'>;
type ProductImportPreview = { fileName: string; rows: ProductImportRow[]; duplicateCount: number; invalidCount: number };
type Pharmacy = { id: string; name: string; address: string; deliveryAddress?: string };
type CustomerImportRow = Pick<Pharmacy, 'name' | 'address' | 'deliveryAddress'>;
type CustomerImportPreview = { fileName: string; rows: CustomerImportRow[]; duplicateCount: number; invalidCount: number };
type InvoiceItem = Product & { quantity: number };
type Payment = { id: string; invoiceId: string; pharmacy: string; amount: number; date: string; method: 'EFT' | 'Cash' | 'Other'; reference: string; notes: string };
type Invoice = { id: string; number: string; date: string; pharmacy: string; items: InvoiceItem[]; vatRate: number; paid: boolean; paidDate?: string };
type BusinessProfile = { name: string; logo: string; address: string; vatNumber: string; phone: string; email: string; tagline: string; bankName: string; bankHolder: string; accountNumber: string; branchCode: string; vatRate: string; nextInvoiceNumber: string };
type CloudStore = { business: BusinessProfile; products: Product[]; pharmacies: Pharmacy[]; invoices: Invoice[]; payments: Payment[] };
type DocumentType = 'invoice' | 'delivery_note';
type DeliveryNoteFields = { deliveryDate: string; deliveryBy: string; address: string; boxes: string; bottles: string; comment: string; receivedName: string; receivedSignature: string; receivedDate: string };
type ArchivedDocument = { id: string; workspace_id: string; document_type: DocumentType; source_id: string; invoice_number: string; customer_name: string; storage_path: string; document_data: DeliveryNoteFields | null; created_at: string };
type PdfArchiveJob = { id: string; documentType: DocumentType; invoice: Invoice; customer?: Pharmacy; business: BusinessProfile; deliveryNote?: DeliveryNoteFields };
type MonthlyAnalytics = { key: string; label: string; invoiced: number; received: number };
type DashboardMetrics = { currentMonthLabel: string; invoicesThisMonth: number; invoicedThisMonth: number; receivedThisMonth: number; outstanding: number; openInvoices: number; months: MonthlyAnalytics[]; maxMonthlyAmount: number; topCustomers: { name: string; amount: number }[]; maxCustomerAmount: number };
const emptyBusinessProfile: BusinessProfile = { name: '', logo: '', address: '', vatNumber: '', phone: '', email: '', tagline: '', bankName: '', bankHolder: '', accountNumber: '', branchCode: '', vatRate: '15', nextInvoiceNumber: '' };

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
const customerImportKey = (name: string) => name.trim().replace(/\s+/g, ' ').toLowerCase();
const productImportKey = (code: string) => code.trim().replace(/\s+/g, '').toLowerCase();
const escapeRegExp = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const parseCsvRows = (source: string): string[][] => {
    const text = source.replace(/^\uFEFF/, '');
    const rows: string[][] = [];
    let row: string[] = [];
    let value = '';
    let quoted = false;
    for (let index = 0; index < text.length; index += 1) {
        const character = text[index];
        if (quoted) {
            if (character === '"' && text[index + 1] === '"') {
                value += '"';
                index += 1;
            } else if (character === '"') {
                quoted = false;
            } else {
                value += character;
            }
        } else if (character === '"' && value.length === 0) {
            quoted = true;
        } else if (character === ',') {
            row.push(value);
            value = '';
        } else if (character === '\r' || character === '\n') {
            row.push(value);
            rows.push(row);
            row = [];
            value = '';
            if (character === '\r' && text[index + 1] === '\n') index += 1;
        } else {
            value += character;
        }
    }
    if (quoted) throw new Error('The CSV has an opening quote without a matching closing quote.');
    if (value.length || row.length) {
        row.push(value);
        rows.push(row);
    }
    return rows;
};
const money = (value: number) => new Intl.NumberFormat('en-ZA', { style: 'currency', currency: 'ZAR' }).format(value);
const today = () => new Date().toISOString().slice(0, 10);
const nextInvoiceNumber = (existing: Invoice[]) => {
    const prefix = String(new Date().getFullYear()).slice(-2);
    const numbers = existing.map(inv => inv.number || inv.id).filter(id => id.startsWith(prefix)).map(id => Number(id.slice(2))).filter(Number.isFinite);
    return prefix + String(numbers.length ? Math.max(...numbers) + 1 : 1).padStart(2, '0');
};
const incrementInvoiceNumber = (value: string) => {
    const match = value.match(/^(.*?)(\d+)$/);
    if (!match) return value;
    return match[1] + String(Number(match[2]) + 1).padStart(match[2].length, '0');
};
const availableInvoiceNumber = (candidate: string, existing: Invoice[]) => {
    const used = new Set(existing.map(invoice => invoice.number || invoice.id));
    let next = candidate;
    for (let attempt = 0; used.has(next) && attempt <= existing.length; attempt += 1) {
        const incremented = incrementInvoiceNumber(next);
        if (incremented === next) return nextInvoiceNumber(existing);
        next = incremented;
    }
    return next;
};
const isCloudStoreSnapshot = (value: unknown): value is CloudStore => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
    const snapshot = value as Record<string, unknown>;
    return Boolean(
        snapshot.business
        && typeof snapshot.business === 'object'
        && Array.isArray(snapshot.products)
        && Array.isArray(snapshot.pharmacies)
        && Array.isArray(snapshot.invoices)
        && Array.isArray(snapshot.payments)
    );
};
const mergeRecoveryStore = (remote: CloudStore, recovery: CloudStore): CloudStore => {
    const pharmacies = remote.pharmacies.map(pharmacy => ({ ...pharmacy }));
    for (const pharmacy of recovery.pharmacies) {
        const idIndex = pharmacies.findIndex(current => current.id === pharmacy.id);
        const index = idIndex >= 0 ? idIndex : pharmacies.findIndex(current => customerImportKey(current.name) === customerImportKey(pharmacy.name));
        if (index >= 0) {
            const existing = pharmacies[index];
            pharmacies[index] = { ...existing, ...pharmacy, id: existing.id };
        } else {
            pharmacies.push(pharmacy);
        }
    }

    const products = remote.products.map(product => ({ ...product }));
    const productIds = new Map<string, string>();
    for (const product of recovery.products) {
        const idIndex = products.findIndex(current => current.id === product.id);
        const index = idIndex >= 0 ? idIndex : products.findIndex(current => productImportKey(current.code) === productImportKey(product.code));
        if (index >= 0) {
            const existing = products[index];
            products[index] = { ...existing, ...product, id: existing.id };
            productIds.set(product.id, existing.id);
        } else {
            products.push(product);
            productIds.set(product.id, product.id);
        }
    }

    const invoices = remote.invoices.map(invoice => ({ ...invoice, items: invoice.items.map(item => ({ ...item })) }));
    const invoiceIds = new Map<string, string>();
    for (const invoice of recovery.invoices) {
        const numberIndex = invoices.findIndex(current => current.number === invoice.number);
        const index = numberIndex >= 0 ? numberIndex : invoices.findIndex(current => current.id === invoice.id);
        const existing = index >= 0 ? invoices[index] : undefined;
        const customer = pharmacies.find(current => customerImportKey(current.name) === customerImportKey(invoice.pharmacy));
        const recoveredInvoice: Invoice = {
            ...invoice,
            id: existing?.id || invoice.id,
            pharmacy: customer?.name || invoice.pharmacy,
            items: invoice.items.map(item => ({
                ...item,
                id: productIds.get(item.id)
                    || products.find(product => productImportKey(product.code) === productImportKey(item.code))?.id
                    || item.id,
            })),
        };
        if (index >= 0) invoices[index] = recoveredInvoice;
        else invoices.push(recoveredInvoice);
        invoiceIds.set(invoice.id, recoveredInvoice.id);
    }

    const payments = remote.payments.map(payment => ({ ...payment }));
    for (const payment of recovery.payments) {
        const invoiceId = invoiceIds.get(payment.invoiceId) || payment.invoiceId;
        const invoice = invoices.find(current => current.id === invoiceId);
        const recoveredPayment = { ...payment, invoiceId, pharmacy: invoice?.pharmacy || payment.pharmacy };
        const index = payments.findIndex(current => current.id === payment.id);
        if (index >= 0) payments[index] = recoveredPayment;
        else payments.push(recoveredPayment);
    }

    const business = { ...remote.business };
    (Object.keys(recovery.business) as (keyof BusinessProfile)[]).forEach(key => {
        if (recovery.business[key]) business[key] = recovery.business[key];
    });
    business.nextInvoiceNumber = availableInvoiceNumber(
        recovery.business.nextInvoiceNumber || remote.business.nextInvoiceNumber || nextInvoiceNumber(invoices),
        invoices,
    );
    return { business, products, pharmacies, invoices, payments };
};
const invoiceAmount = (invoice: Invoice) => invoice.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0) * (1 + invoice.vatRate / 100);
const buildDashboardMetrics = (invoices: Invoice[], payments: Payment[], currentMonth: string): DashboardMetrics => {
    const paidByInvoice = new Map<string, number>();
    for (const payment of payments) {
        paidByInvoice.set(payment.invoiceId, (paidByInvoice.get(payment.invoiceId) || 0) + payment.amount);
    }
    const monthStart = new Date(`${currentMonth}-01T00:00:00.000Z`);
    const months = Array.from({ length: 6 }, (_, index) => {
        const month = new Date(Date.UTC(monthStart.getUTCFullYear(), monthStart.getUTCMonth() - 5 + index, 1));
        const key = month.toISOString().slice(0, 7);
        return {
            key,
            label: month.toLocaleDateString('en-ZA', { month: 'short', year: '2-digit', timeZone: 'UTC' }),
            invoiced: invoices.filter(invoice => invoice.date.slice(0, 7) === key).reduce((sum, invoice) => sum + invoiceAmount(invoice), 0),
            received: payments.filter(payment => payment.date.slice(0, 7) === key).reduce((sum, payment) => sum + payment.amount, 0),
        };
    });
    const customerTotals = new Map<string, number>();
    for (const invoice of invoices) {
        if (invoice.pharmacy) customerTotals.set(invoice.pharmacy, (customerTotals.get(invoice.pharmacy) || 0) + invoiceAmount(invoice));
    }
    const outstandingFor = (invoice: Invoice) => invoice.paid ? 0 : Math.max(0, invoiceAmount(invoice) - (paidByInvoice.get(invoice.id) || 0));
    const topCustomers = [...customerTotals.entries()]
        .map(([name, amount]) => ({ name, amount }))
        .sort((a, b) => b.amount - a.amount)
        .slice(0, 5);
    const currentMonthData = months[months.length - 1];
    const currentMonthDate = new Date(`${currentMonth}-01T00:00:00.000Z`);
    return {
        currentMonthLabel: currentMonthDate.toLocaleDateString('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
        invoicesThisMonth: invoices.filter(invoice => invoice.date.slice(0, 7) === currentMonth).length,
        invoicedThisMonth: currentMonthData.invoiced,
        receivedThisMonth: currentMonthData.received,
        outstanding: invoices.reduce((sum, invoice) => sum + outstandingFor(invoice), 0),
        openInvoices: invoices.filter(invoice => outstandingFor(invoice) > 0.005).length,
        months,
        maxMonthlyAmount: Math.max(1, ...months.flatMap(month => [month.invoiced, month.received])),
        topCustomers,
        maxCustomerAmount: Math.max(1, ...topCustomers.map(customer => customer.amount)),
    };
};
const cloudErrorMessage = (error: unknown) => {
    if (error instanceof Error) return error.message;
    if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string' && error.message.trim()) {
        return error.message;
    }
    return 'Cloud storage is temporarily unavailable. Please try again.';
};
const textValue = (value: unknown) => typeof value === 'string' ? value : '';
const recordValue = (value: unknown): Record<string, unknown> => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};

async function loadArchivedDocuments(workspaceId: string): Promise<ArchivedDocument[]> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { data, error } = await supabase
        .from('archived_documents')
        .select('id, workspace_id, document_type, source_id, invoice_number, customer_name, storage_path, document_data, created_at')
        .eq('workspace_id', workspaceId)
        .order('created_at', { ascending: false });
    if (error) throw error;
    return data || [];
}

async function loadCloudStore(workspaceId: string): Promise<{ name: string; store: CloudStore }> {
    if (!supabase) throw new Error('Supabase is not configured.');
    const { data: workspace, error: workspaceError } = await supabase.from('workspaces').select('name, company').eq('id', workspaceId).single();
    if (workspaceError) throw workspaceError;
    const [customersResult, productsResult, invoicesResult, paymentsResult] = await Promise.all([
        supabase.from('customers').select('*').eq('workspace_id', workspaceId),
        supabase.from('products').select('*').eq('workspace_id', workspaceId),
        supabase.from('invoices').select('*').eq('workspace_id', workspaceId),
        supabase.from('payments').select('*').eq('workspace_id', workspaceId),
    ]);
    if (customersResult.error) throw customersResult.error;
    if (productsResult.error) throw productsResult.error;
    if (invoicesResult.error) throw invoicesResult.error;
    if (paymentsResult.error) throw paymentsResult.error;

    const customers = customersResult.data || [];
    const customerNames = new Map(customers.map(customer => [customer.id, customer.name]));
    const invoices: Invoice[] = (invoicesResult.data || []).map(row => ({
        id: row.id,
        number: row.number,
        date: row.date,
        pharmacy: customerNames.get(row.customer_id) || '',
        items: (Array.isArray(row.items) ? row.items : []).map((value: unknown, index: number) => {
            const line = recordValue(value);
            return {
                id: textValue(line.productId) || textValue(line.product_id) || `${row.id}-${index}`,
                code: textValue(line.code),
                name: textValue(line.description) || textValue(line.name),
                unitPrice: Number(line.unitPrice ?? line.unit_price ?? 0),
                quantity: Number(line.quantity ?? 0),
            };
        }),
        vatRate: Number(row.vat_rate),
        paid: false,
    }));
    const pharmacyByInvoiceId = new Map(invoices.map(invoice => [invoice.id, invoice.pharmacy]));
    const payments: Payment[] = (paymentsResult.data || []).map(row => ({
        id: row.id,
        invoiceId: row.invoice_id,
        pharmacy: pharmacyByInvoiceId.get(row.invoice_id) || '',
        amount: Number(row.amount),
        date: row.date,
        method: row.method === 'Cash' || row.method === 'Other' ? row.method : 'EFT',
        reference: row.reference || '',
        notes: row.notes || '',
    }));
    const rawCompany = recordValue(workspace.company);
    const business: BusinessProfile = {
        ...emptyBusinessProfile,
        name: textValue(rawCompany.name) || textValue(workspace.name),
        logo: textValue(rawCompany.logo) || textValue(rawCompany.logoUri),
        address: textValue(rawCompany.address),
        vatNumber: textValue(rawCompany.vatNumber),
        phone: textValue(rawCompany.phone),
        email: textValue(rawCompany.email),
        tagline: textValue(rawCompany.tagline) || textValue(rawCompany.slogan),
        bankName: textValue(rawCompany.bankName) || textValue(rawCompany.bank),
        bankHolder: textValue(rawCompany.bankHolder),
        accountNumber: textValue(rawCompany.accountNumber),
        branchCode: textValue(rawCompany.branchCode),
        vatRate: textValue(rawCompany.vatRate) || '15',
        nextInvoiceNumber: textValue(rawCompany.nextInvoiceNumber),
    };

    return {
        name: workspace.name,
        store: {
            business,
            pharmacies: customers.map(customer => ({
                id: customer.id,
                name: customer.name,
                address: formatAddress(customer.address || customer.delivery_address || ''),
                deliveryAddress: formatAddress(customer.delivery_address || customer.address || ''),
            })),
            products: (productsResult.data || []).map(product => ({
                id: product.id,
                code: product.code,
                name: product.description,
                unitPrice: Number(product.unit_price),
            })),
            invoices,
            payments,
        },
    };
}

async function syncCloudStore(workspaceId: string, previous: CloudStore, next: CloudStore) {
    const client = supabase;
    if (!client) throw new Error('Supabase is not configured.');

    const syncCollection = async <T extends { id: string }>(
        table: 'customers' | 'products' | 'invoices' | 'payments',
        before: T[],
        after: T[],
        toRow: (item: T) => Record<string, unknown>,
    ) => {
        const oldById = new Map(before.map(item => [item.id, JSON.stringify(item)]));
        const upserts = after
            .filter(item => oldById.get(item.id) !== JSON.stringify(item))
            .map(item => ({ ...toRow(item), workspace_id: workspaceId }));
        if (upserts.length) {
            const { error } = await client.from(table).upsert(upserts, { onConflict: 'workspace_id,id' });
            if (error) throw error;
        }
        const retainedIds = new Set(after.map(item => item.id));
        return before.filter(item => !retainedIds.has(item.id)).map(item => item.id);
    };
    const deleteRows = async (table: 'customers' | 'products' | 'invoices' | 'payments', ids: string[]) => {
        if (!ids.length) return;
        const { error } = await client.from(table).delete().eq('workspace_id', workspaceId).in('id', ids);
        if (error) throw error;
    };

    if (JSON.stringify(previous.business) !== JSON.stringify(next.business)) {
        const { error } = await client.from('workspaces').update({
            company: {
                name: next.business.name,
                logoUri: next.business.logo,
                address: next.business.address,
                vatNumber: next.business.vatNumber,
                phone: next.business.phone,
                email: next.business.email,
                slogan: next.business.tagline,
                bank: next.business.bankName,
                bankHolder: next.business.bankHolder,
                accountNumber: next.business.accountNumber,
                branchCode: next.business.branchCode,
                vatRate: next.business.vatRate || '15',
                nextInvoiceNumber: next.business.nextInvoiceNumber || nextInvoiceNumber(next.invoices),
            },
        }).eq('id', workspaceId);
        if (error) throw error;
    }

    const removedCustomers = await syncCollection('customers', previous.pharmacies, next.pharmacies, pharmacy => ({
        id: pharmacy.id,
        name: pharmacy.name,
        address: pharmacy.address,
        delivery_address: pharmacy.deliveryAddress || pharmacy.address,
    }));
    const removedProducts = await syncCollection('products', previous.products, next.products, product => ({
        id: product.id,
        code: product.code,
        description: product.name,
        unit_price: product.unitPrice,
    }));
    const removedInvoices = await syncCollection('invoices', previous.invoices, next.invoices, invoice => {
        const customer = next.pharmacies.find(pharmacy => pharmacy.name === invoice.pharmacy);
        if (!customer) throw new Error(`The customer for invoice ${invoice.number} is missing.`);
        const subtotal = invoice.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
        const vat = subtotal * invoice.vatRate / 100;
        return {
            id: invoice.id,
            number: invoice.number || invoice.id,
            date: invoice.date,
            customer_id: customer.id,
            items: invoice.items.map(item => ({
                productId: item.id,
                code: item.code,
                description: item.name,
                quantity: item.quantity,
                unitPrice: item.unitPrice,
            })),
            subtotal,
            vat,
            vat_rate: invoice.vatRate,
            total: subtotal + vat,
        };
    });
    const removedPayments = await syncCollection('payments', previous.payments, next.payments, payment => ({
        id: payment.id,
        invoice_id: payment.invoiceId,
        amount: payment.amount,
        date: payment.date,
        method: payment.method,
        reference: payment.reference,
        notes: payment.notes,
    }));
    await deleteRows('payments', removedPayments);
    await deleteRows('invoices', removedInvoices);
    await deleteRows('customers', removedCustomers);
    await deleteRows('products', removedProducts);
}

function App() {
    const [tab, setTab] = useState<'dashboard' | 'invoice' | 'invoices' | 'delivery' | 'statement' | 'payments' | 'documents' | 'customers' | 'products' | 'admin'>('invoice');
    const [mobileNav, setMobileNav] = useState(false);
    const [business, setBusiness] = useState<BusinessProfile>(() => ({ ...emptyBusinessProfile, ...JSON.parse(localStorage.getItem('autobusiness') || '{}') }));
    const [products, setProducts] = useState<Product[]>(() => JSON.parse(localStorage.getItem('autoproducts') || 'null') || defaultProducts);
    const [pharmacies, setPharmacies] = useState<Pharmacy[]>(() => { const saved = JSON.parse(localStorage.getItem('autopharmacies') || 'null') as Pharmacy[] | null; return saved ? saved.map(p => ({ ...p, address: formatAddress(p.address), deliveryAddress: formatAddress(p.deliveryAddress || p.address) })) : defaultPharmacies.map(p => ({ ...p, address: formatAddress(p.address) })); });
    const [invoices, setInvoices] = useState<Invoice[]>(() => {
        const saved = JSON.parse(localStorage.getItem('autoinvoices') || 'null') as Invoice[] | null;
        return saved ? saved.map(invoice => ({ ...invoice, number: invoice.number || invoice.id, vatRate: Number.isFinite(invoice.vatRate) ? invoice.vatRate : 15 })) : [];
    });
    const [payments, setPayments] = useState<Payment[]>(() => JSON.parse(localStorage.getItem('autopayments') || 'null') || []);
    const [invoiceNo, setInvoiceNo] = useState(() => nextInvoiceNumber(JSON.parse(localStorage.getItem('autoinvoices') || 'null') || []));
    const [editingInvoiceId, setEditingInvoiceId] = useState<string | null>(null);
    const [invoiceNoBeforeEdit, setInvoiceNoBeforeEdit] = useState('');
    const [invoiceMode, setInvoiceMode] = useState<'email' | 'manual'>('email');
    const [invoiceSearch, setInvoiceSearch] = useState('');
    const [invoiceListPharmacy, setInvoiceListPharmacy] = useState('all');
    const [invoiceListStatus, setInvoiceListStatus] = useState<'all' | 'outstanding' | 'unpaid' | 'partially-paid' | 'paid'>('all');
    const [invoiceListFrom, setInvoiceListFrom] = useState('');
    const [invoiceListTo, setInvoiceListTo] = useState('');
    const [orderEmail, setOrderEmail] = useState('');
    const [extractMessage, setExtractMessage] = useState('');
    const [date, setDate] = useState(today());
    const [pharmacyId, setPharmacyId] = useState('1');
    const [items, setItems] = useState<InvoiceItem[]>([]);
    const [invoicePreviewExpanded, setInvoicePreviewExpanded] = useState(false);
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
    const [customerImportPreview, setCustomerImportPreview] = useState<CustomerImportPreview | null>(null);
    const [customerImportError, setCustomerImportError] = useState('');
    const [customerImportStatus, setCustomerImportStatus] = useState('');
    const [productImportPreview, setProductImportPreview] = useState<ProductImportPreview | null>(null);
    const [productImportError, setProductImportError] = useState('');
    const [productImportStatus, setProductImportStatus] = useState('');
    const [paymentInvoiceId, setPaymentInvoiceId] = useState('');
    const [paymentAmount, setPaymentAmount] = useState('');
    const [paymentDate, setPaymentDate] = useState(today());
    const [paymentMethod, setPaymentMethod] = useState<Payment['method']>('EFT');
    const [paymentReference, setPaymentReference] = useState('');
    const [paymentNotes, setPaymentNotes] = useState('');
    const [paymentMessage, setPaymentMessage] = useState('');
    const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);
    const [viewingInvoiceId, setViewingInvoiceId] = useState<string | null>(null);
    const [printOptionsOpen, setPrintOptionsOpen] = useState(false);
    const [printOptionsError, setPrintOptionsError] = useState('');
    const [installPrompt, setInstallPrompt] = useState<any>(null);
    const [installMessage, setInstallMessage] = useState('');
    const [session, setSession] = useState<Session | null>(null);
    const [authReady, setAuthReady] = useState(false);
    const [authMode, setAuthMode] = useState<'signIn' | 'signUp'>('signIn');
    const [authEmail, setAuthEmail] = useState('');
    const [authPassword, setAuthPassword] = useState('');
    const [authMessage, setAuthMessage] = useState('');
    const [authBusy, setAuthBusy] = useState(false);
    const [workspaceId, setWorkspaceId] = useState<string | null>(null);
    const [workspaceName, setWorkspaceName] = useState('');
    const [workspaceRole, setWorkspaceRole] = useState<'owner' | 'member' | null>(null);
    const [workspaceNameInput, setWorkspaceNameInput] = useState('');
    const [inviteCodeInput, setInviteCodeInput] = useState('');
    const [newInviteCode, setNewInviteCode] = useState('');
    const [workspaceError, setWorkspaceError] = useState('');
    const [workspaceBusy, setWorkspaceBusy] = useState(false);
    const [workspaceReady, setWorkspaceReady] = useState(false);
    const [workspaceReload, setWorkspaceReload] = useState(0);
    const [cloudReady, setCloudReady] = useState(false);
    const [cloudError, setCloudError] = useState('');
    const [cloudNotice, setCloudNotice] = useState('');
    const [localRecoveryBackup, setLocalRecoveryBackup] = useState<{ workspaceId: string; store: CloudStore } | null>(null);
    const [recoveryBusy, setRecoveryBusy] = useState(false);
    const [archivedDocuments, setArchivedDocuments] = useState<ArchivedDocument[]>([]);
    const [archiveBusy, setArchiveBusy] = useState(false);
    const [archiveError, setArchiveError] = useState('');
    const [archiveMessage, setArchiveMessage] = useState('');
    const [archiveReload, setArchiveReload] = useState(0);
    const [archiveRetry, setArchiveRetry] = useState(0);
    const [pdfArchiveJobs, setPdfArchiveJobs] = useState<PdfArchiveJob[]>([]);
    const [downloadingDocumentId, setDownloadingDocumentId] = useState<string | null>(null);
    const [syncRevision, setSyncRevision] = useState(0);
    const [syncBusy, setSyncBusy] = useState(false);
    const [dataReady, setDataReady] = useState(false);
    const store = useMemo<CloudStore>(() => ({ business, products, pharmacies, invoices, payments }), [business, products, pharmacies, invoices, payments]);
    const latestStore = useRef(store);
    latestStore.current = store;
    const pdfRenderRef = useRef<HTMLDivElement>(null);
    const processingPdfArchiveJob = useRef<string | null>(null);
    const latestWorkspaceId = useRef(workspaceId);
    latestWorkspaceId.current = workspaceId;
    const lastSyncedStore = useRef<CloudStore | null>(null);
    const skipCloudSync = useRef(false);
    const cloudSyncInProgress = useRef(false);

    const applyCloudStore = (next: CloudStore) => {
        setBusiness(next.business);
        setProducts(next.products);
        setPharmacies(next.pharmacies);
        setInvoices(next.invoices);
        setPayments(next.payments);
        if (!editingInvoiceId) {
            setInvoiceNo(availableInvoiceNumber(next.business.nextInvoiceNumber || nextInvoiceNumber(next.invoices), next.invoices));
            setPharmacyId(current => next.pharmacies.some(pharmacy => pharmacy.id === current) ? current : next.pharmacies[0]?.id || '');
        }
    };

    useEffect(() => {
        const handler = (event: Event) => {
            event.preventDefault();
            setInstallPrompt(event);
        };
        window.addEventListener('beforeinstallprompt', handler);
        return () => window.removeEventListener('beforeinstallprompt', handler);
    }, []);

    useEffect(() => {
        if (!supabaseConfigured || !supabase) {
            setAuthReady(true);
            return;
        }
        let active = true;
        const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, currentSession) => {
            if (active) setSession(currentSession);
        });
        supabase.auth.getSession().then(({ data, error }) => {
            if (!active) return;
            if (error) setAuthMessage('Could not restore your sign-in. Please try signing in again.');
            else setSession(data.session);
            setAuthReady(true);
        }).catch(error => {
            console.error('Unable to restore Supabase session', error);
            if (active) {
                setAuthMessage('Could not restore your sign-in. Check your connection and try again.');
                setAuthReady(true);
            }
        });
        return () => {
            active = false;
            subscription.unsubscribe();
        };
    }, []);

    useEffect(() => {
        if (!authReady) return;
        let active = true;
        const client = supabase;
        setWorkspaceReady(false);
        setCloudReady(false);
        setDataReady(false);
        setWorkspaceError('');
        setCloudError('');
        setLocalRecoveryBackup(null);
        lastSyncedStore.current = null;
        if (!client || !session) {
            setWorkspaceId(null);
            setWorkspaceName('');
            setWorkspaceRole(null);
            setWorkspaceReady(true);
            return () => { active = false; };
        }

        const loadMembership = async () => {
            try {
                const { data: membership, error } = await client
                    .from('workspace_memberships')
                    .select('workspace_id, role')
                    .eq('user_id', session.user.id)
                    .maybeSingle();
                if (error) throw error;
                if (!active) return;
                if (!membership) {
                    setWorkspaceId(null);
                    setWorkspaceName('');
                    setWorkspaceRole(null);
                    setWorkspaceReady(true);
                    return;
                }

                const workspaceIdValue = membership.workspace_id as string;
                const remote = await loadCloudStore(workspaceIdValue);
                if (!active) return;
                const recoveryKey = `autoledger.local-backup.${workspaceIdValue}`;
                let recoveryStore: CloudStore | null = null;
                const savedRecovery = localStorage.getItem(recoveryKey);
                if (savedRecovery) {
                    try {
                        const parsed: unknown = JSON.parse(savedRecovery);
                        if (!isCloudStoreSnapshot(parsed)) throw new Error('The saved browser recovery copy has an invalid format.');
                        recoveryStore = parsed;
                    } catch (error) {
                        console.error('Unable to read local Autoledger recovery copy', error);
                        setCloudNotice('A local recovery copy could not be read. It has not been deleted.');
                    }
                }
                const localHasData = Boolean(
                    Object.entries(store.business).some(([key, value]) => key !== 'vatRate' && value.trim())
                    || store.invoices.length
                    || store.payments.length
                    || store.products.some(product => !defaultProducts.some(defaultProduct => defaultProduct.id === product.id && defaultProduct.code === product.code))
                    || store.pharmacies.some(pharmacy => !defaultPharmacies.some(defaultPharmacy => defaultPharmacy.id === pharmacy.id && defaultPharmacy.name === pharmacy.name))
                );
                if (localHasData && JSON.stringify(store) !== JSON.stringify(remote.store)) {
                    recoveryStore = store;
                    localStorage.setItem(recoveryKey, JSON.stringify(store));
                }
                if (recoveryStore && JSON.stringify(recoveryStore) !== JSON.stringify(remote.store)) {
                    setLocalRecoveryBackup({ workspaceId: workspaceIdValue, store: recoveryStore });
                    setCloudNotice('A copy of this browser’s records is available to recover. It has not been mixed into the shared workspace.');
                } else if (recoveryStore) {
                    setLocalRecoveryBackup(null);
                    setCloudNotice('');
                } else if (!savedRecovery) {
                    setLocalRecoveryBackup(null);
                    setCloudNotice('');
                }
                setWorkspaceId(workspaceIdValue);
                setWorkspaceName(remote.name);
                setWorkspaceRole(membership.role === 'owner' ? 'owner' : 'member');
                applyCloudStore(remote.store);
                lastSyncedStore.current = remote.store;
                skipCloudSync.current = true;
                setCloudReady(true);
                setDataReady(true);
                setWorkspaceReady(true);
            } catch (error) {
                console.error('Unable to load shared Autoledger workspace', error);
                if (active) {
                    setWorkspaceError(cloudErrorMessage(error));
                    setWorkspaceReady(true);
                }
            }
        };
        void loadMembership();
        return () => { active = false; };
    }, [session?.user.id, authReady, workspaceReload]);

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
    useEffect(() => localStorage.setItem('autoinvoices', JSON.stringify(invoices)), [invoices]);
    useEffect(() => localStorage.setItem('autopayments', JSON.stringify(payments)), [payments]);
    useEffect(() => localStorage.setItem('autobusiness', JSON.stringify(business)), [business]);

    useEffect(() => {
        if (!cloudReady || !workspaceId || !dataReady) return;
        if (skipCloudSync.current) {
            skipCloudSync.current = false;
            lastSyncedStore.current = store;
            return;
        }
        if (cloudSyncInProgress.current || !lastSyncedStore.current || JSON.stringify(lastSyncedStore.current) === JSON.stringify(store)) return;

        const syncLatestStore = async () => {
            cloudSyncInProgress.current = true;
            setSyncBusy(true);
            try {
                while (
                    latestWorkspaceId.current === workspaceId
                    && lastSyncedStore.current
                    && JSON.stringify(lastSyncedStore.current) !== JSON.stringify(latestStore.current)
                ) {
                    const previous = lastSyncedStore.current;
                    const next = latestStore.current;
                    await syncCloudStore(workspaceId, previous, next);
                    lastSyncedStore.current = next;
                }
                setCloudError('');
            } catch (error) {
                console.error('Unable to sync shared Autoledger data', error);
                setCloudError(cloudErrorMessage(error));
            } finally {
                cloudSyncInProgress.current = false;
                setSyncBusy(false);
            }
        };
        void syncLatestStore();
    }, [store, cloudReady, workspaceId, dataReady, syncRevision]);

    useEffect(() => {
        const client = supabase;
        if (!client || !cloudReady || !workspaceId) return;
        let active = true;
        let refreshTimer: number | undefined;
        let fallbackPoll: number | undefined;
        let refreshInProgress = false;
        const refresh = async () => {
            if (refreshInProgress) {
                if (active) refreshTimer = window.setTimeout(() => { void refresh(); }, 500);
                return;
            }
            if (cloudSyncInProgress.current) {
                if (active) refreshTimer = window.setTimeout(() => { void refresh(); }, 500);
                return;
            }
            if (lastSyncedStore.current && JSON.stringify(latestStore.current) !== JSON.stringify(lastSyncedStore.current)) {
                setSyncRevision(revision => revision + 1);
                return;
            }
            refreshInProgress = true;
            try {
                const remote = await loadCloudStore(workspaceId);
                if (!active) return;
                lastSyncedStore.current = remote.store;
                skipCloudSync.current = true;
                applyCloudStore(remote.store);
                setWorkspaceName(remote.name);
                setCloudError('');
            } catch (error) {
                console.warn('Unable to refresh shared Autoledger data', error);
                if (active) setCloudError('Could not refresh shared data. Check your connection.');
            } finally {
                refreshInProgress = false;
            }
        };
        const queueRefresh = () => {
            if (refreshTimer) window.clearTimeout(refreshTimer);
            refreshTimer = window.setTimeout(() => { void refresh(); }, 250);
        };
        const channel = client.channel(`workspace-${workspaceId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'workspaces', filter: `id=eq.${workspaceId}` }, queueRefresh);
        for (const table of ['customers', 'products', 'invoices', 'payments']) {
            channel.on('postgres_changes', { event: '*', schema: 'public', table, filter: `workspace_id=eq.${workspaceId}` }, queueRefresh);
        }
        channel.subscribe((status, error) => {
            if (!active) return;
            if (status === 'SUBSCRIBED') {
                if (fallbackPoll) window.clearInterval(fallbackPoll);
                fallbackPoll = undefined;
                void refresh();
            } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
                console.warn('Shared workspace realtime subscription failed', status, error);
                setCloudError('Live updates are unavailable. Shared data will refresh automatically every 20 seconds.');
                if (!fallbackPoll) fallbackPoll = window.setInterval(() => { void refresh(); }, 20_000);
            }
        });
        return () => {
            active = false;
            if (refreshTimer) window.clearTimeout(refreshTimer);
            if (fallbackPoll) window.clearInterval(fallbackPoll);
            void client.removeChannel(channel);
        };
    }, [cloudReady, workspaceId]);

    useEffect(() => {
        let active = true;
        if (!cloudReady || !workspaceId) {
            setArchivedDocuments([]);
            return () => { active = false; };
        }
        setArchiveError('');
        void loadArchivedDocuments(workspaceId).then(documents => {
            if (active) setArchivedDocuments(documents);
        }).catch(error => {
            console.error('Unable to load saved Autoledger documents', error);
            if (active) setArchiveError('Could not load saved documents. Apply the document archive setup in Supabase, then retry. ' + cloudErrorMessage(error));
        });
        return () => { active = false; };
    }, [cloudReady, workspaceId, archiveReload]);

    useEffect(() => {
        const client = supabase;
        if (!cloudReady || !workspaceId || !client) return;
        let active = true;
        const channel = client.channel(`document-archive-${workspaceId}`)
            .on('postgres_changes', { event: '*', schema: 'public', table: 'archived_documents', filter: `workspace_id=eq.${workspaceId}` }, () => {
                void loadArchivedDocuments(workspaceId).then(documents => {
                    if (active) setArchivedDocuments(documents);
                }).catch(error => {
                    console.error('Unable to refresh saved Autoledger documents', error);
                    if (active) setArchiveError('Could not refresh saved documents. Use Retry to load them again.');
                });
            });
        channel.subscribe((status, error) => {
            if (active && (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT')) {
                console.warn('Saved document realtime subscription failed', status, error);
                setArchiveError('Live saved-document updates are unavailable. Use Retry to refresh the archive.');
            }
        });
        return () => {
            active = false;
            void client.removeChannel(channel);
        };
    }, [cloudReady, workspaceId]);

    const editingInvoice = invoices.find(invoice => invoice.id === editingInvoiceId);
    const pharmacy = pharmacies.find(p => p.id === pharmacyId) || pharmacies[0];
    const subtotal = useMemo(() => items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0), [items]);
    const configuredVatRate = Number(business.vatRate);
    const validVatRate = business.vatRate.trim() !== '' && Number.isFinite(configuredVatRate) && configuredVatRate >= 0 && configuredVatRate <= 100;
    const vatRate = editingInvoice?.vatRate ?? (validVatRate ? configuredVatRate : 0);
    const tax = subtotal * (vatRate / 100);
    const total = subtotal + tax;
    const totalQty = items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
    const boxes = totalQty / 12;
    const bottles = boxes * 12;
    const effectiveDeliveryBoxes = deliveryBoxes === '' ? String(boxes) : deliveryBoxes;
    const effectiveDeliveryBottles = deliveryBottles === '' ? String(bottles) : deliveryBottles;
    const effectiveDeliveryAddress = deliveryAddress === '' ? formatAddress(pharmacy?.deliveryAddress || pharmacy?.address || '') : formatAddress(deliveryAddress);
    const pharmacyInvoices = useMemo(() => invoices.filter(inv => inv.pharmacy === pharmacy?.name), [invoices, pharmacy?.name]);
    const invoicePaidAmount = (invoiceId: string) => payments.filter(p => p.invoiceId === invoiceId).reduce((sum, p) => sum + p.amount, 0);
    const invoiceOutstanding = (invoice: Invoice) => Math.max(0, invoiceAmount(invoice) - invoicePaidAmount(invoice.id));
    const invoiceStatus = (invoice: Invoice): 'unpaid' | 'partially-paid' | 'paid' => {
        const total = invoiceAmount(invoice);
        const paid = invoicePaidAmount(invoice.id);
        if (invoice.paid || (total > 0 && paid + 0.005 >= total)) return 'paid';
        return paid > 0 ? 'partially-paid' : 'unpaid';
    };
    const filteredInvoices = useMemo(() => {
        const search = invoiceSearch.trim().toLowerCase();
        return invoices.filter(invoice => {
            const matchesSearch = !search || `${invoice.number} ${invoice.pharmacy}`.toLowerCase().includes(search);
            const matchesPharmacy = invoiceListPharmacy === 'all' || invoice.pharmacy === invoiceListPharmacy;
            const matchesStatus = invoiceListStatus === 'all'
                || (invoiceListStatus === 'outstanding' ? invoiceOutstanding(invoice) > 0.005 : invoiceStatus(invoice) === invoiceListStatus);
            const matchesFrom = !invoiceListFrom || invoice.date >= invoiceListFrom;
            const matchesTo = !invoiceListTo || invoice.date <= invoiceListTo;
            return matchesSearch && matchesPharmacy && matchesStatus && matchesFrom && matchesTo;
        }).sort((a, b) => b.date.localeCompare(a.date) || b.number.localeCompare(a.number));
    }, [invoices, payments, invoiceSearch, invoiceListPharmacy, invoiceListStatus, invoiceListFrom, invoiceListTo]);
    const selectedStatementTotal = pharmacyInvoices.reduce((sum, inv) => sum + invoiceAmount(inv), 0);
    const selectedStatementPaid = pharmacyInvoices.reduce((sum, inv) => sum + invoicePaidAmount(inv.id), 0);
    const selectedStatementOutstanding = selectedStatementTotal - selectedStatementPaid;
    const statementAsOf = today();
    const invoiceLastPaymentDate = (invoiceId: string) => {
        const payment = payments.filter(p => p.invoiceId === invoiceId).sort((a, b) => Date.parse(b.date) - Date.parse(a.date))[0];
        return payment?.date || '';
    };
    const currentMonth = today().slice(0, 7);
    const dashboardMetrics = useMemo(() => buildDashboardMetrics(invoices, payments, currentMonth), [invoices, payments, currentMonth]);
    const cloudDataSynced = cloudReady && !syncBusy && Boolean(lastSyncedStore.current) && JSON.stringify(lastSyncedStore.current) === JSON.stringify(store);
    const selectedReceipt = payments.find(payment => payment.id === selectedReceiptId);
    const selectedReceiptInvoice = selectedReceipt ? invoices.find(invoice => invoice.id === selectedReceipt.invoiceId) : undefined;
    const invoiceToView = invoices.find(invoice => invoice.id === viewingInvoiceId);
    const invoiceViewCustomer = invoiceToView ? pharmacies.find(customer => customer.name === invoiceToView.pharmacy) : undefined;
    const deliveryInvoice = invoices.find(invoice => invoice.id === deliveryInvoiceId);
    const deliveryInvoiceCustomer = deliveryInvoice ? pharmacies.find(customer => customer.name === deliveryInvoice.pharmacy) : undefined;
    const pdfJobToRender = pdfArchiveJobs[0];

    useEffect(() => {
        const job = pdfArchiveJobs[0];
        const client = supabase;
        if (!job || !cloudReady || !workspaceId || !client || !cloudDataSynced) return;
        if (processingPdfArchiveJob.current === job.id) return;
        processingPdfArchiveJob.current = job.id;
        const archivePdf = async () => {
            try {
                const element = pdfRenderRef.current;
                if (!element) throw new Error('The PDF document is not ready to render.');
                const pdf = await createPdfBlob(element);
                const storagePath = `${workspaceId}/${job.documentType}/${job.id}.pdf`;
                const { error: uploadError } = await client.storage.from(documentArchiveBucket).upload(storagePath, pdf, { contentType: 'application/pdf', upsert: true });
                if (uploadError) throw uploadError;
                const { data, error } = await client.from('archived_documents').upsert({
                    id: job.id,
                    workspace_id: workspaceId,
                    document_type: job.documentType,
                    source_id: job.invoice.id,
                    invoice_number: job.invoice.number,
                    customer_name: job.invoice.pharmacy,
                    storage_path: storagePath,
                    document_data: job.deliveryNote || null,
                }, { onConflict: 'id' }).select('id, workspace_id, document_type, source_id, invoice_number, customer_name, storage_path, document_data, created_at').single();
                if (error) throw error;
                setArchivedDocuments(current => [data, ...current.filter(document => document.storage_path !== storagePath)]);
                setPdfArchiveJobs(current => current.filter(queued => queued.id !== job.id));
                setArchiveBusy(pdfArchiveJobs.length > 1);
                setArchiveError('');
                setArchiveMessage((job.documentType === 'invoice' ? 'Invoice ' : 'Delivery note for invoice ') + job.invoice.number + ' saved as a PDF in Saved Documents.');
            } catch (error) {
                console.error('Unable to save Autoledger PDF archive', error);
                setArchiveBusy(false);
                setArchiveMessage('');
                setArchiveError('Could not save this PDF to Saved Documents. Use Retry after checking your connection and Supabase setup. ' + cloudErrorMessage(error));
            } finally {
                processingPdfArchiveJob.current = null;
            }
        };
        void archivePdf();
    }, [pdfArchiveJobs, cloudReady, workspaceId, cloudDataSynced, archiveRetry]);

    const extractOrder = () => {
        const source = orderEmail.trim().replace(/\u00a0/g, ' ');
        if (!source) { setExtractMessage('Paste the order email first.'); return; }
        const normalized = source.toLowerCase();
        const matched = pharmacies.find(p => normalized.includes(p.name.toLowerCase())) || pharmacies.find(p => normalized.includes(p.name.toLowerCase().replace(' pharmacy', '')));
        if (matched) setPharmacyId(matched.id);
        const extracted: InvoiceItem[] = [];
        products.forEach(product => {
            const terms = [product.code.trim(), product.name.trim()].filter(Boolean).map(escapeRegExp).join('|');
            if (!terms) return;
            const patterns = [
                new RegExp('(?:' + terms + ')\\s*(?:x|×|:|=|-)?\\s*(\\d+(?:\\.\\d+)?)', 'i'),
                new RegExp('(\\d+(?:\\.\\d+)?)\\s*(?:x|boxes?|units?|qty)?\\s*(?:of\\s*)?(?:' + terms + ')', 'i'),
            ];
            let quantity = 0;
            for (const pattern of patterns) { const match = source.match(pattern); if (match) { quantity = Number(match[1]); break; } }
            if (quantity > 0) extracted.push({ ...product, quantity });
        });
        const orderedCodes = Array.from(source.matchAll(/(?:^|[\s,;])([a-z0-9][a-z0-9._/-]*)\s*(?:x|×|:|=)\s*(\d+(?:\.\d+)?)(?=$|[\s,;.!?])/gi), match => match[1]);
        const missingCodes = Array.from(new Set(orderedCodes.filter(code => !products.some(product => productImportKey(product.code) === productImportKey(code)))));
        if (extracted.length) {
            setItems(extracted);
            setInvoicePreviewExpanded(true);
            const customerStatus = matched ? ' Customer identified.' : ' Select the customer below.';
            const missingStatus = missingCodes.length ? ' Unmatched product code(s): ' + missingCodes.join(', ') + '. Add them in Admin > Products.' : '';
            setExtractMessage('Invoice draft ready with ' + extracted.length + ' product' + (extracted.length === 1 ? '.' : 's.') + customerStatus + ' Review the invoice preview, then save it to create the delivery note.' + missingStatus);
        } else if (missingCodes.length) {
            setExtractMessage('No saved product matches ' + missingCodes.join(', ') + '. Add the code(s) in Admin > Products, then extract again. The current draft was left unchanged.');
        } else {
            setExtractMessage('No saved products matched the order. Use the exact product code or name from Admin > Products, or use Manual entry. The current draft was left unchanged.');
        }
    };
    const addItem = () => { if (products[0]) setItems(prev => [...prev, { ...products[0], quantity: 1 }]); };
    const updateItemProduct = (index: number, productId: string) => { const product = products.find(p => p.id === productId); if (product) setItems(prev => prev.map((item, i) => i === index ? { ...product, quantity: item.quantity } : item)); };
    const applyInvoiceToDelivery = (invoice: Invoice) => {
        const matched = pharmacies.find(p => p.name === invoice.pharmacy);
        setDeliveryInvoiceId(invoice.id);
        if (matched) { setPharmacyId(matched.id); setDeliveryAddress(formatAddress(matched.deliveryAddress || matched.address)); }
        setDeliveryDate(invoice.date);
        const quantity = invoice.items.reduce((sum, item) => sum + Number(item.quantity || 0), 0);
        setDeliveryBoxes(String(quantity / 12));
        setDeliveryBottles(String(quantity));
    };
    const editInvoice = (invoice: Invoice) => {
        const customer = pharmacies.find(item => item.name === invoice.pharmacy);
        if (!customer) {
            setCloudError(`The customer for invoice ${invoice.number} is missing, so this invoice cannot be edited.`);
            return;
        }
        if (!editingInvoiceId) setInvoiceNoBeforeEdit(invoiceNo);
        setEditingInvoiceId(invoice.id);
        setInvoiceNo(invoice.number);
        setDate(invoice.date);
        setPharmacyId(customer.id);
        setItems(invoice.items.map(item => ({ ...item })));
        setInvoiceMode('manual');
        setOrderEmail('');
        setExtractMessage('');
        setInvoicePreviewExpanded(false);
        setCloudError('');
        setTab('invoice');
    };
    const cancelInvoiceEdit = () => {
        setEditingInvoiceId(null);
        setInvoiceNo(invoiceNoBeforeEdit || availableInvoiceNumber(business.nextInvoiceNumber || nextInvoiceNumber(invoices), invoices));
        setInvoiceNoBeforeEdit('');
        setDate(today());
        setPharmacyId(pharmacies[0]?.id || '');
        setItems([]);
        setInvoiceMode('email');
        setOrderEmail('');
        setExtractMessage('');
        setInvoicePreviewExpanded(false);
        setCloudError('');
        setTab('invoices');
    };
    const startNewInvoice = () => {
        setEditingInvoiceId(null);
        setInvoiceNoBeforeEdit('');
        setInvoiceNo(availableInvoiceNumber(business.nextInvoiceNumber || nextInvoiceNumber(invoices), invoices));
        setDate(today());
        setPharmacyId(pharmacies[0]?.id || '');
        setItems([]);
        setInvoiceMode('email');
        setOrderEmail('');
        setExtractMessage('');
        setInvoicePreviewExpanded(false);
        setCloudError('');
        setTab('invoice');
    };
    const saveInvoice = () => {
        if (!cloudReady || !workspaceId) { setCloudError('Sign in and open your shared workspace before saving invoices.'); return; }
        if (!editingInvoice && !validVatRate) { setCloudError('Set a VAT rate between 0% and 100% in the business profile before saving.'); return; }
        if (editingInvoice && !pharmacies.some(customer => customer.id === pharmacyId)) {
            setCloudError('The selected customer is no longer available. Cancel editing and choose a current customer.');
            return;
        }
        if (!pharmacy) { setCloudError('Choose a customer before saving the invoice.'); return; }
        if (!items.length) { setCloudError('Add or extract at least one product before saving the invoice.'); return; }
        if (editingInvoiceId && !editingInvoice) {
            setCloudError('This invoice is no longer available in the shared workspace. Return to the invoice register and try again.');
            return;
        }
        if (invoices.some(invoice => invoice.number === invoiceNo && invoice.id !== editingInvoiceId)) {
            const nextNumber = availableInvoiceNumber(incrementInvoiceNumber(invoiceNo), invoices);
            setInvoiceNo(nextNumber);
            setBusiness(prev => ({ ...prev, nextInvoiceNumber: nextNumber }));
            setCloudError(`Invoice ${invoiceNo} was already used on another device. The next available number is ${nextNumber}; review it before saving.`);
            return;
        }
        if (editingInvoice && invoicePaidAmount(editingInvoice.id) > total + 0.005) {
            setCloudError(`This invoice cannot be reduced below its recorded payments of ${money(invoicePaidAmount(editingInvoice.id))}.`);
            return;
        }
        const recordedPayments = editingInvoice ? invoicePaidAmount(editingInvoice.id) : 0;
        const remainsPaid = editingInvoice && recordedPayments > 0
            ? recordedPayments + 0.005 >= total
            : editingInvoice?.paid ?? false;
        const invoice: Invoice = {
            id: editingInvoice?.id || crypto.randomUUID(),
            number: invoiceNo,
            date,
            pharmacy: pharmacy.name,
            items: items.map(item => ({ ...item })),
            vatRate,
            paid: remainsPaid,
            ...(remainsPaid && editingInvoice?.paidDate ? { paidDate: editingInvoice.paidDate } : {}),
        };
        const saved = editingInvoice ? invoices.map(existing => existing.id === invoice.id ? invoice : existing) : [invoice, ...invoices];
        const nextNumber = availableInvoiceNumber(incrementInvoiceNumber(invoiceNo), saved);
        setInvoices(saved);
        setInvoicePreviewExpanded(false);
        setCloudError('');
        setArchiveError('');
        setArchiveMessage(editingInvoice ? 'Invoice updated. Saving a new PDF copy to Saved Documents…' : 'Invoice saved. Creating a PDF copy for Saved Documents…');
        setArchiveBusy(true);
        setPdfArchiveJobs(prev => [...prev, { id: crypto.randomUUID(), documentType: 'invoice', invoice, customer: pharmacy, business: { ...business } }]);
        if (editingInvoice) {
            const draftNumber = availableInvoiceNumber(invoiceNoBeforeEdit || business.nextInvoiceNumber || nextNumber, saved);
            setEditingInvoiceId(null);
            setInvoiceNoBeforeEdit('');
            setInvoiceNo(draftNumber);
            setDate(today());
            setPharmacyId(pharmacies[0]?.id || '');
            setItems([]);
            setInvoiceMode('email');
            setOrderEmail('');
            setExtractMessage('');
            setTab('invoices');
            return;
        }
        setInvoiceNo(nextNumber);
        setBusiness(prev => ({ ...prev, nextInvoiceNumber: nextNumber }));
        applyInvoiceToDelivery(invoice);
        setTab('delivery');
    };
    const selectDeliveryInvoice = (id: string) => {
        const invoice = invoices.find(inv => inv.id === id);
        if (!invoice) return;
        applyInvoiceToDelivery(invoice);
        const savedNote = archivedDocuments.find(document => document.document_type === 'delivery_note' && document.source_id === invoice.id)?.document_data;
        if (savedNote) {
            setDeliveryDate(savedNote.deliveryDate);
            setDeliveryBy(savedNote.deliveryBy);
            setDeliveryAddress(savedNote.address);
            setDeliveryBoxes(savedNote.boxes);
            setDeliveryBottles(savedNote.bottles);
            setDeliveryComment(savedNote.comment);
            setReceivedName(savedNote.receivedName);
            setReceivedSignature(savedNote.receivedSignature);
            setReceivedDate(savedNote.receivedDate);
        } else {
            setDeliveryBy('Mr. Rogers');
            setDeliveryComment('');
            setReceivedName('');
            setReceivedSignature('');
            setReceivedDate('');
        }
        setArchiveError('');
        setArchiveMessage('');
    };
    const saveDeliveryNote = () => {
        if (!cloudReady || !workspaceId) {
            setArchiveError('Sign in and open your shared workspace before saving delivery notes.');
            return;
        }
        if (!deliveryInvoice) {
            setArchiveError('Select a saved invoice before saving its delivery note.');
            return;
        }
        const note: DeliveryNoteFields = {
            deliveryDate,
            deliveryBy,
            address: effectiveDeliveryAddress,
            boxes: effectiveDeliveryBoxes,
            bottles: effectiveDeliveryBottles,
            comment: deliveryComment,
            receivedName,
            receivedSignature,
            receivedDate,
        };
        setArchiveError('');
        setArchiveMessage('Saving the editable delivery note and PDF copy…');
        setArchiveBusy(true);
        setPdfArchiveJobs(prev => [...prev, {
            id: crypto.randomUUID(),
            documentType: 'delivery_note',
            invoice: deliveryInvoice,
            customer: deliveryInvoiceCustomer,
            business: { ...business },
            deliveryNote: note,
        }]);
    };
    const downloadArchivedDocument = async (archive: ArchivedDocument) => {
        if (!supabase) return;
        setDownloadingDocumentId(archive.id);
        setArchiveError('');
        try {
            const { data, error } = await supabase.storage.from(documentArchiveBucket).createSignedUrl(archive.storage_path, 60);
            if (error) throw error;
            const link = document.createElement('a');
            link.href = data.signedUrl;
            link.download = `${archive.document_type === 'invoice' ? 'Invoice' : 'Delivery-Note'}-${archive.invoice_number}.pdf`;
            link.rel = 'noopener';
            link.click();
        } catch (error) {
            console.error('Unable to download saved Autoledger document', error);
            setArchiveError('Could not download this saved document. ' + cloudErrorMessage(error));
        } finally {
            setDownloadingDocumentId(null);
        }
    };
    const retryDocumentArchive = () => {
        setArchiveError('');
        setArchiveMessage('');
        setArchiveReload(revision => revision + 1);
        if (pdfArchiveJobs.length) {
            setArchiveBusy(true);
            setArchiveMessage('Retrying the saved-document archive…');
            setArchiveRetry(revision => revision + 1);
        }
    };
    const recordPayment = () => {
        if (!cloudReady || !workspaceId) { setPaymentMessage('Sign in and open your shared workspace before recording payments.'); return; }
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
        setSelectedReceiptId(payment.id);
        setPaymentAmount(''); setPaymentReference(''); setPaymentNotes('');
        setPaymentMessage('Payment recorded: ' + money(amount) + '. A receipt is ready below after the payment syncs.');
    };
    const openPaymentForInvoice = (invoice: Invoice) => {
        const outstanding = invoiceOutstanding(invoice);
        if (invoiceStatus(invoice) === 'paid' || outstanding <= 0.005) return;
        setPaymentInvoiceId(invoice.id);
        setPaymentAmount(outstanding.toFixed(2));
        setPaymentDate(today());
        setPaymentReference('');
        setPaymentNotes('');
        setPaymentMessage('');
        setSelectedReceiptId(null);
        setTab('payments');
    };
    const viewOutstandingInvoices = () => {
        setInvoiceSearch('');
        setInvoiceListPharmacy('all');
        setInvoiceListStatus('outstanding');
        setInvoiceListFrom('');
        setInvoiceListTo('');
        setTab('invoices');
    };
    const readCustomerCsv = async (event: ChangeEvent<HTMLInputElement>) => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        setCustomerImportPreview(null);
        setCustomerImportError('');
        setCustomerImportStatus('');
        try {
            const rows = parseCsvRows(await file.text());
            const headerIndex = rows.findIndex(row => row.some(value => value.trim()));
            if (headerIndex < 0) throw new Error('The selected CSV is empty.');
            const headers = rows[headerIndex].map(value => value.trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
            const nameColumn = headers.findIndex(header => ['name', 'customer', 'customername', 'customercompany', 'customerorcompany', 'company', 'companyname', 'accountname'].includes(header));
            if (nameColumn < 0) throw new Error('Add a column named Customer Name, Company Name, or Name, then choose the CSV again.');
            const addressColumn = headers.findIndex(header => ['address', 'address1', 'billingaddress', 'streetaddress'].includes(header));
            const deliveryColumn = headers.findIndex(header => ['deliveryaddress', 'delivery'].includes(header));
            const existingNames = new Set(pharmacies.map(customer => customerImportKey(customer.name)));
            const seenNames = new Set<string>();
            const importedRows: CustomerImportRow[] = [];
            let duplicateCount = 0;
            let invalidCount = 0;

            rows.slice(headerIndex + 1).forEach(row => {
                if (!row.some(value => value.trim())) return;
                const name = (row[nameColumn] || '').trim();
                if (!name) {
                    invalidCount += 1;
                    return;
                }
                const key = customerImportKey(name);
                if (existingNames.has(key) || seenNames.has(key)) {
                    duplicateCount += 1;
                    return;
                }
                seenNames.add(key);
                const address = addressColumn >= 0 ? (row[addressColumn] || '').trim() : '';
                const deliveryAddress = deliveryColumn >= 0 ? (row[deliveryColumn] || '').trim() : '';
                importedRows.push({ name, address, deliveryAddress: deliveryAddress || address });
            });

            setCustomerImportPreview({ fileName: file.name, rows: importedRows, duplicateCount, invalidCount });
            if (!importedRows.length) setCustomerImportStatus('No new valid customers were found in this file.');
        } catch (error) {
            setCustomerImportError(error instanceof Error ? error.message : 'Could not read this CSV. Check the file and try again.');
        }
    };
    const downloadCustomerCsvTemplate = () => {
        const template = 'customer_name,address,delivery_address\r\n"Acme Trading","1 Main Street, Cape Town","Warehouse gate, 1 Main Street"\r\n';
        const url = URL.createObjectURL(new Blob([template], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'autoledger-customers-template.csv';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
    };
    const importCustomerRows = () => {
        if (!customerImportPreview) return;
        const existingNames = new Set(pharmacies.map(customer => customerImportKey(customer.name)));
        const newCustomers = customerImportPreview.rows
            .filter(customer => !existingNames.has(customerImportKey(customer.name)))
            .map(customer => ({ ...customer, id: crypto.randomUUID() }));
        if (!newCustomers.length) {
            setCustomerImportStatus('No new customers to import. Existing customer data was not changed.');
        } else {
            setPharmacies(current => {
                const currentNames = new Set(current.map(customer => customerImportKey(customer.name)));
                const additions = newCustomers.filter(customer => !currentNames.has(customerImportKey(customer.name)));
                return [...current, ...additions];
            });
            setCustomerImportStatus(`Imported ${newCustomers.length} customer${newCustomers.length === 1 ? '' : 's'}. They are now available in the customer selectors.`);
        }
        setCustomerImportPreview(null);
    };
    const readProductCsv = async (event: ChangeEvent<HTMLInputElement>) => {
        const input = event.currentTarget;
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        setProductImportPreview(null);
        setProductImportError('');
        setProductImportStatus('');
        try {
            const rows = parseCsvRows(await file.text());
            const headerIndex = rows.findIndex(row => row.some(value => value.trim()));
            if (headerIndex < 0) throw new Error('The selected CSV is empty.');
            const headers = rows[headerIndex].map(value => value.trim().toLowerCase().replace(/[^a-z0-9]/g, ''));
            const codeColumn = headers.findIndex(header => ['code', 'sku', 'productcode', 'itemcode'].includes(header));
            const nameColumn = headers.findIndex(header => ['name', 'product', 'productname', 'item', 'itemname', 'description'].includes(header));
            const priceColumn = headers.findIndex(header => ['price', 'unitprice', 'sellingprice', 'unitcost'].includes(header));
            if (codeColumn < 0 || nameColumn < 0 || priceColumn < 0) {
                throw new Error('Add columns for Product Code, Product Name, and Unit Price, then choose the CSV again.');
            }
            const existingCodes = new Set(products.map(product => productImportKey(product.code)));
            const seenCodes = new Set<string>();
            const importedRows: ProductImportRow[] = [];
            let duplicateCount = 0;
            let invalidCount = 0;

            rows.slice(headerIndex + 1).forEach(row => {
                if (!row.some(value => value.trim())) return;
                const code = (row[codeColumn] || '').trim();
                const name = (row[nameColumn] || '').trim();
                const rawPrice = (row[priceColumn] || '').trim();
                const unitPrice = Number(rawPrice);
                if (!code || !name || !rawPrice || !Number.isFinite(unitPrice) || unitPrice < 0) {
                    invalidCount += 1;
                    return;
                }
                const key = productImportKey(code);
                if (existingCodes.has(key) || seenCodes.has(key)) {
                    duplicateCount += 1;
                    return;
                }
                seenCodes.add(key);
                importedRows.push({ code, name, unitPrice });
            });

            setProductImportPreview({ fileName: file.name, rows: importedRows, duplicateCount, invalidCount });
            if (!importedRows.length) setProductImportStatus('No new valid products were found in this file.');
        } catch (error) {
            setProductImportError(error instanceof Error ? error.message : 'Could not read this CSV. Check the file and try again.');
        }
    };
    const downloadProductCsvTemplate = () => {
        const template = 'product_code,product_name,unit_price\r\n"DEMO-01","Example product",100.00\r\n';
        const url = URL.createObjectURL(new Blob([template], { type: 'text/csv;charset=utf-8' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = 'autoledger-products-template.csv';
        link.click();
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
    };
    const importProductRows = () => {
        if (!productImportPreview) return;
        const existingCodes = new Set(products.map(product => productImportKey(product.code)));
        const newProducts = productImportPreview.rows
            .filter(product => !existingCodes.has(productImportKey(product.code)))
            .map(product => ({ ...product, id: crypto.randomUUID() }));
        if (!newProducts.length) {
            setProductImportStatus('No new products to import. Existing product data was not changed.');
        } else {
            setProducts(current => {
                const currentCodes = new Set(current.map(product => productImportKey(product.code)));
                const additions = newProducts.filter(product => !currentCodes.has(productImportKey(product.code)));
                return [...current, ...additions];
            });
            setProductImportStatus(`Imported ${newProducts.length} product${newProducts.length === 1 ? '' : 's'}. They are now available in the invoice product picker and order-email extraction.`);
        }
        setProductImportPreview(null);
    };
    const submitAuth = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!supabase) { setAuthMessage('Supabase is not configured for this website.'); return; }
        setAuthBusy(true);
        setAuthMessage('');
        try {
            const result = authMode === 'signUp'
                ? await supabase.auth.signUp({ email: authEmail.trim(), password: authPassword })
                : await supabase.auth.signInWithPassword({ email: authEmail.trim(), password: authPassword });
            if (result.error) throw result.error;
            if (authMode === 'signUp' && !result.data.session) {
                setAuthMessage('Check your email to confirm your account, then sign in here.');
            }
        } catch (error) {
            console.error('Unable to authenticate Autoledger account', error);
            setAuthMessage(cloudErrorMessage(error));
        } finally {
            setAuthBusy(false);
        }
    };
    const signOut = async () => {
        if (!supabase) return;
        if (workspaceId && !cloudDataSynced) {
            try {
                const recoveryKey = `autoledger.local-backup.${workspaceId}`;
                const recoveryStore = localRecoveryBackup?.workspaceId === workspaceId
                    ? mergeRecoveryStore(store, localRecoveryBackup.store)
                    : store;
                localStorage.setItem(recoveryKey, JSON.stringify(recoveryStore));
            } catch (error) {
                console.error('Unable to preserve unsynced Autoledger records before sign out', error);
                setCloudError('Your latest changes could not be backed up on this device. Stay signed in and retry syncing before signing out.');
                return;
            }
        }
        setCloudReady(false);
        setDataReady(false);
        setWorkspaceReady(false);
        lastSyncedStore.current = null;
        const { error } = await supabase.auth.signOut();
        if (error) {
            console.error('Unable to sign out Autoledger account', error);
            setCloudError('Could not sign out. Please check your connection and try again.');
            setWorkspaceReload(revision => revision + 1);
            return;
        }
        ['autobusiness', 'autoproducts', 'autopharmacies', 'autousers', 'autoinvoices', 'autopayments'].forEach(key => localStorage.removeItem(key));
        setLocalRecoveryBackup(null);
        setBusiness(emptyBusinessProfile);
        setProducts(defaultProducts);
        setPharmacies(defaultPharmacies.map(pharmacy => ({ ...pharmacy, address: formatAddress(pharmacy.address) })));
        setInvoices([]);
        setPayments([]);
        setItems([]);
        setInvoicePreviewExpanded(false);
        setOrderEmail('');
        setExtractMessage('');
        setPharmacyId(defaultPharmacies[0].id);
        setDeliveryInvoiceId('');
        setDeliveryAddress('');
        setDeliveryComment('');
        setReceivedName('');
        setReceivedSignature('');
        setPaymentInvoiceId('');
        setPaymentAmount('');
        setPaymentReference('');
        setPaymentNotes('');
        setPaymentMessage('');
        setSelectedReceiptId(null);
        setWorkspaceId(null);
        setWorkspaceName('');
        setWorkspaceRole(null);
        setWorkspaceReady(true);
    };
    const restoreLocalRecoveryBackup = async () => {
        const recovery = localRecoveryBackup;
        if (!recovery || !cloudReady || !workspaceId || recovery.workspaceId !== workspaceId || recoveryBusy) return;
        setRecoveryBusy(true);
        setSyncBusy(true);
        setCloudError('');
        try {
            const merged = mergeRecoveryStore(store, recovery.store);
            await syncCloudStore(workspaceId, store, merged);
            localStorage.removeItem(`autoledger.local-backup.${workspaceId}`);
            lastSyncedStore.current = merged;
            skipCloudSync.current = true;
            applyCloudStore(merged);
            setLocalRecoveryBackup(null);
            setCloudNotice('The browser recovery copy has been merged into the shared workspace. Existing cloud-only records were kept.');
        } catch (error) {
            console.error('Unable to restore local Autoledger recovery copy', error);
            setCloudError('Could not restore the browser recovery copy: ' + cloudErrorMessage(error));
        } finally {
            setRecoveryBusy(false);
            setSyncBusy(false);
        }
    };
    const createWorkspace = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!supabase) return;
        const name = workspaceNameInput.trim() || business.name.trim();
        if (!name) { setWorkspaceError('Enter your business name to create a workspace.'); return; }
        let created = false;
        setWorkspaceBusy(true);
        setWorkspaceError('');
        try {
            const { data: newWorkspaceId, error } = await supabase.rpc('create_workspace', { workspace_name: name });
            if (error) throw error;
            if (!newWorkspaceId) throw new Error('The workspace was created without returning an ID.');
            created = true;
            const initialStore: CloudStore = {
                ...store,
                business: { ...business, name, nextInvoiceNumber: business.nextInvoiceNumber || nextInvoiceNumber(invoices) },
            };
            const blankStore: CloudStore = { business: emptyBusinessProfile, products: [], pharmacies: [], invoices: [], payments: [] };
            await syncCloudStore(newWorkspaceId, blankStore, initialStore);
            setBusiness(initialStore.business);
            setCloudNotice('');
        } catch (error) {
            console.error('Unable to create or initialize Autoledger workspace', error);
            setWorkspaceError(cloudErrorMessage(error));
        } finally {
            setWorkspaceBusy(false);
            if (created) setWorkspaceReload(revision => revision + 1);
        }
    };
    const joinWorkspace = async (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (!supabase) return;
        if (!inviteCodeInput.trim()) { setWorkspaceError('Enter the invite code from your workspace owner.'); return; }
        setWorkspaceBusy(true);
        setWorkspaceError('');
        try {
            const { error } = await supabase.rpc('join_workspace_with_code', { invite_code: inviteCodeInput.trim() });
            if (error) throw error;
            setInviteCodeInput('');
            setWorkspaceReload(revision => revision + 1);
        } catch (error) {
            console.error('Unable to join Autoledger workspace', error);
            setWorkspaceError(cloudErrorMessage(error));
        } finally {
            setWorkspaceBusy(false);
        }
    };
    const createWorkspaceInvite = async () => {
        if (!supabase || !workspaceId || workspaceRole !== 'owner') return;
        setWorkspaceBusy(true);
        setCloudError('');
        try {
            const { data, error } = await supabase.rpc('create_workspace_invite', { target_workspace: workspaceId });
            if (error) throw error;
            if (!data) throw new Error('The invite code could not be created.');
            setNewInviteCode(data);
            try {
                await navigator.clipboard.writeText(data);
                setCloudNotice('Invite code copied. Share it with your teammate within 7 days.');
            } catch {
                setCloudNotice('Invite code created. Copy it below and share it with your teammate within 7 days.');
            }
        } catch (error) {
            console.error('Unable to create Autoledger workspace invite', error);
            setCloudError(cloudErrorMessage(error));
        } finally {
            setWorkspaceBusy(false);
        }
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
        const cleanup = () => {
            document.body.classList.remove('printing');
            document.querySelectorAll('.workspace[data-print-tab], .admin-grid[data-print-tab]').forEach(el => {
                (el as HTMLElement).style.display = '';
            });
        };
        window.addEventListener('afterprint', cleanup, { once: true });
        void requestPrint();
    };
    const requestPrint = async () => {
        if (window.autoledgerDesktop?.isDesktop && window.autoledgerDesktop.print) {
            const result = await window.autoledgerDesktop.print();
            if (!result.success) console.warn('Printing was cancelled or failed:', result.failureReason);
            return;
        }
        window.print();
    };
    const printPaymentReceipt = () => {
        if (!selectedReceipt) return;
        const cleanup = () => document.body.classList.remove('printing-receipt');
        document.body.classList.add('printing-receipt');
        window.addEventListener('afterprint', cleanup, { once: true });
        void requestPrint();
    };
    const printSavedInvoice = () => {
        if (!invoiceToView) return;
        const cleanup = () => document.body.classList.remove('printing-saved-invoice');
        document.body.classList.add('printing-saved-invoice');
        window.addEventListener('afterprint', cleanup, { once: true });
        void requestPrint();
    };
    const openPrintOptions = () => {
        setPrintOptionsError('');
        setPrintOptionsOpen(true);
    };
    const printDeliveryDocuments = (selection: 'both' | 'invoice' | 'delivery') => {
        if (selection !== 'delivery' && !deliveryInvoice) {
            setPrintOptionsError('Select a saved invoice before printing invoice documents.');
            return;
        }
        const printClasses = ['printing-documents', 'printing-both', 'printing-invoice', 'printing-delivery'];
        document.body.classList.remove(...printClasses);
        document.body.classList.add('printing-documents', `printing-${selection}`);
        setPrintOptionsOpen(false);
        const cleanup = () => document.body.classList.remove('printing-documents', `printing-${selection}`);
        window.addEventListener('afterprint', cleanup, { once: true });
        void requestPrint();
    };

    const nav = [
        { key: 'dashboard', label: 'Dashboard', icon: BarChart3 },
        { key: 'invoices', label: 'Invoices', icon: FileText },
        { key: 'customers', label: 'Customers', icon: Users },
        { key: 'products', label: 'Products', icon: Package },
        { key: 'delivery', label: 'Delivery Note', icon: Truck },
        { key: 'statement', label: 'Statement', icon: ReceiptText },
        { key: 'payments', label: 'Payments', icon: WalletCards },
        { key: 'documents', label: 'Saved Documents', icon: FileText },
        { key: 'admin', label: 'Admin Panel', icon: Settings },
    ] as const;

    if (!supabaseConfigured || !supabase) {
        return <main className='auth-page'><section className='auth-card'><div className='auth-brand'><span>A</span><strong>Autoledger</strong></div><h1>Cloud setup required</h1><p>Autoledger uses the same Supabase project as the mobile app. Add the public project URL and publishable key to this website's environment as <code>EXPO_PUBLIC_SUPABASE_URL</code> and <code>EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY</code>, then restart the site.</p></section></main>;
    }
    if (!authReady || !workspaceReady || (session && workspaceId && !dataReady)) {
        return <main className='auth-page'><section className='auth-card'><div className='auth-brand'><span>A</span><strong>Autoledger</strong></div><p>Connecting to your shared workspace…</p></section></main>;
    }
    if (!session) {
        return <main className='auth-page'><section className='auth-card'>
            <div className='auth-brand'><span>A</span><strong>Autoledger</strong></div>
            <h1>{authMode === 'signIn' ? 'Sign in' : 'Create your account'}</h1>
            <p>Sign in with the same account you use in Autoledger mobile to access the same company data.</p>
            <form className='auth-form' onSubmit={submitAuth}>
                <label>Email address<input type='email' autoComplete='email' required value={authEmail} onChange={event => setAuthEmail(event.target.value)} placeholder='you@example.com' /></label>
                <label>Password<input type='password' autoComplete={authMode === 'signIn' ? 'current-password' : 'new-password'} minLength={6} required value={authPassword} onChange={event => setAuthPassword(event.target.value)} placeholder='At least 6 characters' /></label>
                {authMessage && <div className='auth-error' role='status'>{authMessage}</div>}
                <button className='primary wide' disabled={authBusy}>{authBusy ? 'Please wait…' : authMode === 'signIn' ? 'Sign in' : 'Create account'}</button>
            </form>
            <button className='auth-link' onClick={() => { setAuthMode(mode => mode === 'signIn' ? 'signUp' : 'signIn'); setAuthMessage(''); }}>
                {authMode === 'signIn' ? 'New to Autoledger? Create an account' : 'Already registered? Sign in'}
            </button>
        </section></main>;
    }
    if (!workspaceId) {
        return <main className='auth-page'><section className='auth-card'>
            <div className='auth-brand'><span>A</span><strong>Autoledger</strong></div>
            <h1>Shared company workspace</h1>
            <p>Signed in as <strong>{session.user.email || 'your account'}</strong>. Create a new company workspace or join an existing one using its owner's invite code.</p>
            {workspaceError && <div className='auth-error' role='alert'>{workspaceError}<button className='auth-link' onClick={() => setWorkspaceReload(revision => revision + 1)}>Try again</button></div>}
            <form className='auth-form' onSubmit={createWorkspace}>
                <label>Business / workspace name<input required value={workspaceNameInput} onChange={event => setWorkspaceNameInput(event.target.value)} placeholder={business.name || 'Your company name'} /></label>
                <small>Creating a workspace imports this browser's saved data. Existing mobile workspace data will appear automatically when you sign in with its account.</small>
                <button className='primary wide' disabled={workspaceBusy}>{workspaceBusy ? 'Please wait…' : 'Create workspace'}</button>
            </form>
            <form className='auth-form auth-divider' onSubmit={joinWorkspace}>
                <label>Join your team<input value={inviteCodeInput} onChange={event => setInviteCodeInput(event.target.value)} placeholder='Invite code from the workspace owner' /></label>
                <button className='install-btn wide' disabled={workspaceBusy || !inviteCodeInput.trim()}>Join workspace</button>
            </form>
            <button className='auth-link' onClick={signOut}>Sign out</button>
        </section></main>;
    }

    return <div className='app-shell'>
        <aside className={'sidebar ' + (mobileNav ? 'open' : '')}>
            <div className='brand'><div className='logo-fallback'>{business.logo ? <img src={business.logo} alt='' /> : 'A'}</div><div><strong>Autoledger</strong><span>{business.name || 'Business workspace'}</span></div><button className='close-nav' onClick={() => setMobileNav(false)}><X size={20} /></button></div>
            <nav>{nav.map(({ key, label, icon: Icon }) => <button key={key} className={tab === key || (key === 'invoices' && tab === 'invoice') ? 'active' : ''} onClick={() => { setTab(key); setMobileNav(false); }}><Icon size={19} />{label}</button>)}</nav>
            <div className='sidebar-foot'>{business.tagline || 'Your business documents, made simple.'}</div>
        </aside>
        <main>
            <header className='topbar'><button className='menu-btn' onClick={() => setMobileNav(true)}><Menu size={22} /></button><div><h1>{tab === 'dashboard' ? 'Business Dashboard' : tab === 'delivery' ? 'Delivery Note Workspace' : tab === 'statement' ? 'Statement Centre' : tab === 'payments' ? 'Payment Centre' : tab === 'invoices' || tab === 'invoice' ? 'Invoices' : tab === 'customers' ? 'Customers' : tab === 'products' ? 'Products' : tab === 'documents' ? 'Saved Documents' : tab === 'admin' ? 'Admin Panel' : 'Invoice Workspace'}</h1><p>{workspaceName} · {session.user.email}</p></div><div className='topbar-actions'><button className='install-btn' disabled={recoveryBusy} onClick={signOut}>Sign out</button>{!window.autoledgerDesktop?.isDesktop && <button className='install-btn' onClick={installAutoledger}>Install Autoledger</button>}{tab !== 'dashboard' && tab !== 'documents' && <button className='print-btn' onClick={tab === 'delivery' ? openPrintOptions : printDoc}><Printer size={17} /> Print</button>}</div></header>
            {cloudNotice && <div className='cloud-status cloud-notice' role='status'>
                <span>{cloudNotice}</span>
                {localRecoveryBackup?.workspaceId === workspaceId && <div className='cloud-recovery-actions'>
                    <button type='button' className='primary' disabled={recoveryBusy || syncBusy} onClick={restoreLocalRecoveryBackup}>{recoveryBusy ? 'Restoring…' : 'Restore browser backup'}</button>
                    <small>This merges the browser copy with cloud records, keeping cloud-only records. Matching records use the browser copy.</small>
                </div>}
            </div>}
            {cloudError && <div className='cloud-status cloud-error' role='alert'>{cloudError}<button onClick={() => setSyncRevision(revision => revision + 1)}>Retry sync</button></div>}
            {!cloudError && cloudReady && <div className='cloud-status' role='status'>{syncBusy ? 'Syncing changes to your shared workspace…' : `Connected to ${workspaceName}. Changes sync across your team.`}</div>}
            {installMessage && <div className='install-message' role='status'>{installMessage}</div>}
            {(archiveBusy || archiveMessage || archiveError) && <div className={'cloud-status ' + (archiveError ? 'cloud-error' : 'cloud-notice')} role={archiveError ? 'alert' : 'status'}>
                <span>{archiveError || archiveMessage || 'Preparing saved document…'}</span>
                {(archiveError || (pdfArchiveJobs.length > 0 && !archiveBusy)) && <button type='button' onClick={retryDocumentArchive}>Retry document archive</button>}
                {pdfArchiveJobs.length > 0 && <small>{pdfArchiveJobs.length} document{pdfArchiveJobs.length === 1 ? '' : 's'} waiting to archive.</small>}
            </div>}

            {tab === 'dashboard' && <DashboardView metrics={dashboardMetrics} onViewInvoices={viewOutstandingInvoices} />}

            {tab === 'invoices' && <section className='workspace invoice-register-wrap' data-print-tab='invoices'>
                <div className='invoice-register-filters'>
                    <label>Search<input value={invoiceSearch} onChange={event => setInvoiceSearch(event.target.value)} placeholder='Invoice no. or pharmacy' /></label>
                    <label>Pharmacy<select value={invoiceListPharmacy} onChange={event => setInvoiceListPharmacy(event.target.value)}><option value='all'>All</option>{pharmacies.map(customer => <option key={customer.id} value={customer.name}>{customer.name}</option>)}</select></label>
                    <label>Status<select value={invoiceListStatus} onChange={event => {
                        const value = event.target.value;
                        if (value === 'all' || value === 'outstanding' || value === 'unpaid' || value === 'partially-paid' || value === 'paid') setInvoiceListStatus(value);
                    }}><option value='all'>All</option><option value='outstanding'>Outstanding</option><option value='unpaid'>Unpaid</option><option value='partially-paid'>Partially paid</option><option value='paid'>Paid</option></select></label>
                    <label>From<input type='date' value={invoiceListFrom} onChange={event => setInvoiceListFrom(event.target.value)} /></label>
                    <label>To<input type='date' value={invoiceListTo} onChange={event => setInvoiceListTo(event.target.value)} /></label>
                </div>
                <div className='panel invoice-register-panel'>
                    <div className='archive-toolbar'><span>{filteredInvoices.length} invoice{filteredInvoices.length === 1 ? '' : 's'} shown</span><div className='invoice-register-toolbar-actions'><button type='button' className='primary' onClick={startNewInvoice}><Plus size={16} /> Create invoice</button><button type='button' className='ghost' onClick={() => { setInvoiceSearch(''); setInvoiceListPharmacy('all'); setInvoiceListStatus('all'); setInvoiceListFrom(''); setInvoiceListTo(''); }}>Clear filters</button></div></div>
                    <div className='archive-table-wrap'><table className='statement-table invoice-register-table'>
                        <thead><tr><th>INVOICE</th><th>PHARMACY</th><th>DATE</th><th>TOTAL</th><th>PAID</th><th>OUTSTANDING</th><th>STATUS</th><th className='invoice-register-actions'>ACTIONS</th></tr></thead>
                        <tbody>{filteredInvoices.length ? filteredInvoices.map(invoice => {
                            const status = invoiceStatus(invoice);
                            return <tr key={invoice.id}>
                                <td><button type='button' className='invoice-number-action' onClick={() => setViewingInvoiceId(invoice.id)}>{invoice.number}</button></td>
                                <td>{invoice.pharmacy}</td>
                                <td>{invoice.date.replace(/-/g, '/')}</td>
                                <td>{money(invoiceAmount(invoice))}</td>
                                <td>{money(invoicePaidAmount(invoice.id))}</td>
                                <td>{money(invoiceOutstanding(invoice))}</td>
                                <td><span className={'invoice-status ' + status}>{status === 'partially-paid' ? 'Partially paid' : status === 'paid' ? 'Paid' : 'Unpaid'}</span></td>
                                <td className='invoice-register-actions'><div className='invoice-row-actions'><button type='button' className='receipt-action' onClick={() => editInvoice(invoice)}>Edit</button><button type='button' className='receipt-action' onClick={() => setViewingInvoiceId(invoice.id)}>View / Print</button>{status !== 'paid' && invoiceOutstanding(invoice) > 0.005 && <button type='button' className='receipt-action' onClick={() => openPaymentForInvoice(invoice)}>Record payment</button>}</div></td>
                            </tr>;
                        }) : <tr><td colSpan={8} className='empty'>{invoices.length ? 'No invoices match these filters.' : 'No invoices have synced to this workspace yet.'}</td></tr>}</tbody>
                    </table></div>
                </div>
            </section>}

            {tab === 'invoice' && <section className={'workspace split' + (invoicePreviewExpanded ? ' invoice-preview-expanded' : '')} data-print-tab='invoice'><div className='panel form-panel'>
                <div className='section-title'><span>{editingInvoice ? 'Edit invoice' : 'Create invoice'}</span><small>{editingInvoice ? 'Update the saved invoice. Its VAT rate and payment history are preserved.' : 'Paste the customer order first, or switch to manual entry.'}</small></div>
                {!editingInvoice && <div className='mode-switch'><button className={invoiceMode === 'email' ? 'mode-active' : ''} onClick={() => setInvoiceMode('email')}>1. Paste order email</button><button className={invoiceMode === 'manual' ? 'mode-active' : ''} onClick={() => setInvoiceMode('manual')}>2. Manual entry</button></div>}
                {invoiceMode === 'email' && <div className='order-extract-card'><strong>Main workflow: extract order from email</strong><p>Paste the full customer order email. Autoledger looks for a saved customer name, product codes or names, and quantities. The order becomes a draft for review; it is saved only when you click Save invoice.</p><textarea value={orderEmail} onChange={e => setOrderEmail(e.target.value)} placeholder={'Paste order email here...\nExample: Customer company name\nHIG01 x 3\nDRP01 x 2'} /><button className='primary wide' onClick={extractOrder}>Extract order &amp; preview invoice</button>{extractMessage && <div className='extract-message'>{extractMessage}</div>}</div>}
                <div className={invoiceMode === 'manual' ? '' : 'manual-secondary'}><div className='section-title secondary-title'><span>Invoice details</span><small>{invoiceMode === 'manual' ? 'Manual entry mode' : 'Review extracted details below'}</small></div>
                    <div className='grid2'><label>Invoice number<input value={invoiceNo} readOnly /></label><label>Date<input type='date' value={date} readOnly={!editingInvoice} onChange={event => setDate(event.target.value)} /></label></div>
                    <CustomerPicker customers={pharmacies} value={pharmacyId} onSelect={setPharmacyId} />
                    <div className='address-box'><strong>NAME & ADDRESS</strong><pre>{pharmacy?.name + '\n' + formatAddress(pharmacy?.address || '')}</pre></div>
                    <div className='items-head'><strong>Products</strong><button className='ghost' onClick={addItem}><Plus size={16} /> Add product</button></div>
                    <div className='items-list'>{items.map((item, index) => <div className='item-row' key={index}><ProductPicker item={item} index={index} products={products} onSelect={productId => updateItemProduct(index, productId)} /><input type='number' min='1' value={item.quantity} onChange={e => setItems(prev => prev.map((x, i) => i === index ? { ...x, quantity: Number(e.target.value) } : x))} /><span>{money(item.quantity * item.unitPrice)}</span><button aria-label='Remove item' className='icon-danger' onClick={() => setItems(prev => prev.filter((_, i) => i !== index))}><Trash2 size={16} /></button></div>)}</div>
                    <div className='totals'><span>Subtotal <b>{money(subtotal)}</b></span><span>VAT ({vatRate}%) <b>{money(tax)}</b></span><strong>Total <b>{money(total)}</b></strong></div>{editingInvoice && <button type='button' className='ghost wide' onClick={cancelInvoiceEdit}>Cancel edit</button>}<button className='primary wide' onClick={saveInvoice}>{editingInvoice ? 'Save changes' : 'Save invoice & generate delivery note'}</button>
                </div></div><div className='panel preview-panel invoice-preview exact-invoice'>
                    {invoicePreviewExpanded && <div className='invoice-preview-toolbar'><div><strong>Invoice draft preview</strong><small>Review this invoice before saving. It has not been issued yet.</small>{extractMessage && <small role='status'>{extractMessage}</small>}</div><button type='button' className='ghost' onClick={() => setInvoicePreviewExpanded(false)}>Back to edit</button><button type='button' className='primary' onClick={saveInvoice}>{editingInvoice ? 'Save changes' : 'Save invoice &amp; generate delivery note'}</button></div>}
                    <div className='invoice-top-grid'><div className='invoice-company'>{business.logo && <img className='invoice-business-logo' src={business.logo} alt={business.name || 'Company logo'} />}<br />{business.name || 'Your Company Name'}<br />{formatAddress(business.address)}<br />{business.vatNumber ? 'VAT No: ' + business.vatNumber : ''}<br />{business.phone}<br />{business.email}</div><div className='invoice-doc-meta'><h2>Copy Tax Invoice</h2><div><span>Date</span><b>{date}</b></div><div><span>Page</span><b>1</b></div><div><span>Document No</span><b>{invoiceNo}</b></div></div></div><div className='invoice-customer-grid'><div className='invoice-customer'>{pharmacy?.name}<br /><span className='preline'>{formatAddress(pharmacy?.address || '')}</span></div><div className='invoice-deliver'><strong>Deliver to</strong><br />{pharmacy?.name}<br /><span className='preline'>{formatAddress(pharmacy?.address || '')}</span></div></div><div className='invoice-account-box'><div className='invoice-account-row'><span>Account</span><span>Your Reference</span><span>Tax Exempt</span><span>Tax Reference</span><span>Sales Code</span></div><div className='invoice-account-row values'><span>{pharmacy?.name.slice(0, 12).toUpperCase() || 'ACCOUNT'}</span><span>{pharmacy?.name.toUpperCase() || 'CUSTOMER REF'}</span><span>N</span><span>{invoiceNo}</span><span>Exclusive</span></div></div><table className='exact-invoice-table'><thead><tr><th>Code</th><th>Description</th><th>Quantity</th><th>Unit</th><th>Unit Price</th><th>Disc%</th><th>Tax</th><th>Nett Price</th></tr></thead><tbody>{items.map((item, i) => <tr key={i}><td>{item.code}</td><td>{item.name}</td><td>{item.quantity.toFixed(2)}</td><td></td><td>{item.unitPrice.toFixed(2)}</td><td>0.00%</td><td>{vatRate.toFixed(2)}%</td><td>{(item.quantity * item.unitPrice).toFixed(2)}</td></tr>)}</tbody></table><div className='invoice-bottom exact-bottom'><div className='bank-box'><strong>{business.bankName || 'Bank details'}</strong><br />{business.bankHolder ? 'Account holder: ' + business.bankHolder : ''}<br />{business.accountNumber ? 'Account no.: ' + business.accountNumber : ''}<br />{business.branchCode ? 'Branch code: ' + business.branchCode : ''}<br /><br />Received in good order<div className='invoice-receipt-signature'><span>Signed</span><span>Date</span></div><div className='invoice-copyright'>{business.name ? '© ' + business.name : 'Generated with Autoledger'}</div></div><div className='invoice-totals-box'><div>Sub Total <b>{subtotal.toFixed(2)}</b></div><div>Discount @ <b>0.00</b></div><div>Amount Excl Tax <b>{subtotal.toFixed(2)}</b></div><div>Tax <b>{tax.toFixed(2)}</b></div><div className='grand-total'>Total <b>{total.toFixed(2)}</b></div></div></div></div></section>}

            {tab === 'delivery' && <section className='workspace split' data-print-tab='delivery'>
                <div className='panel form-panel'>
                    <div className='section-title'><span>Delivery note controls</span><small>Automatically generated from a saved invoice, then editable before printing.</small></div>
                    <label>Source invoice<select value={deliveryInvoiceId} onChange={e => selectDeliveryInvoice(e.target.value)}><option value=''>Select a saved invoice</option>{invoices.map(inv => <option key={inv.id} value={inv.id}>{inv.number} — {inv.pharmacy} — {inv.date}</option>)}</select></label>
                    <div className='grid2'><label>Delivery date<input type='date' value={deliveryDate} onChange={e => setDeliveryDate(e.target.value)} /></label><label>Delivery by<input value={deliveryBy} onChange={e => setDeliveryBy(e.target.value)} /></label></div>
                    <CustomerPicker customers={pharmacies} value={pharmacyId} onSelect={id => { setPharmacyId(id); const customer = pharmacies.find(item => item.id === id); if (customer) setDeliveryAddress(formatAddress(customer.deliveryAddress || customer.address)); }} />
                    <label>Delivery address<textarea value={effectiveDeliveryAddress} onChange={e => setDeliveryAddress(e.target.value)} /></label>
                    <div className='grid2'><label>Boxes<input type='number' value={effectiveDeliveryBoxes} onChange={e => setDeliveryBoxes(e.target.value)} /></label><label>Bottles<input type='number' value={effectiveDeliveryBottles} onChange={e => setDeliveryBottles(e.target.value)} /></label></div>
                    <label>Comment<textarea value={deliveryComment} onChange={e => setDeliveryComment(e.target.value)} placeholder='Add a delivery comment' /></label>
                    <div className='grid2'><label>Received name<input value={receivedName} onChange={e => setReceivedName(e.target.value)} /></label><label>Signature<input value={receivedSignature} onChange={e => setReceivedSignature(e.target.value)} /></label></div>
                    <label>Received date<input type='date' value={receivedDate} onChange={e => setReceivedDate(e.target.value)} /></label>
                    <div className='notice'><CheckCircle2 size={18} /> {deliveryInvoiceId ? 'Linked to invoice ' + (invoices.find(inv => inv.id === deliveryInvoiceId)?.number || deliveryInvoiceId) + '. Changes here affect the delivery note only.' : 'Choose a saved invoice above to auto-fill this delivery note.'}</div>
                    {deliveryInvoiceId && <button type='button' className='ghost view-linked-invoice' onClick={() => setViewingInvoiceId(deliveryInvoiceId)}>View linked invoice {invoices.find(invoice => invoice.id === deliveryInvoiceId)?.number || ''}</button>}
                    <button type='button' className='primary wide' disabled={!deliveryInvoice} onClick={saveDeliveryNote}>Save delivery note &amp; PDF copy</button>
                    <button className='primary wide' onClick={openPrintOptions}><Printer size={17} /> Print options</button>
                </div>
                <DeliveryNoteDocument business={business} deliveryDate={deliveryDate} deliveryBy={deliveryBy} customerName={pharmacy?.name || ''} address={effectiveDeliveryAddress} boxes={effectiveDeliveryBoxes} bottles={effectiveDeliveryBottles} comment={deliveryComment} receivedName={receivedName} receivedSignature={receivedSignature} receivedDate={receivedDate} className='panel delivery-preview delivery-document' />
            </section>}

            {tab === 'statement' && <section className='workspace statement-wrap' data-print-tab='statement'>
                <div className='statement-toolbar'>
                    <CustomerPicker customers={pharmacies} value={pharmacyId} onSelect={setPharmacyId} />
                    <div className='statement-summary-mini'><span>Invoices <b>{pharmacyInvoices.length}</b></span><span>Outstanding <b>{money(selectedStatementOutstanding)}</b></span></div>
                    <button className='primary' onClick={printDoc}><Printer size={17} /> Print statement</button>
                </div>
                <div className='panel statement-doc'>
                    <DocumentHeader business={business} />
                    <div className='statement-top-strip'><div className='statement-pharmacy'>{pharmacy?.name}</div></div>
                    <div className='statement-title'>STATEMENT FOR {pharmacy?.name}</div>
                    <table className='statement-table'><thead><tr><th>DATE</th><th>INVOICE NO.</th><th>AMOUNT (R)</th><th>PAID (R)</th><th>PAY DATE</th></tr></thead><tbody>{pharmacyInvoices.length ? pharmacyInvoices.slice(0, 100).map(inv => {
            const amount = invoiceAmount(inv);
            const paid = invoicePaidAmount(inv.id);
            const payDate = invoiceLastPaymentDate(inv.id);
            return <tr key={inv.id} className={paid + 0.005 >= amount ? 'paid-row' : 'unpaid-row'}><td>{inv.date.replace(/-/g, '/')}</td><td>{inv.number}</td><td>{money(amount)}</td><td>{money(paid)}</td><td>{payDate ? payDate.replace(/-/g, '/') : ''}</td></tr>;
                    }) : <tr><td colSpan={5} className='empty'>No invoices saved yet for this customer.</td></tr>}</tbody></table>
                    <div className='statement-summary-row'><span>TOTAL OUTSTANDING AMOUNT:</span><b>{money(selectedStatementOutstanding)}</b><span>AS AT</span><b>{statementAsOf.replace(/-/g, '/')}</b></div>
                    <div className='statement-banking'><div className='banking-head'>BANKING DETAILS:</div>{business.bankName && <div className='banking-row'><span>BANK NAME:</span><strong>{business.bankName}</strong></div>}{business.bankHolder && <div className='banking-row'><span>BANK HOLDER:</span><strong>{business.bankHolder}</strong></div>}{business.accountNumber && <div className='banking-row'><span>ACC NUMBER:</span><strong>{business.accountNumber}</strong></div>}{business.branchCode && <div className='banking-row'><span>BRANCH CODE:</span><strong>{business.branchCode}</strong></div>}</div>
                    <DocumentFooter business={business} />
                </div>
            </section>}

            {tab === 'payments' && <>
                <section className='workspace split' data-print-tab='payments'>
                    <div className='panel form-panel'>
                        <div className='section-title'><span>Record customer payment</span><small>Partial and full payments update invoices and statements automatically.</small></div>
                        <label>Invoice<select value={paymentInvoiceId} onChange={e => { setPaymentInvoiceId(e.target.value); const inv = invoices.find(x => x.id === e.target.value); if (inv) setPaymentAmount(invoiceOutstanding(inv).toFixed(2)); }}>
                            {invoices.map(inv => <option key={inv.id} value={inv.id}>{inv.number} — {inv.pharmacy} — {money(invoiceOutstanding(inv))} outstanding</option>)}
                        </select></label>
                        {paymentInvoiceId && (() => { const inv = invoices.find(x => x.id === paymentInvoiceId); return inv ? <div className='payment-balance-card'><span>Invoice total <b>{money(invoiceAmount(inv))}</b></span><span>Already paid <b>{money(invoicePaidAmount(inv.id))}</b></span><span>Outstanding <b>{money(invoiceOutstanding(inv))}</b></span></div> : null; })()}
                        <div className='grid2'><label>Amount received<input type='number' min='0.01' step='0.01' value={paymentAmount} onChange={e => setPaymentAmount(e.target.value)} placeholder='0.00' /><small className='payment-amount-hint'>Enter the amount actually received. Adjust the prefilled balance if this is a partial payment.</small></label><label>Payment date<input type='date' value={paymentDate} onChange={e => setPaymentDate(e.target.value)} /></label></div>
                        <div className='grid2'><label>Payment method<select value={paymentMethod} onChange={e => setPaymentMethod(e.target.value as Payment['method'])}><option>EFT</option><option>Cash</option><option>Other</option></select></label><label>Reference<input value={paymentReference} onChange={e => setPaymentReference(e.target.value)} placeholder='EFT reference' /></label></div>
                        <label>Notes<textarea value={paymentNotes} onChange={e => setPaymentNotes(e.target.value)} placeholder='Optional payment notes' /></label>
                        <button className='primary wide' onClick={recordPayment}>Record payment</button>
                        {paymentMessage && <div className='notice'>{paymentMessage}</div>}
                    </div>
                    <div className='panel statement-doc'>
                        <div className='section-title'><span>Payment history</span><small>Every payment is retained and linked to its invoice.</small></div>
                        <table className='statement-table'><thead><tr><th>DATE</th><th>INVOICE</th><th>CUSTOMER</th><th>AMOUNT</th><th>METHOD</th><th>REFERENCE</th><th>RECEIPT</th></tr></thead>
                            <tbody>{payments.length ? payments.map(payment => <tr key={payment.id}>
                                <td>{payment.date}</td>
                                <td>{invoices.find(invoice => invoice.id === payment.invoiceId)?.number || payment.invoiceId}</td>
                                <td>{payment.pharmacy}</td><td>{money(payment.amount)}</td><td>{payment.method}</td><td>{payment.reference || '—'}</td>
                                <td><button type='button' className='receipt-action' onClick={() => setSelectedReceiptId(payment.id)}>View</button></td>
                            </tr>) : <tr><td colSpan={7} className='empty'>No payments recorded yet.</td></tr>}</tbody>
                        </table>
                    </div>
                </section>
                {selectedReceipt && <PaymentReceipt business={business} payment={selectedReceipt} invoice={selectedReceiptInvoice} canPrint={cloudDataSynced} onPrint={printPaymentReceipt} />}
            </>}

            {tab === 'documents' && <section className='workspace archive-wrap' data-print-tab='documents'>
                <div className='panel statement-doc'>
                    <div className='section-title'><span>Saved Documents</span><small>Cloud-saved PDF copies and editable delivery-note details.</small></div>
                    <p className='archive-intro'>Invoices created from now on are archived automatically. Save a delivery note from its page to keep its PDF and delivery details. Existing documents are not backfilled.</p>
                    <div className='archive-toolbar'><span>{archivedDocuments.length} saved document{archivedDocuments.length === 1 ? '' : 's'}</span><button type='button' className='ghost' onClick={() => setArchiveReload(revision => revision + 1)}>Refresh</button></div>
                    <div className='archive-table-wrap'><table className='statement-table archive-table'>
                        <thead><tr><th>DOCUMENT</th><th>CUSTOMER</th><th>INVOICE</th><th>SAVED</th><th></th></tr></thead>
                        <tbody>{archivedDocuments.length ? archivedDocuments.map(document => <tr key={document.id}>
                            <td>{document.document_type === 'invoice' ? 'Invoice PDF' : 'Delivery note PDF'}</td>
                            <td>{document.customer_name}</td>
                            <td>{document.invoice_number}</td>
                            <td>{new Date(document.created_at).toLocaleString()}</td>
                            <td><button type='button' className='receipt-action' disabled={downloadingDocumentId === document.id} onClick={() => void downloadArchivedDocument(document)}>{downloadingDocumentId === document.id ? 'Preparing…' : 'Download PDF'}</button></td>
                        </tr>) : <tr><td colSpan={5} className='empty'>No saved documents yet. New invoices and saved delivery notes will appear here.</td></tr>}</tbody>
                    </table></div>
                </div>
            </section>}

            {(tab === 'admin' || tab === 'customers' || tab === 'products') && <section className={'admin-grid' + (tab === 'admin' ? '' : ' admin-grid-single')} data-print-tab={tab}>
                {tab === 'admin' && <AdminCard title='Business profile' subtitle='Add your company details once. They will appear on invoices, delivery notes and statements.'>
                    <div className='add-stack'>
                        <label>Company logo<input type='file' accept='image/png,image/jpeg,image/webp,image/svg+xml' onChange={e => { const file = e.target.files?.[0]; if (!file) return; if (file.size > 1024 * 1024) { window.alert('Please choose a logo smaller than 1 MB.'); e.target.value = ''; return; } const reader = new FileReader(); reader.onload = () => setBusiness(prev => ({ ...prev, logo: String(reader.result || '') })); reader.readAsDataURL(file); }} /></label>
                        {business.logo && <div className='business-logo-preview'><img src={business.logo} alt='Company logo preview' /><button className='ghost' onClick={() => setBusiness(prev => ({ ...prev, logo: '' }))}>Remove logo</button></div>}
                        <label>Company / trading name<input value={business.name} onChange={e => setBusiness(prev => ({ ...prev, name: e.target.value }))} placeholder='Your company name' /></label>
                        <label>Business address<textarea value={business.address} onChange={e => setBusiness(prev => ({ ...prev, address: e.target.value }))} placeholder='Street, suburb, city and postal code' /></label>
                        <div className='grid2'><label>VAT number<input value={business.vatNumber} onChange={e => setBusiness(prev => ({ ...prev, vatNumber: e.target.value }))} placeholder='Optional' /></label><label>Contact number<input value={business.phone} onChange={e => setBusiness(prev => ({ ...prev, phone: e.target.value }))} placeholder='Business phone' /></label></div>
                        <label>Business email<input type='email' value={business.email} onChange={e => setBusiness(prev => ({ ...prev, email: e.target.value }))} placeholder='name@company.co.za' /></label>
                        <label>Tagline / slogan<input value={business.tagline} onChange={e => setBusiness(prev => ({ ...prev, tagline: e.target.value }))} placeholder='Optional slogan' /></label>
                        <label>VAT rate (%)<input type='number' min='0' max='100' step='0.01' value={business.vatRate} onChange={e => setBusiness(prev => ({ ...prev, vatRate: e.target.value }))} /></label>
                        <h3>Banking details (optional)</h3>
                        <div className='grid2'><label>Bank name<input value={business.bankName} onChange={e => setBusiness(prev => ({ ...prev, bankName: e.target.value }))} /></label><label>Account holder<input value={business.bankHolder} onChange={e => setBusiness(prev => ({ ...prev, bankHolder: e.target.value }))} /></label></div>
                        <div className='grid2'><label>Account number<input value={business.accountNumber} onChange={e => setBusiness(prev => ({ ...prev, accountNumber: e.target.value }))} /></label><label>Branch code<input value={business.branchCode} onChange={e => setBusiness(prev => ({ ...prev, branchCode: e.target.value }))} /></label></div>
                    </div>
                </AdminCard>}
                {(tab === 'admin' || tab === 'products') && <AdminCard title='Products' subtitle='Add products available in invoice dropdowns'>
                    <div className='csv-import'>
                        <div className='csv-import-heading'>
                            <strong>Import product list</strong>
                            <p>Upload a CSV from your spreadsheet. Product code, product name and unit price are required; enter prices as numbers without a currency symbol.</p>
                            <button type='button' className='ghost' onClick={downloadProductCsvTemplate}>Download sample CSV</button>
                        </div>
                        <label>Product CSV<input type='file' accept='.csv,text/csv' onChange={readProductCsv} /></label>
                        {productImportError && <p className='csv-import-error' role='alert'>{productImportError}</p>}
                        {productImportStatus && <p className='csv-import-status' role='status'>{productImportStatus}</p>}
                        {productImportPreview && <div className='csv-import-preview'>
                            <p><strong>{productImportPreview.fileName}</strong> · {productImportPreview.rows.length} ready to import · {productImportPreview.duplicateCount} duplicate codes skipped · {productImportPreview.invalidCount} invalid rows skipped</p>
                            {productImportPreview.rows.length > 0 && <div className='csv-import-table-wrap'>
                                <table><thead><tr><th>Code</th><th>Product</th><th>Unit price</th></tr></thead><tbody>
                                    {productImportPreview.rows.slice(0, 5).map((product, index) => <tr key={`${product.code}-${index}`}><td>{product.code}</td><td>{product.name}</td><td>{money(product.unitPrice)}</td></tr>)}
                                </tbody></table>
                                {productImportPreview.rows.length > 5 && <small>Showing the first 5 of {productImportPreview.rows.length} products.</small>}
                            </div>}
                            <div className='csv-import-actions'>
                                <button type='button' className='primary' disabled={!productImportPreview.rows.length} onClick={importProductRows}>Import {productImportPreview.rows.length} products</button>
                                <button type='button' className='ghost' onClick={() => setProductImportPreview(null)}>Cancel</button>
                            </div>
                        </div>}
                    </div>
                    <div className='add-row'>
                        <input placeholder='Code' value={newProduct.code} onChange={e => setNewProduct({ ...newProduct, code: e.target.value })} />
                        <input placeholder='Product name' value={newProduct.name} onChange={e => setNewProduct({ ...newProduct, name: e.target.value })} />
                        <input placeholder='Price' type='number' value={newProduct.unitPrice} onChange={e => setNewProduct({ ...newProduct, unitPrice: e.target.value })} />
                        <button className='primary' onClick={() => { if (newProduct.code && newProduct.name) { setProducts([...products, { id: crypto.randomUUID(), code: newProduct.code, name: newProduct.name, unitPrice: Number(newProduct.unitPrice || 0) }]); setNewProduct({ code: '', name: '', unitPrice: '' }); } }}>Add</button>
                    </div>
                    {products.map(p => <div className='admin-list' key={p.id}><span>{p.code} — {p.name}</span><b>{money(p.unitPrice)}</b><button onClick={() => setProducts(products.filter(x => x.id !== p.id))}><Trash2 size={15} /></button></div>)}
                </AdminCard>}
                {(tab === 'admin' || tab === 'customers') && <AdminCard title='Customers' subtitle='Manage your customer list and delivery addresses'>
                    <div className='csv-import'>
                        <div className='csv-import-heading'>
                            <strong>Import customer list</strong>
                            <p>Upload a CSV from your spreadsheet. Customer name is required; address and delivery address are optional.</p>
                            <button type='button' className='ghost' onClick={downloadCustomerCsvTemplate}>Download sample CSV</button>
                        </div>
                        <label>Customer CSV<input type='file' accept='.csv,text/csv' onChange={readCustomerCsv} /></label>
                        {customerImportError && <p className='csv-import-error' role='alert'>{customerImportError}</p>}
                        {customerImportStatus && <p className='csv-import-status' role='status'>{customerImportStatus}</p>}
                        {customerImportPreview && <div className='csv-import-preview'>
                            <p><strong>{customerImportPreview.fileName}</strong> · {customerImportPreview.rows.length} ready to import · {customerImportPreview.duplicateCount} duplicates skipped · {customerImportPreview.invalidCount} rows missing a customer name</p>
                            {customerImportPreview.rows.length > 0 && <div className='csv-import-table-wrap'>
                                <table><thead><tr><th>Customer</th><th>Address</th><th>Delivery address</th></tr></thead><tbody>
                                    {customerImportPreview.rows.slice(0, 5).map((customer, index) => <tr key={`${customer.name}-${index}`}><td>{customer.name}</td><td>{customer.address || '—'}</td><td>{customer.deliveryAddress || '—'}</td></tr>)}
                                </tbody></table>
                                {customerImportPreview.rows.length > 5 && <small>Showing the first 5 of {customerImportPreview.rows.length} customers.</small>}
                            </div>}
                            <div className='csv-import-actions'>
                                <button type='button' className='primary' disabled={!customerImportPreview.rows.length} onClick={importCustomerRows}>Import {customerImportPreview.rows.length} customers</button>
                                <button type='button' className='ghost' onClick={() => setCustomerImportPreview(null)}>Cancel</button>
                            </div>
                        </div>}
                    </div>
                    <div className='add-stack'>
                        <input placeholder='Customer or company name' value={newPharmacy.name} onChange={e => setNewPharmacy({ ...newPharmacy, name: e.target.value })} />
                        <textarea placeholder='Address' value={newPharmacy.address} onChange={e => setNewPharmacy({ ...newPharmacy, address: e.target.value })} />
                        <button className='primary' onClick={() => { if (newPharmacy.name) { setPharmacies([...pharmacies, { id: crypto.randomUUID(), name: newPharmacy.name.trim(), address: formatAddress(newPharmacy.address), deliveryAddress: formatAddress(newPharmacy.address) }]); setNewPharmacy({ name: '', address: '' }); } }}>Add customer</button>
                    </div>
                    {pharmacies.map(p => <div className='admin-list' key={p.id}><span>{p.name}</span><button onClick={() => setPharmacies(pharmacies.filter(x => x.id !== p.id))}><Trash2 size={15} /></button></div>)}
                </AdminCard>}
                {tab === 'admin' && <AdminCard title='Team access' subtitle='Invite approved teammates to share this company workspace'>
                    <div className='add-stack'><p>Workspace members use their own Autoledger sign-in. Invite codes can be used once and expire after 7 days.</p>{workspaceRole === 'owner' ? <button className='primary' onClick={createWorkspaceInvite} disabled={workspaceBusy}>{workspaceBusy ? 'Please wait…' : 'Create team invite code'}</button> : <p>Ask the workspace owner to create an invite code for new team members.</p>}{newInviteCode && <label>One-time invite code<input readOnly value={newInviteCode} onFocus={event => event.currentTarget.select()} /></label>}</div>
                </AdminCard>}
                {tab === 'admin' && <AdminCard title='Reference documents' subtitle='Original layouts supplied for this Autoledger build'>
                    <div className='reference-note'>Invoice reference: DOC-20260723-WA0011.pdf</div>
                    <div className='reference-note'>Delivery note reference: delivery-note.pdf</div>
                    <div className='reference-note'>Statement reference: HARTSWATER.pdf</div>
                </AdminCard>}
            </section>}
        </main>
        {pdfJobToRender && <div className='archive-render-target' aria-hidden='true' ref={pdfRenderRef} key={pdfJobToRender.id}>
            {pdfJobToRender.documentType === 'invoice'
                ? <SavedInvoicePaper invoice={pdfJobToRender.invoice} customer={pdfJobToRender.customer} business={pdfJobToRender.business} className='archive-render-paper' />
                : pdfJobToRender.deliveryNote && <DeliveryNoteDocument business={pdfJobToRender.business} deliveryDate={pdfJobToRender.deliveryNote.deliveryDate} deliveryBy={pdfJobToRender.deliveryNote.deliveryBy} customerName={pdfJobToRender.invoice.pharmacy} address={pdfJobToRender.deliveryNote.address} boxes={pdfJobToRender.deliveryNote.boxes} bottles={pdfJobToRender.deliveryNote.bottles} comment={pdfJobToRender.deliveryNote.comment} receivedName={pdfJobToRender.deliveryNote.receivedName} receivedSignature={pdfJobToRender.deliveryNote.receivedSignature} receivedDate={pdfJobToRender.deliveryNote.receivedDate} className='delivery-preview delivery-document archive-render-paper' />}
        </div>}
        {tab === 'delivery' && <div className='print-document-bundle' aria-hidden='true'>
            {deliveryInvoice && <SavedInvoicePaper invoice={deliveryInvoice} customer={deliveryInvoiceCustomer} business={business} className='print-document-page print-invoice-page' />}
            <DeliveryNoteDocument business={business} deliveryDate={deliveryDate} deliveryBy={deliveryBy} customerName={pharmacy?.name || ''} address={effectiveDeliveryAddress} boxes={effectiveDeliveryBoxes} bottles={effectiveDeliveryBottles} comment={deliveryComment} receivedName={receivedName} receivedSignature={receivedSignature} receivedDate={receivedDate} className='print-document-page print-delivery-page' />
        </div>}
        {printOptionsOpen && <div className='print-options-backdrop' onMouseDown={event => { if (event.target === event.currentTarget) setPrintOptionsOpen(false); }}>
            <section className='print-options-dialog' role='dialog' aria-modal='true' aria-labelledby='print-options-heading'>
                <h2 id='print-options-heading'>Choose what to print</h2>
                <p>When printing both documents, the invoice comes first and the delivery note follows.</p>
                {printOptionsError && <div className='print-options-error' role='alert'>{printOptionsError}</div>}
                {!deliveryInvoice && <div className='print-options-hint'>Select a saved source invoice to enable invoice printing.</div>}
                <div className='print-options-actions'>
                    <button type='button' className='primary' disabled={!deliveryInvoice} onClick={() => printDeliveryDocuments('both')}>Invoice + delivery note</button>
                    <button type='button' className='ghost' disabled={!deliveryInvoice} onClick={() => printDeliveryDocuments('invoice')}>Invoice only</button>
                    <button type='button' className='ghost' onClick={() => printDeliveryDocuments('delivery')}>Delivery note only</button>
                </div>
                <button type='button' className='ghost print-options-cancel' onClick={() => setPrintOptionsOpen(false)}>Cancel</button>
            </section>
        </div>}
        {invoiceToView && <SavedInvoiceDialog invoice={invoiceToView} customer={invoiceViewCustomer} business={business} onClose={() => setViewingInvoiceId(null)} onPrint={printSavedInvoice} />}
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
function SavedInvoiceDialog({ invoice, customer, business, onClose, onPrint }: { invoice: Invoice; customer?: Pharmacy; business: BusinessProfile; onClose: () => void; onPrint: () => void }) {
    useEffect(() => {
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key === 'Escape') onClose();
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [onClose]);
    return <div className='saved-invoice-backdrop' onMouseDown={event => { if (event.target === event.currentTarget) onClose(); }}>
        <section className='saved-invoice-dialog' role='dialog' aria-modal='true' aria-labelledby='saved-invoice-heading'>
            <div className='saved-invoice-toolbar'>
                <div><h2 id='saved-invoice-heading'>Saved invoice {invoice.number}</h2><p>Linked to the delivery note. Close this preview to return to it.</p></div>
                <div><button type='button' className='primary' onClick={onPrint}><Printer size={16} /> Print / Save as PDF</button><button type='button' className='ghost' onClick={onClose}>Close</button></div>
            </div>
            <SavedInvoicePaper invoice={invoice} customer={customer} business={business} />
        </section>
    </div>;
}
function SavedInvoicePaper({ invoice, customer, business, className = '' }: { invoice: Invoice; customer?: Pharmacy; business: BusinessProfile; className?: string }) {
    const subtotal = invoice.items.reduce((sum, item) => sum + item.quantity * item.unitPrice, 0);
    const tax = subtotal * invoice.vatRate / 100;
    return <article className={'saved-invoice-paper' + (className ? ' ' + className : '')}>
        <DocumentHeader business={business} />
        <h2 className='saved-invoice-document-title'>TAX INVOICE</h2>
        <div className='saved-invoice-meta'><div><span>Invoice number</span><strong>{invoice.number}</strong></div><div><span>Invoice date</span><strong>{invoice.date}</strong></div></div>
        <div className='saved-invoice-customer'><strong>INVOICE TO</strong><b>{customer?.name || invoice.pharmacy}</b>{customer?.address && <span className='preline'>{formatAddress(customer.address)}</span>}</div>
        <table className='saved-invoice-table'>
            <thead><tr><th>CODE</th><th>DESCRIPTION</th><th>QUANTITY</th><th>UNIT PRICE</th><th>AMOUNT</th></tr></thead>
            <tbody>{invoice.items.map((item, index) => <tr key={`${item.id}-${index}`}><td>{item.code}</td><td>{item.name}</td><td>{item.quantity}</td><td>{money(item.unitPrice)}</td><td>{money(item.quantity * item.unitPrice)}</td></tr>)}</tbody>
        </table>
        <div className='saved-invoice-totals'><div><span>Subtotal</span><strong>{money(subtotal)}</strong></div><div><span>VAT ({invoice.vatRate}%)</span><strong>{money(tax)}</strong></div><div className='saved-invoice-total'><span>Total</span><strong>{money(subtotal + tax)}</strong></div></div>
        <DocumentFooter business={business} />
    </article>;
}
function DeliveryNoteDocument({ business, deliveryDate, deliveryBy, customerName, address, boxes, bottles, comment, receivedName, receivedSignature, receivedDate, className }: { business: BusinessProfile; deliveryDate: string; deliveryBy: string; customerName: string; address: string; boxes: string; bottles: string; comment: string; receivedName: string; receivedSignature: string; receivedDate: string; className: string }) {
    return <article className={className}>
        <DocumentHeader business={business} />
        <h2 className='doc-title'>DELIVERY NOTE</h2>
        <div className='delivery-info'><p><strong>DELIVERY DATE:</strong> {deliveryDate}</p><p><strong>DELIVERY BY:</strong> {deliveryBy}</p><p><strong>NAME & ADDRESS:</strong><br /><b>{customerName}</b><br /><span className='preline'>{address}</span></p></div>
        <table className='delivery-table'><thead><tr><th>DESCRIPTION</th><th>QUANTITY</th><th>COMMENT</th></tr></thead><tbody><tr><td><b>{boxes}</b> BOXES</td><td><b>{bottles}</b> BOTTLES</td><td>{comment}</td></tr></tbody></table>
        <div className='received'><b>RECEIVED IN ORDER</b><div>NAME: {receivedName || '____________________'}<br />SIGNATURE: {receivedSignature || '________________'}<br />DATE: {receivedDate || '____________________'}</div></div>
        <DocumentFooter business={business} />
    </article>;
}
function CustomerPicker({ customers, value, onSelect }: { customers: Pharmacy[]; value: string; onSelect: (customerId: string) => void }) {
    const listId = useId();
    const selected = customers.find(customer => customer.id === value);
    const [query, setQuery] = useState(selected?.name || '');
    const [open, setOpen] = useState(false);
    const [activeIndex, setActiveIndex] = useState(-1);
    useEffect(() => setQuery(selected?.name || ''), [selected?.id, selected?.name]);
    const normalizedQuery = query.trim().toLowerCase();
    const filtered = customers.filter(customer => {
        const searchable = `${customer.name} ${customer.address} ${customer.deliveryAddress || ''}`.toLowerCase();
        return !normalizedQuery || searchable.includes(normalizedQuery);
    }).slice(0, 30);
    const chooseCustomer = (customer: Pharmacy) => {
        onSelect(customer.id);
        setQuery(customer.name);
        setOpen(false);
        setActiveIndex(-1);
    };
    const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'ArrowDown' && open) {
            event.preventDefault();
            setActiveIndex(index => filtered.length ? (index + 1 + filtered.length) % filtered.length : -1);
        } else if (event.key === 'ArrowUp' && open) {
            event.preventDefault();
            setActiveIndex(index => filtered.length ? (index <= 0 ? filtered.length - 1 : index - 1) : -1);
        } else if (event.key === 'Enter' && open && filtered.length) {
            event.preventDefault();
            chooseCustomer(filtered[activeIndex >= 0 ? activeIndex : 0]);
        } else if (event.key === 'Escape') {
            setOpen(false);
            setQuery(selected?.name || '');
            setActiveIndex(-1);
        }
    };
    return <label className='customer-picker'>
        <span>Customer</span>
        <div className='customer-picker-control'>
            <input
                type='text'
                role='combobox'
                aria-autocomplete='list'
                aria-expanded={open}
                aria-controls={listId}
                aria-activedescendant={open && activeIndex >= 0 && filtered[activeIndex] ? `${listId}-${filtered[activeIndex].id}` : undefined}
                value={query}
                onFocus={() => { setOpen(true); setActiveIndex(-1); }}
                onChange={event => { setQuery(event.target.value); setOpen(true); setActiveIndex(0); }}
                onKeyDown={handleKeyDown}
                onBlur={() => { setOpen(false); setQuery(selected?.name || ''); setActiveIndex(-1); }}
                placeholder='Search customer name or address...'
                autoComplete='off'
            />
            {open && <div className='customer-picker-results' id={listId} role='listbox' aria-label='Customers'>
                {filtered.length ? filtered.map((customer, index) => <button
                    type='button'
                    role='option'
                    id={`${listId}-${customer.id}`}
                    aria-selected={customer.id === value}
                    className={index === activeIndex ? 'customer-picker-option active' : 'customer-picker-option'}
                    key={customer.id}
                    onMouseDown={event => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => chooseCustomer(customer)}
                >
                    <strong>{customer.name}</strong>
                    {(customer.address || customer.deliveryAddress) && <span>{customer.deliveryAddress || customer.address}</span>}
                </button>) : <div className='customer-picker-empty' role='status'>No matching customers</div>}
            </div>}
        </div>
    </label>;
}
function DashboardView({ metrics, onViewInvoices }: { metrics: DashboardMetrics; onViewInvoices: () => void }) {
    const hasMonthlyActivity = metrics.months.some(month => month.invoiced > 0 || month.received > 0);
    return <section className='dashboard-view'>
        <div className='dashboard-heading'>
            <div><h2>Business overview</h2><p>Invoice and payment activity for your shared workspace.</p></div>
            <span>{metrics.currentMonthLabel}</span>
        </div>
        <div className='dashboard-cards'>
            <article className='dashboard-card'><span>Invoiced this month</span><strong>{money(metrics.invoicedThisMonth)}</strong><small>{metrics.invoicesThisMonth} invoice{metrics.invoicesThisMonth === 1 ? '' : 's'}</small></article>
            <article className='dashboard-card'><span>Payments received this month</span><strong>{money(metrics.receivedThisMonth)}</strong><small>Based on recorded payment dates</small></article>
            <article className='dashboard-card'><span>Outstanding balance</span><strong>{money(metrics.outstanding)}</strong><small>Across {metrics.openInvoices} open invoice{metrics.openInvoices === 1 ? '' : 's'}</small></article>
        </div>
        {metrics.openInvoices > 0 && <section className='dashboard-payment-reminder' role='status'>
            <div><strong>Payment check</strong><p>{metrics.openInvoices} invoice{metrics.openInvoices === 1 ? '' : 's'} still show an outstanding balance of {money(metrics.outstanding)}. If a customer has paid, record it in Payments to update the balance.</p></div>
            <button type='button' className='ghost' onClick={onViewInvoices}>Review invoices</button>
        </section>}
        <div className='dashboard-panels'>
            <section className='panel analytics-panel'>
                <div className='analytics-title'><div><h3>Six-month activity</h3><p>Gross invoiced compared with payments received.</p></div>
                    <div className='analytics-legend'><span><i className='legend-invoiced' /> Invoiced</span><span><i className='legend-received' /> Received</span></div>
                </div>
                {hasMonthlyActivity ? <div className='analytics-months' role='list' aria-label='Monthly invoice and payment totals'>
                    {metrics.months.map(month => <div className='analytics-month' role='listitem' key={month.key}>
                        <div className='analytics-month-heading'><strong>{month.label}</strong><span>Invoiced {money(month.invoiced)} · Received {money(month.received)}</span></div>
                        <div className='analytics-bar-track' aria-label={'Invoiced ' + money(month.invoiced)}><span className='analytics-bar analytics-bar-invoiced' style={{ width: `${month.invoiced / metrics.maxMonthlyAmount * 100}%` }} /></div>
                        <div className='analytics-bar-track' aria-label={'Received ' + money(month.received)}><span className='analytics-bar analytics-bar-received' style={{ width: `${month.received / metrics.maxMonthlyAmount * 100}%` }} /></div>
                    </div>)}
                </div> : <p className='analytics-empty'>No invoice or payment activity in the last six months.</p>}
            </section>
            <section className='panel analytics-panel'>
                <div className='analytics-title'><div><h3>Top customers</h3><p>Ranked by total invoiced.</p></div></div>
                {metrics.topCustomers.length ? <ol className='top-customer-list'>
                    {metrics.topCustomers.map(customer => <li key={customer.name}>
                        <div><span>{customer.name}</span><b>{money(customer.amount)}</b></div>
                        <div className='customer-bar-track'><span style={{ width: `${customer.amount / metrics.maxCustomerAmount * 100}%` }} /></div>
                    </li>)}
                </ol> : <p className='analytics-empty'>Customer totals will appear after invoices are saved.</p>}
            </section>
        </div>
        <p className='analytics-disclaimer'>These figures summarize invoices and recorded payments; they are not profit figures because expenses are not tracked here.</p>
    </section>;
}
function PaymentReceipt({ business, payment, invoice, canPrint, onPrint }: { business: BusinessProfile; payment: Payment; invoice?: Invoice; canPrint: boolean; onPrint: () => void }) {
    const paymentDate = new Date(`${payment.date}T00:00:00`);
    const formattedDate = Number.isNaN(paymentDate.getTime()) ? payment.date : paymentDate.toLocaleDateString('en-ZA');
    return <section className='panel receipt-preview-card'>
        <div className='receipt-preview-toolbar'>
            <div><h2>Payment receipt</h2><p>For invoice {invoice?.number || payment.invoiceId}</p></div>
            <button type='button' className='primary' disabled={!canPrint} onClick={onPrint}><Printer size={16} /> Print / Save as PDF</button>
        </div>
        {!canPrint && <p className='receipt-sync-note' role='status'>The receipt becomes printable after this payment finishes syncing to the shared workspace.</p>}
        <article className='receipt-paper'>
            <header className='receipt-document-header'>
                {business.logo && <img src={business.logo} alt='' />}
                <div><h3>{business.name || 'Autoledger'}</h3>{business.address && <p className='preline'>{formatAddress(business.address)}</p>}
                    {business.phone && <p>{business.phone}</p>}{business.email && <p>{business.email}</p>}{business.vatNumber && <p>VAT number: {business.vatNumber}</p>}
                </div>
            </header>
            <div className='receipt-document-title'><h1>PAYMENT RECEIPT</h1><p>Receipt ID: {payment.id}</p></div>
            <div className='receipt-amount'><span>Amount received</span><strong>{money(payment.amount)}</strong></div>
            <dl className='receipt-details'>
                <div><dt>Received from</dt><dd>{payment.pharmacy || invoice?.pharmacy || 'Customer'}</dd></div>
                <div><dt>Payment date</dt><dd>{formattedDate}</dd></div>
                <div><dt>Payment method</dt><dd>{payment.method}</dd></div>
                <div><dt>Payment reference</dt><dd>{payment.reference || 'Not provided'}</dd></div>
                <div><dt>Invoice</dt><dd>{invoice?.number || payment.invoiceId}</dd></div>
                {invoice && <div><dt>Invoice total</dt><dd>{money(invoiceAmount(invoice))}</dd></div>}
                {payment.notes && <div className='receipt-notes'><dt>Notes</dt><dd>{payment.notes}</dd></div>}
            </dl>
            <footer className='receipt-document-footer'>Payment recorded by {business.name || 'Autoledger'}. Thank you.</footer>
        </article>
        <p className='receipt-save-hint'>To download a copy, choose “Save as PDF” in your browser’s print dialog.</p>
    </section>;
}
function DocumentHeader({ business }: { business: BusinessProfile }) { return <div className='doc-header'><div className='doc-brand'>{business.logo ? <img className='doc-logo-image' src={business.logo} alt={business.name || 'Company logo'} /> : <div className='doc-logo-fallback'>LOGO</div>}<div><strong>{business.name || 'Your Company Name'}</strong>{business.tagline && <small>{business.tagline}</small>}</div></div><div className='doc-address'><b>BUSINESS DETAILS</b><br />{formatAddress(business.address)}<br />{business.vatNumber ? 'VAT: ' + business.vatNumber : ''}<br />{business.phone}<br />{business.email}</div></div>; }
function DocumentFooter({ business }: { business: BusinessProfile }) { return <div className='doc-footer'>{business.tagline || (business.name ? business.name : 'Generated with Autoledger')}</div>; }
function AdminCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) { return <div className='panel admin-card'><h2>{title}</h2><p>{subtitle}</p>{children}</div>; }
export default App;
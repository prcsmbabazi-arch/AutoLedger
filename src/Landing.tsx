import { useState } from 'react';
import { BarChart3, Download, ExternalLink, FileCheck2, Laptop, Mail, MessageCircle, ReceiptText, Share2, ShieldCheck, Truck } from 'lucide-react';

type DesktopPlatform = 'windows' | 'mac' | 'linux' | 'other';

const publicContactEmail = 'prcsmbabazi@gmail.com';
const publicWhatsAppNumber = '27665432416';

const windowsDownloadUrl = (import.meta.env.VITE_WINDOWS_DOWNLOAD_URL || '').trim();
const macDownloadUrl = (import.meta.env.VITE_MAC_DOWNLOAD_URL || '').trim();
const linuxAppImageDownloadUrl = (import.meta.env.VITE_LINUX_DOWNLOAD_URL || '').trim();
const linuxDebDownloadUrl = (import.meta.env.VITE_LINUX_DEB_DOWNLOAD_URL || '').trim();
const linuxRpmDownloadUrl = (import.meta.env.VITE_LINUX_RPM_DOWNLOAD_URL || '').trim();
const githubReleasesUrl = (import.meta.env.VITE_GITHUB_RELEASES_URL || 'https://github.com/prcsmbabazi-arch/AutoLedger/releases/latest').trim();

const detectDesktopPlatform = (): DesktopPlatform => {
    if (typeof navigator === 'undefined') return 'other';
    const platformHint = `${navigator.platform || ''} ${navigator.userAgent || ''}`.toLowerCase();
    if (platformHint.includes('win')) return 'windows';
    if (platformHint.includes('mac') || platformHint.includes('darwin')) return 'mac';
    if (platformHint.includes('linux')) return 'linux';
    return 'other';
};

export default function Landing() {
    const [downloadMessage, setDownloadMessage] = useState('');
    const [shareMessage, setShareMessage] = useState('');
    const visitorPlatform = detectDesktopPlatform();

    const startDownload = (target: 'windows' | 'mac' | 'linux-appimage' | 'linux-deb' | 'linux-rpm') => {
        const downloadOptions = {
            windows: { directUrl: windowsDownloadUrl, label: 'Windows (.exe)', filename: 'Autoledger-Windows-Setup.exe' },
            mac: { directUrl: macDownloadUrl, label: 'macOS (.dmg)', filename: 'Autoledger-Mac.dmg' },
            'linux-appimage': { directUrl: linuxAppImageDownloadUrl, label: 'Linux AppImage', filename: 'Autoledger-Linux.AppImage' },
            'linux-deb': { directUrl: linuxDebDownloadUrl, label: 'Linux Debian/Ubuntu (.deb)', filename: 'Autoledger-Linux.deb' },
            'linux-rpm': { directUrl: linuxRpmDownloadUrl, label: 'Linux Fedora/RHEL (.rpm)', filename: 'Autoledger-Linux.rpm' },
        } as const;
        const { directUrl, label, filename } = downloadOptions[target];
        const resolvedUrl = directUrl || githubReleasesUrl;

        if (!resolvedUrl) {
            setDownloadMessage(`The ${label} installer link is not published yet. Reach out via email or WhatsApp below to request access.`);
            document.getElementById('get-app')?.scrollIntoView({ behavior: 'smooth' });
            return;
        }

        const link = document.createElement('a');
        link.href = resolvedUrl;
        link.rel = 'noreferrer';
        if (directUrl) {
            link.download = filename;
        } else {
            link.target = '_blank';
        }
        document.body.appendChild(link);
        link.click();
        link.remove();

        setDownloadMessage(
            directUrl
                ? `Your ${label} download has started. Open the installer once it finishes downloading to run Autoledger.`
                : `Opening the Autoledger releases page so you can download the ${label} installer.`
        );
    };

    const handlePrimaryDownload = () => {
        if (visitorPlatform === 'mac') {
            startDownload('mac');
            return;
        }
        if (visitorPlatform === 'windows') {
            startDownload('windows');
            return;
        }
        if (visitorPlatform === 'linux') {
            startDownload('linux-appimage');
            return;
        }
        document.getElementById('get-app')?.scrollIntoView({ behavior: 'smooth' });
        setDownloadMessage('Choose an installer for Windows, macOS, or your Linux distribution below.');
    };

    const primaryLabel = visitorPlatform === 'mac'
        ? 'Download for Mac'
        : visitorPlatform === 'windows'
            ? 'Download for Windows'
            : visitorPlatform === 'linux'
                ? 'Download for Linux'
                : 'Download Autoledger';

    const shareAutoledger = async () => {
        if (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1') {
            setShareMessage('Sharing will be available when the website has its public address.');
            return;
        }
        const shareUrl = window.location.origin;
        if (navigator.share) {
            try {
                await navigator.share({ title: 'Autoledger', text: 'Take a look at Autoledger for business invoices and documents.', url: shareUrl });
                return;
            } catch (error) {
                if (error instanceof DOMException && error.name === 'AbortError') return;
                console.error('Unable to open the Autoledger share dialog', error);
            }
        }
        try {
            await navigator.clipboard.writeText(shareUrl);
            setShareMessage('Website link copied. Share it with someone who may find Autoledger useful.');
        } catch (error) {
            console.error('Unable to copy the Autoledger website link', error);
            setShareMessage('Could not copy the link. You can share the website address from your browser.');
        }
    };

    return (
        <div className="landing-page">
            <header className="landing-nav">
                <a className="landing-brand" href="/" aria-label="Autoledger home">
                    <span>A</span>
                    <strong>Autoledger</strong>
                </a>
                <nav className="landing-links" aria-label="Main navigation">
                    <a href="#features">Features</a>
                    <a href="#pricing">Pricing</a>
                    <a href="#get-app">Download</a>
                    <a href="#contact">Contact</a>
                    <button type="button" className="landing-login" onClick={handlePrimaryDownload}><Download size={16} /> {primaryLabel}</button>
                </nav>
            </header>

            <main>
                <section className="landing-hero">
                    <div className="landing-copy">
                        <span className="landing-eyebrow">Accounts automation for growing businesses</span>
                        <h1>Turn orders into documents in minutes.</h1>
                        <p>
                            Create invoices, delivery notes, statements and payment records from one clear desktop workspace for Windows, macOS and Linux.
                        </p>
                        <div className="landing-actions">
                            <button type="button" className="landing-primary" onClick={handlePrimaryDownload}>
                                <Download size={18} /> {primaryLabel}
                            </button>
                            <a className="landing-secondary" href="#get-app">Windows, Mac &amp; Linux installers</a>
                        </div>
                        <div className="landing-proof">
                            <span><Laptop size={16} /> Dedicated desktop app</span>
                            <span><ShieldCheck size={16} /> Review before printing</span>
                            <span><BarChart3 size={16} /> Live payment balances</span>
                        </div>
                    </div>

                    <div className="landing-preview" aria-label="Autoledger product preview">
                        <div className="preview-sidebar">
                            <strong>A</strong>
                            <span className="preview-active"></span>
                            <span></span>
                            <span></span>
                        </div>
                        <div className="preview-content">
                            <div className="preview-heading">
                                <div>
                                    <small>WORKSPACE</small>
                                    <strong>Invoice</strong>
                                </div>
                                <span>Print</span>
                            </div>
                            <div className="preview-grid">
                                <div className="preview-form">
                                    <small>Paste order email</small>
                                    <div className="preview-lines">
                                        <span>ACME TRADING COMPANY</span>
                                        <span>OFF01 x 2</span>
                                        <span>PKG02 x 1</span>
                                    </div>
                                    <button type="button">Extract order</button>
                                </div>
                                <div className="preview-document">
                                    <div className="preview-document-title">
                                        <strong>TAX INVOICE</strong>
                                        <span>INV-1048</span>
                                    </div>
                                    <div className="preview-customer">
                                        <small>BILL TO</small>
                                        <strong>ACME TRADING COMPANY</strong>
                                        <span>Market Street, Cape Town</span>
                                    </div>
                                    <div className="preview-table">
                                        <div className="preview-table-row preview-table-head">
                                            <span>DESCRIPTION</span><span>QTY</span><span>AMOUNT</span>
                                        </div>
                                        <div className="preview-table-row">
                                            <span><strong>Office supplies</strong><small>OFF01</small></span><span>2</span><span>R 200.00</span>
                                        </div>
                                        <div className="preview-table-row">
                                            <span><strong>Packaging materials</strong><small>PKG02</small></span><span>1</span><span>R 50.00</span>
                                        </div>
                                    </div>
                                    <div className="preview-invoice-totals">
                                        <div><span>Subtotal</span><span>R 250.00</span></div>
                                        <div><span>VAT (15%)</span><span>R 37.50</span></div>
                                        <div className="preview-invoice-total"><strong>Total</strong><strong>R 287.50</strong></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                <section className="landing-features" id="features">
                    <div className="landing-section-heading">
                        <span>Everything connected</span>
                        <h2>From order to payment, without the spreadsheet chaos.</h2>
                    </div>
                    <div className="landing-feature-grid">
                        <article>
                            <div className="feature-icon"><ReceiptText /></div>
                            <h3>Invoice generation</h3>
                            <p>Paste an order or enter items manually, review totals, and save a professional invoice.</p>
                        </article>
                        <article>
                            <div className="feature-icon"><Truck /></div>
                            <h3>Delivery notes</h3>
                            <p>Create delivery documents directly from saved invoices with editable quantities and addresses.</p>
                        </article>
                        <article>
                            <div className="feature-icon"><FileCheck2 /></div>
                            <h3>Statements and payments</h3>
                            <p>Track partial and full payments, balances, references and customer account statements.</p>
                        </article>
                    </div>
                </section>

                <section className="landing-pricing" id="pricing">
                    <div>
                        <span>Simple pricing</span>
                        <h2>Start on Windows, Mac, or Linux.</h2>
                        <p>Download the Autoledger desktop app and sign in inside the app to explore your workspace. Advanced automation and business accounts will be available with a paid plan.</p>
                    </div>
                    <div className="landing-plan">
                        <small>DESKTOP WORKSPACE</small>
                        <strong>Free during launch</strong>
                        <ul>
                            <li>Invoice creation</li>
                            <li>Delivery notes</li>
                            <li>Statements</li>
                            <li>Payment tracking</li>
                        </ul>
                        <button type="button" onClick={handlePrimaryDownload}>{primaryLabel}</button>
                    </div>
                </section>

                <section className="landing-get-app" id="get-app">
                    <div className="landing-get-app-copy">
                        <span>Download the desktop app</span>
                        <h2>Get Autoledger for your computer.</h2>
                        <p>Sign-in is only available inside the Autoledger desktop app. Choose an installer for Windows, macOS, or your Linux distribution.</p>
                        <div className="landing-actions">
                            <button
                                type="button"
                                className={visitorPlatform === 'mac' ? 'landing-secondary-button' : 'landing-primary'}
                                onClick={() => startDownload('windows')}
                            >
                                <Download size={17} /> Download for Windows (.exe)
                            </button>
                            <button
                                type="button"
                                className={visitorPlatform === 'mac' ? 'landing-primary' : 'landing-secondary-button'}
                                onClick={() => startDownload('mac')}
                            >
                                <Download size={17} /> Download for Mac (.dmg)
                            </button>
                            <button
                                type="button"
                                className={visitorPlatform === 'linux' ? 'landing-primary' : 'landing-secondary-button'}
                                onClick={() => startDownload('linux-appimage')}
                            >
                                <Download size={17} /> Linux AppImage (most distributions)
                            </button>
                            <button
                                type="button"
                                className="landing-secondary-button"
                                onClick={() => startDownload('linux-deb')}
                            >
                                <Download size={17} /> Linux Debian / Ubuntu (.deb)
                            </button>
                            <button
                                type="button"
                                className="landing-secondary-button"
                                onClick={() => startDownload('linux-rpm')}
                            >
                                <Download size={17} /> Linux Fedora / RHEL (.rpm)
                            </button>
                            {githubReleasesUrl && (
                                <a className="landing-secondary-button" href={githubReleasesUrl} target="_blank" rel="noreferrer">
                                    <ExternalLink size={16} /> GitHub Releases
                                </a>
                            )}
                        </div>
                        {downloadMessage && <p className="landing-feedback" role="status">{downloadMessage}</p>}
                    </div>
                </section>

                <section className="landing-contact" id="contact">
                    <div className="landing-contact-copy">
                        <span>Get in touch</span>
                        <h2>Questions about Autoledger?</h2>
                        <p>Contact us by email or WhatsApp. You can also share the website with someone who may find it useful.</p>
                    </div>
                    <div className="landing-contact-actions">
                        <a href={`mailto:${publicContactEmail}`}><Mail size={18} /> Email Autoledger</a>
                        <a href={`https://wa.me/${publicWhatsAppNumber}?text=${encodeURIComponent('Hi, I would like to know more about Autoledger.')}`} target="_blank" rel="noreferrer"><MessageCircle size={18} /> WhatsApp us</a>
                        <button type="button" onClick={shareAutoledger}><Share2 size={18} /> Share Autoledger</button>
                        {shareMessage && <p className="landing-feedback" role="status">{shareMessage}</p>}
                    </div>
                </section>
            </main>

            <footer className="landing-footer">
                <a className="landing-brand" href="/">
                    <span>A</span>
                    <strong>Autoledger</strong>
                </a>
                <p>Business documents and accounts, made simple.</p>
            </footer>
        </div>
    );
}

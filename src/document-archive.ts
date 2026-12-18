export const documentArchiveBucket = 'autoledger-document-archive';

export async function createPdfBlob(element: HTMLElement): Promise<Blob> {
    const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import('html2canvas'), import('jspdf')]);
    await document.fonts.ready;
    await Promise.all(Array.from(element.querySelectorAll('img')).filter(image => image.src).map(image => image.decode()));
    const canvas = await html2canvas(element, {
        scale: 2,
        backgroundColor: '#ffffff',
        useCORS: true,
        allowTaint: false,
    });
    const pdf = new jsPDF('p', 'mm', 'a4');
    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();
    const imageHeight = canvas.height * pageWidth / canvas.width;
    const image = canvas.toDataURL('image/png');
    pdf.addImage(image, 'PNG', 0, 0, pageWidth, imageHeight, undefined, 'FAST');

    for (let offset = pageHeight; offset < imageHeight; offset += pageHeight) {
        pdf.addPage();
        pdf.addImage(image, 'PNG', 0, -offset, pageWidth, imageHeight, undefined, 'FAST');
    }

    return pdf.output('blob');
}

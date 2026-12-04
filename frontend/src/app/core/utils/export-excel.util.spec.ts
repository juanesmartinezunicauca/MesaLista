import { exportarAExcel, generarBinarioXlsx } from './export-excel.util';

describe('export-excel.util (Generador nativo XLSX sin SheetJS)', () => {
  it('genera un archivo PKZIP/OOXML válido con encabezados, datos numéricos y escape XML/fórmulas', () => {
    const bytes = generarBinarioXlsx([
      {
        nombre: 'Datos',
        filas: [
          ['Producto', 'Precio', 'Nota'],
          ['Hamburguesa <Especial> & Queso', 25000, '=SUM(A1:A2)'],
        ],
      },
      {
        nombre: 'Gráficos',
        filas: [['Resumen', 'data:image/png;base64,AAA']],
      },
    ]);

    // Firma mágica PKZIP (PK\x03\x04)
    expect(bytes[0]).toBe(0x50);
    expect(bytes[1]).toBe(0x4b);
    expect(bytes[2]).toBe(0x03);
    expect(bytes[3]).toBe(0x04);

    const texto = new TextDecoder().decode(bytes);
    expect(texto).toContain('[Content_Types].xml');
    expect(texto).toContain('xl/worksheets/sheet1.xml');
    expect(texto).toContain('xl/worksheets/sheet2.xml');
    expect(texto).toContain('Hamburguesa &lt;Especial&gt; &amp; Queso');
    expect(texto).toContain('<v>25000</v>');
    // Fórmula neutralizada con apóstrofo inicial
    expect(texto).toContain('&apos;=SUM(A1:A2)');
  });

  it('dispara la descarga del archivo .xlsx en el navegador', () => {
    const createObjectUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-xlsx');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    exportarAExcel(
      'reporte_ventas',
      ['Canal', 'Total'],
      [['Salón', 120000]],
      'Ventas del día',
      { inicio: '2026-11-01', fin: '2026-11-25' },
    );

    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(clickSpy).toHaveBeenCalledTimes(1);

    createObjectUrlSpy.mockRestore();
    revokeSpy.mockRestore();
    clickSpy.mockRestore();
  });
});

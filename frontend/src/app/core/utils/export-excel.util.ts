// core/utils/export-excel.util.ts

/**
 * Generador nativo de libros Excel (.xlsx / Office Open XML ISO/IEC 29500)
 * sin dependencias externas (elimina las vulnerabilidades sin parche de `xlsx`/SheetJS).
 */

type CeldaValor = string | number | null | undefined;

interface HojaCalculo {
  nombre: string;
  filas: CeldaValor[][];
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table[i] = c >>> 0;
  }
  return table;
})();

function calcularCrc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function escaparXml(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function sanitizarNombreHoja(nombre: string): string {
  const limpio = nombre.replace(/[\\/*?:[\]]/g, ' ').trim();
  return (limpio || 'Hoja').slice(0, 31);
}

function indiceAColumnaExcel(indiceCero: number): string {
  let col = '';
  let n = indiceCero + 1;
  while (n > 0) {
    const mod = (n - 1) % 26;
    col = String.fromCharCode(65 + mod) + col;
    n = Math.floor((n - 1) / 26);
  }
  return col;
}

function generarWorksheetXml(filas: CeldaValor[][]): string {
  const rowsXml = filas
    .map((fila, rowIdx) => {
      const rowNum = rowIdx + 1;
      const cellsXml = fila
        .map((val, colIdx) => {
          if (val === null || val === undefined || val === '') {
            return '';
          }
          const ref = `${indiceAColumnaExcel(colIdx)}${rowNum}`;
          if (typeof val === 'number' && Number.isFinite(val)) {
            return `<c r="${ref}"><v>${val}</v></c>`;
          }
          // Prevenir inyección de fórmulas en Excel (CWE-1236) ante celdas de texto
          const textoRaw = String(val);
          const textoSeguro = /^[=+\-@\t\r]/.test(textoRaw) ? `'${textoRaw}` : textoRaw;
          return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escaparXml(textoSeguro)}</t></is></c>`;
        })
        .filter(Boolean)
        .join('');
      return `<row r="${rowNum}">${cellsXml}</row>`;
    })
    .join('');

  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    `<sheetData>${rowsXml}</sheetData>` +
    '</worksheet>'
  );
}

function construirZipSinCompresion(archivos: Array<{ ruta: string; contenido: string }>): Uint8Array {
  const encoder = new TextEncoder();
  const partesLocales: Uint8Array[] = [];
  const partesCentrales: Uint8Array[] = [];
  let offset = 0;

  for (const archivo of archivos) {
    const nombreBytes = encoder.encode(archivo.ruta);
    const dataBytes = encoder.encode(archivo.contenido);
    const crc = calcularCrc32(dataBytes);

    // Local File Header (30 bytes + filename)
    const localHeader = new Uint8Array(30 + nombreBytes.length);
    const lv = new DataView(localHeader.buffer);
    lv.setUint32(0, 0x04034b50, true); // Local file header signature
    lv.setUint16(4, 20, true); // Version needed (2.0)
    lv.setUint16(6, 0x0800, true); // UTF-8 filename flag
    lv.setUint16(8, 0, true); // Compression method: 0 (store)
    lv.setUint16(10, 0, true); // Mod time
    lv.setUint16(12, 0, true); // Mod date
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nombreBytes.length, true);
    lv.setUint16(28, 0, true);
    localHeader.set(nombreBytes, 30);

    partesLocales.push(localHeader, dataBytes);

    // Central Directory Header (46 bytes + filename)
    const centralHeader = new Uint8Array(46 + nombreBytes.length);
    const cv = new DataView(centralHeader.buffer);
    cv.setUint32(0, 0x02014b50, true); // Central directory signature
    cv.setUint16(4, 20, true); // Version made by
    cv.setUint16(6, 20, true); // Version needed
    cv.setUint16(8, 0x0800, true); // UTF-8 flag
    cv.setUint16(10, 0, true); // Compression: store
    cv.setUint16(12, 0, true);
    cv.setUint16(14, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nombreBytes.length, true);
    cv.setUint16(30, 0, true);
    cv.setUint16(32, 0, true);
    cv.setUint16(34, 0, true);
    cv.setUint16(36, 0, true);
    cv.setUint32(38, 0, true);
    cv.setUint32(42, offset, true);
    centralHeader.set(nombreBytes, 46);

    partesCentrales.push(centralHeader);
    offset += localHeader.length + dataBytes.length;
  }

  const centralSize = partesCentrales.reduce((acc, p) => acc + p.length, 0);

  // End of Central Directory Record (22 bytes)
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(4, 0, true);
  ev.setUint16(6, 0, true);
  ev.setUint16(8, archivos.length, true);
  ev.setUint16(10, archivos.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);
  ev.setUint16(20, 0, true);

  const totalSize = offset + centralSize + eocd.length;
  const resultado = new Uint8Array(totalSize);
  let pos = 0;
  for (const parte of [...partesLocales, ...partesCentrales, eocd]) {
    resultado.set(parte, pos);
    pos += parte.length;
  }
  return resultado;
}

/**
 * Construye el binario .xlsx (Office Open XML) a partir de una lista de hojas.
 */
export function generarBinarioXlsx(hojas: HojaCalculo[]): Uint8Array {
  const overridesSheets = hojas
    .map(
      (_, i) =>
        `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`,
    )
    .join('');

  const contentTypes =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
    '<Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
    '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
    overridesSheets +
    '</Types>';

  const rootRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
    '</Relationships>';

  const sheetsEntries = hojas
    .map(
      (h, i) =>
        `<sheet name="${escaparXml(sanitizarNombreHoja(h.nombre))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`,
    )
    .join('');

  const workbookXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
    'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
    `<sheets>${sheetsEntries}</sheets>` +
    '</workbook>';

  const workbookRelsEntries = hojas
    .map(
      (_, i) =>
        `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`,
    )
    .join('');

  const stylesRelId = `rId${hojas.length + 1}`;
  const workbookRels =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    workbookRelsEntries +
    `<Relationship Id="${stylesRelId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>` +
    '</Relationships>';

  const stylesXml =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    '<fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts>' +
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
    '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
    '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
    '<cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs>' +
    '</styleSheet>';

  const archivos: Array<{ ruta: string; contenido: string }> = [
    { ruta: '[Content_Types].xml', contenido: contentTypes },
    { ruta: '_rels/.rels', contenido: rootRels },
    { ruta: 'xl/workbook.xml', contenido: workbookXml },
    { ruta: 'xl/_rels/workbook.xml.rels', contenido: workbookRels },
    { ruta: 'xl/styles.xml', contenido: stylesXml },
    ...hojas.map((h, i) => ({
      ruta: `xl/worksheets/sheet${i + 1}.xml`,
      contenido: generarWorksheetXml(h.filas),
    })),
  ];

  return construirZipSinCompresion(archivos);
}

/**
 * Exporta datos a un archivo Excel (.xlsx) descargable en el navegador.
 */
export function exportarAExcel(
  nombreArchivo: string,
  encabezados: string[],
  filas: CeldaValor[][],
  tituloReporte?: string,
  periodo?: { inicio: string; fin: string },
  chartImages?: { name: string; dataUrl: string }[],
): void {
  const wsData: CeldaValor[][] = [];
  if (tituloReporte) {
    wsData.push([tituloReporte]);
    if (periodo) {
      wsData.push([`Periodo: ${periodo.inicio} - ${periodo.fin}`]);
    }
    wsData.push([]);
  }
  wsData.push(encabezados);
  wsData.push(...filas);

  const hojas: HojaCalculo[] = [{ nombre: 'Datos', filas: wsData }];

  if (chartImages && chartImages.length > 0) {
    const chartRows: CeldaValor[][] = [
      ['Gráficos (copiar y pegar como imagen en Excel)'],
      [],
      ...chartImages.map((img) => [img.name, img.dataUrl]),
    ];
    hojas.push({ nombre: 'Gráficos', filas: chartRows });
  }

  const binario = generarBinarioXlsx(hojas);
  const bytes = new Uint8Array(binario.byteLength);
  bytes.set(binario);
  const blob = new Blob([bytes.buffer], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });

  const fechaStr = new Date().toISOString().substring(0, 10);
  const fileName = `${nombreArchivo}_${fechaStr}.xlsx`;

  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

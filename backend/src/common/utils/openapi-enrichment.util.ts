import type { OpenAPIObject } from '@nestjs/swagger';

const METODOS_HTTP = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'] as const;

const SCHEMA_JSON_FLEXIBLE = {
  oneOf: [
    { type: 'object', additionalProperties: true },
    { type: 'array', items: {} },
    { type: 'string' },
    { type: 'number' },
    { type: 'boolean' },
  ],
};

const SCHEMA_ERROR_HTTP = {
  type: 'object',
  properties: {
    statusCode: { type: 'integer' },
    message: {
      oneOf: [
        { type: 'string' },
        { type: 'array', items: { type: 'string' } },
      ],
    },
    error: { type: 'string' },
  },
  additionalProperties: true,
};

const RESPUESTAS_ESTANDAR_ERROR: ReadonlyArray<{ status: string; description: string }> = [
  { status: '400', description: 'Solicitud inválida o error de validación de parámetros/esquema.' },
  { status: '401', description: 'No autenticado o token JWT inválido/expirado.' },
  { status: '403', description: 'Acceso denegado por falta de permisos o rol insuficiente.' },
  { status: '404', description: 'Recurso no encontrado.' },
  { status: '409', description: 'Conflicto de estado, unicidad o concurrencia transaccional.' },
  { status: '429', description: 'Demasiadas peticiones (límite de tasa excedido).' },
];

/**
 * Normaliza y enriquece el documento OpenAPI 3.0 generado por SwaggerModule para evitar
 * discrepancias CWE-573 (respuestas JSON reales marcadas como vacías o códigos HTTP estándar
 * omitidos como 400, 409, 429 o 201 en operaciones POST).
 */
export function enriquecerDocumentoOpenApi(document: OpenAPIObject): OpenAPIObject {
  const paths = document.paths || {};

  for (const pathItem of Object.values(paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue;

    for (const metodo of METODOS_HTTP) {
      const operacion = (pathItem as Record<string, any>)[metodo];
      if (!operacion || typeof operacion !== 'object') continue;

      operacion.responses = operacion.responses || {};
      const responses: Record<string, any> = operacion.responses;

      // En NestJS, los endpoints @Post() devuelven 201 Created por defecto salvo @HttpCode(200)
      if (metodo === 'post' && responses['200'] && !responses['201']) {
        responses['201'] = {
          description: responses['200'].description || 'Recurso creado o procesado exitosamente.',
        };
      }

      // Asegurar códigos de error estándar emitidos por pipes, guards, filtros Prisma y throttler
      for (const { status, description } of RESPUESTAS_ESTANDAR_ERROR) {
        if (!responses[status]) {
          responses[status] = { description };
        }
      }

      // Garantizar esquema JSON en toda respuesta no-204 que carezca de content
      for (const [status, resp] of Object.entries(responses)) {
        if (!resp || typeof resp !== 'object' || status === '204') continue;
        if (!resp.content) {
          const esError = status.startsWith('4') || status.startsWith('5');
          resp.content = {
            'application/json': {
              schema: esError ? SCHEMA_ERROR_HTTP : SCHEMA_JSON_FLEXIBLE,
            },
          };
        }
      }
    }
  }

  return document;
}

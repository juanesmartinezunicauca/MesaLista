import { OpenAPIObject } from '@nestjs/swagger';

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'] as const;

const STANDARD_ERROR_RESPONSES: ReadonlyArray<readonly [string, string]> = [
  ['400', 'Solicitud inválida, error de validación o parámetros fuera de rango.'],
  ['401', 'No autenticado o token JWT inválido/expirado.'],
  ['403', 'Acceso denegado por permisos insuficientes (RBAC).'],
  ['404', 'Recurso solicitado no encontrado.'],
  ['409', 'Conflicto de estado, unicidad o concurrencia transaccional.'],
  ['429', 'Límite de peticiones excedido (rate limiting).'],
];

const ERROR_JSON_SCHEMA = {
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

/**
 * Enriquece el documento OpenAPI 3.0 generado por SwaggerModule para garantizar
 * conformidad estricta con herramientas de fuzzing (Mayhem / Schemathesis, CWE-573):
 * 1. Toda respuesta no vacía (distinta de 204/304) declara `content: application/json` con schema válido.
 * 2. Toda operación documenta códigos de error globales posibles (400, 401, 403, 404, 409, 429).
 * 3. Las operaciones POST garantizan declaración de 201 cuando NestJS responde 201 por defecto.
 */
export function enriquecerDocumentoOpenApi(document: OpenAPIObject): OpenAPIObject {
  const paths = document.paths || {};

  for (const pathItem of Object.values(paths)) {
    if (!pathItem || typeof pathItem !== 'object') continue;

    for (const method of HTTP_METHODS) {
      const operation = (pathItem as Record<string, any>)[method];
      if (!operation || typeof operation !== 'object') continue;

      if (!operation.responses || typeof operation.responses !== 'object') {
        operation.responses = {};
      }

      const responses = operation.responses as Record<string, any>;

      // NestJS responde 201 Created por defecto en @Post si no se fija @HttpCode(200)
      if (method === 'post' && responses['200'] && !responses['201']) {
        responses['201'] = {
          description: responses['200'].description || 'Recurso creado exitosamente.',
          content: {
            'application/json': {
              schema: {},
            },
          },
        };
      }

      // Declarar respuestas estándar que pueden emitir ValidationPipe, Guards, PrismaExceptionFilter y ThrottlerGuard
      for (const [statusCode, description] of STANDARD_ERROR_RESPONSES) {
        if (!responses[statusCode]) {
          responses[statusCode] = {
            description,
            content: {
              'application/json': {
                schema: ERROR_JSON_SCHEMA,
              },
            },
          };
        }
      }

      // Asegurar que ninguna respuesta (salvo 204/304) quede sin `content` (evita CWE-573 "empty response specified")
      for (const [statusCode, responseObj] of Object.entries(responses)) {
        if (statusCode === '204' || statusCode === '304') continue;
        if (!responseObj || typeof responseObj !== 'object' || '$ref' in responseObj) continue;

        if (!responseObj.content || Object.keys(responseObj.content).length === 0) {
          const esError = statusCode.startsWith('4') || statusCode.startsWith('5');
          responseObj.content = {
            'application/json': {
              schema: esError ? ERROR_JSON_SCHEMA : {},
            },
          };
        } else if (
          responseObj.content['application/json'] &&
          !responseObj.content['application/json'].schema
        ) {
          responseObj.content['application/json'].schema = {};
        }
      }
    }
  }

  return document;
}

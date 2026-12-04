import type { OpenAPIObject } from '@nestjs/swagger';
import { enriquecerDocumentoOpenApi } from './openapi-enrichment.util';

describe('enriquecerDocumentoOpenApi', () => {
  it('debe agregar esquema JSON a respuestas sin content y documentar códigos 400, 401, 403, 404, 409, 429 y 201 en POST', () => {
    const docMock: OpenAPIObject = {
      openapi: '3.0.0',
      info: { title: 'MesaLista POS API', version: '1.0.0' },
      paths: {
        '/api/v1/domicilios/repartidores': {
          post: {
            responses: {
              '200': { description: 'Repartidor guardado correctamente.' },
            },
          },
          get: {
            responses: {
              '200': { description: 'Lista obtenida.' },
              '204': { description: 'Sin contenido.' },
            },
          },
        },
      },
    };

    const resultado = enriquecerDocumentoOpenApi(docMock);
    const postResponses = resultado.paths['/api/v1/domicilios/repartidores']?.post?.responses as Record<string, any>;
    const getResponses = resultado.paths['/api/v1/domicilios/repartidores']?.get?.responses as Record<string, any>;

    expect(postResponses['200'].content['application/json'].schema).toBeDefined();
    expect(postResponses['201']).toBeDefined();
    expect(postResponses['201'].content['application/json'].schema).toBeDefined();
    expect(postResponses['400'].content['application/json'].schema).toBeDefined();
    expect(postResponses['409'].content['application/json'].schema).toBeDefined();
    expect(postResponses['429'].content['application/json'].schema).toBeDefined();

    expect(getResponses['200'].content['application/json'].schema).toBeDefined();
    expect(getResponses['204'].content).toBeUndefined();
    expect(getResponses['400']).toBeDefined();
    expect(getResponses['429']).toBeDefined();
  });

  it('debe preservar esquemas y descripciones personalizadas ya existentes', () => {
    const customSchema = { type: 'object', properties: { ok: { type: 'boolean' } } };
    const docMock: OpenAPIObject = {
      openapi: '3.0.0',
      info: { title: 'MesaLista POS API', version: '1.0.0' },
      paths: {
        '/api/v1/mesas': {
          get: {
            responses: {
              '200': {
                description: 'Mesas activas',
                content: { 'application/json': { schema: customSchema } },
              },
              '400': { description: 'Parámetro inválido personalizado' },
            },
          },
        },
      },
    };

    const resultado = enriquecerDocumentoOpenApi(docMock);
    const getResponses = resultado.paths['/api/v1/mesas']?.get?.responses as Record<string, any>;

    expect(getResponses['200'].content['application/json'].schema).toEqual(customSchema);
    expect(getResponses['400'].description).toBe('Parámetro inválido personalizado');
    expect(getResponses['400'].content['application/json'].schema).toBeDefined();
  });
});

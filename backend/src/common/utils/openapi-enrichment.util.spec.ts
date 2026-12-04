import { OpenAPIObject } from '@nestjs/swagger';
import { enriquecerDocumentoOpenApi } from './openapi-enrichment.util';

describe('enriquecerDocumentoOpenApi (CWE-573)', () => {
  it('agrega content application/json a respuestas sin schema y códigos globales 400/401/403/404/409/429', () => {
    const doc: OpenAPIObject = {
      openapi: '3.0.0',
      info: { title: 'Test API', version: '1.0.0' },
      paths: {
        '/api/v1/catalogo/productos': {
          get: {
            responses: {
              '200': { description: 'OK' },
            },
          },
          post: {
            responses: {
              '200': { description: 'Guardado' },
            },
          },
        },
        '/api/v1/vacio': {
          delete: {
            responses: {
              '204': { description: 'Sin contenido' },
            },
          },
        },
      },
    };

    const enriquecido = enriquecerDocumentoOpenApi(doc);
    const getResp = enriquecido.paths['/api/v1/catalogo/productos'].get?.responses as Record<string, any>;
    const postResp = enriquecido.paths['/api/v1/catalogo/productos'].post?.responses as Record<string, any>;
    const delResp = enriquecido.paths['/api/v1/vacio'].delete?.responses as Record<string, any>;

    const schema200 = getResp['200'].content['application/json'].schema;
    expect(Object.keys(schema200).length).toBeGreaterThan(0);
    expect(schema200.oneOf).toBeDefined();
    for (const code of ['400', '401', '403', '404', '409', '429', '500']) {
      expect(getResp[code]).toBeDefined();
      expect(getResp[code].content['application/json'].schema).toBeDefined();
    }

    // POST hereda 201 si solo tenía 200
    expect(postResp['201']).toBeDefined();
    expect(Object.keys(postResp['201'].content['application/json'].schema).length).toBeGreaterThan(0);

    // 204 permanece sin content
    expect(delResp['204'].content).toBeUndefined();
  });
});

import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { CreateProductoDto } from './create-producto.dto';
import { UpdateProductoDto } from './update-producto.dto';

describe('CreateProductoDto & UpdateProductoDto (Regresión Schemathesis 5e-324)', () => {
  it('no debe lanzar TypeError al validar números subnormales como 5e-324 en CreateProductoDto', async () => {
    const dto = plainToInstance(CreateProductoDto, {
      categoria: '',
      costo: 0.0,
      nombre: '',
      precio_venta: 5e-324,
    });

    const errors = await validate(dto);
    expect(Array.isArray(errors)).toBe(true);
    expect(errors.length).toBeGreaterThan(0);
  });

  it('no debe lanzar TypeError al validar números subnormales como 5e-324 en UpdateProductoDto', async () => {
    const dto = plainToInstance(UpdateProductoDto, {
      precio_venta: 5e-324,
      costo: 1e-10,
    });

    const errors = await validate(dto);
    expect(Array.isArray(errors)).toBe(true);
  });
});

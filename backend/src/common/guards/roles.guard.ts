import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { RolUsuario } from '@prisma/client';
import { ROLES_KEY } from '../decorators/roles.decorator';

@Injectable()
export class RolesGuard implements CanActivate {
  private readonly logger = new Logger('SecurityAudit');

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.getAllAndOverride<RolUsuario[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // Si la ruta no especifica roles requeridos, se permite el acceso
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }

    const { user } = context.switchToHttp().getRequest();

    if (!user || !user.rol) {
      this.logger.warn(
        '[SECURITY_AUDIT] Acceso denegado: Petición sin información de rol en sesión.',
      );
      throw new ForbiddenException(
        'Acceso denegado: no se encontró información de rol en la sesión del usuario.',
      );
    }

    const tieneRolPermitido = requiredRoles.includes(user.rol);

    if (!tieneRolPermitido) {
      const actorSeguro = String(user?.usuario || user?.id_usuario || 'desconocido')
        .replace(/[\r\n\t]+/g, ' ')
        .slice(0, 60);
      const rolSeguro = String(user.rol).replace(/[\r\n\t]+/g, ' ').slice(0, 30);
      this.logger.warn(
        `[SECURITY_AUDIT] Acceso denegado: Usuario '${actorSeguro}' (Rol: ${rolSeguro}) intentó acceder a recurso que requiere: [${requiredRoles.join(', ')}].`,
      );
      throw new ForbiddenException(
        `Acceso denegado: el rol '${user.rol}' no tiene permisos para acceder a este recurso.`,
      );
    }

    return true;
  }
}

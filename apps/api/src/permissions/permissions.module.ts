import { Global, Module } from '@nestjs/common';
import { PermissionsService } from './permissions.service.js';

// Global : @Permission(…) peut être posé dans n'importe quel module sans l'importer.
@Global()
@Module({
  providers: [PermissionsService],
  exports: [PermissionsService],
})
export class PermissionsModule {}

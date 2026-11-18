import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoginRateLimiter } from './login-rate-limiter';
import { PasswordService } from './password.service';
import { StatusAkunService } from './status-akun.service';
import { TokenService } from './token.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, LoginRateLimiter, PasswordService, StatusAkunService, TokenService],
  // JwtAuthGuard (APP_GUARD di AppModule) butuh TokenService dan StatusAkunService (BUG-043). UserModule butuh PasswordService dan
  // StatusAkunService (melupakan cache setelah akun dinonaktifkan, dihapus, atau direset).
  exports: [PasswordService, StatusAkunService, TokenService],
})
export class AuthModule {}

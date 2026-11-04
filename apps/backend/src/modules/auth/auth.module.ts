import { Module } from '@nestjs/common';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoginRateLimiter } from './login-rate-limiter';
import { PasswordService } from './password.service';
import { TokenService } from './token.service';

@Module({
  controllers: [AuthController],
  providers: [AuthService, LoginRateLimiter, PasswordService, TokenService],
  // JwtAuthGuard (APP_GUARD di AppModule) butuh TokenService. UserModule butuh PasswordService.
  exports: [PasswordService, TokenService],
})
export class AuthModule {}

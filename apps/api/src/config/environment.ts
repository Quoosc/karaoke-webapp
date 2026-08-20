import { plainToInstance, Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  IsUrl,
  Matches,
  Max,
  Min,
  validateSync,
} from 'class-validator';

export class EnvironmentVariables {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV = 'development';

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(65_535)
  API_PORT = 3001;

  @IsIn(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
  LOG_LEVEL = 'info';

  @IsString()
  @Matches(/^postgres(?:ql)?:\/\//)
  DATABASE_URL!: string;

  @IsUrl({ require_tld: false })
  COUNTER_WEB_ORIGIN = 'http://localhost:5173';

  @IsUrl({ require_tld: false })
  PUBLIC_WEB_ORIGIN = 'http://localhost:3000';

  @IsString()
  @Matches(/^[A-Za-z_]+\/[A-Za-z_]+$/)
  VENUE_TIMEZONE = 'Asia/Ho_Chi_Minh';

  @IsString()
  @Matches(/^[A-Za-z0-9._-]{1,80}$/)
  SESSION_COOKIE_NAME = 'karaoke_session';

  @IsBoolean()
  @Transform(({ value }) => value === true || value === 'true')
  SESSION_COOKIE_SECURE = false;

  @IsIn(['strict', 'lax', 'none'])
  SESSION_COOKIE_SAME_SITE = 'strict';

  @IsString()
  @Matches(/^[A-Za-z0-9._-]{1,80}$/)
  CSRF_COOKIE_NAME = 'karaoke_csrf';

  @IsString()
  @Matches(/^X-[A-Za-z0-9-]{1,80}$/)
  CSRF_HEADER_NAME = 'X-CSRF-Token';

  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(43_200)
  SESSION_TTL_MINUTES = 720;
}

export function validateEnvironment(configuration: Record<string, unknown>) {
  const validated = plainToInstance(EnvironmentVariables, configuration, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, {
    skipMissingProperties: false,
  });

  if (errors.length > 0) {
    throw new Error(`Environment validation failed: ${errors.join(', ')}`);
  }

  return validated;
}
